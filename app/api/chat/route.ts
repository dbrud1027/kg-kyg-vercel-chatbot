import { getGame } from "@/lib/games";
import { createImageRewriter, NOT_FOUND_MESSAGE, planQuery, streamAnswer } from "@/lib/llm";
import { getPosts } from "@/lib/sources";
import { chunkPosts, latestChunks, searchChunks } from "@/lib/text";
import type { ChatMessage, Chunk } from "@/lib/types";

export const maxDuration = 60;

/** '최신/최근' 질문일 때 우선해서 볼 최근 공지 개수 */
const RECENT_POSTS = 10;

const textResponse = (text: string, status = 200) =>
  new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

export async function POST(req: Request) {
  let body: { gameId?: string; messages?: ChatMessage[] };
  try {
    body = await req.json();
  } catch {
    return textResponse("잘못된 요청이에요.", 400);
  }

  const game = body.gameId ? getGame(body.gameId) : undefined;
  if (!game) return textResponse("먼저 게임을 골라 주세요!", 400);

  const messages = (body.messages ?? [])
    .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .slice(-12);
  if (messages.at(-1)?.role !== "user") return textResponse("질문을 입력해 주세요!", 400);

  // 질문 분석(GPT)과 공식 홈페이지 수집을 동시에 진행
  const [planResult, postsResult] = await Promise.allSettled([planQuery(game, messages), getPosts(game)]);

  if (planResult.status === "rejected") {
    console.error("[chat] 질문 분석 실패:", planResult.reason);
    return textResponse(`앗, 질문을 이해하는 중에 문제가 생겼어요. 잠시 후 다시 물어봐 주세요. 🙏\n\n(${errorMessage(planResult.reason)})`, 500);
  }
  const plan = planResult.value;
  if (!plan.related) return textResponse(NOT_FOUND_MESSAGE);

  if (postsResult.status === "rejected") {
    console.error("[chat] 공식 홈페이지 수집 실패:", postsResult.reason);
    return textResponse(`${game.name} 공식 홈페이지에 지금 접속이 어려워요. 잠시 후 다시 시도해 주세요. 🙏`, 502);
  }

  const chunks = chunkPosts(postsResult.value);
  let picked: Chunk[] = [];
  if (plan.wants_latest) {
    // "최신 코디 알려줘" → 최근 공지 6개 안에서 찾은 항목 + 가장 최신 공지 앞부분
    picked = searchChunks(
      chunks.filter((c) => c.postRank < RECENT_POSTS),
      plan.keywords,
      9000,
    );
    for (const c of latestChunks(chunks, 5000)) if (!picked.includes(c)) picked.push(c);
  }
  if (!picked.length) picked = searchChunks(chunks, plan.keywords);
  if (!picked.length) return textResponse(NOT_FOUND_MESSAGE);

  try {
    const { stream, images } = await streamAnswer(game, messages, picked);
    const rewriter = createImageRewriter(images);
    const encoder = new TextEncoder();
    return new Response(
      new ReadableStream({
        async start(controller) {
          try {
            for await (const event of stream) {
              if (event.type !== "response.output_text.delta") continue;
              const text = rewriter.push(event.delta);
              if (text) controller.enqueue(encoder.encode(text));
            }
            const rest = rewriter.flush();
            if (rest) controller.enqueue(encoder.encode(rest));
          } catch (err) {
            console.error("[chat] 스트리밍 오류:", err);
            controller.enqueue(encoder.encode("\n\n(답변을 만드는 중에 연결이 끊겼어요. 다시 물어봐 주세요.)"));
          } finally {
            controller.close();
          }
        },
      }),
      { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } },
    );
  } catch (err) {
    console.error("[chat] 답변 생성 실패:", err);
    return textResponse(`앗, 답변을 만드는 중에 문제가 생겼어요. 🙏\n\n(${errorMessage(err)})`, 500);
  }
}

/** 개발 중에는 원인을 보여 주고, 배포 환경에서는 내부 오류 내용을 숨깁니다. */
function errorMessage(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes("OPENAI_API_KEY")) return msg;
  return process.env.NODE_ENV === "production" ? "서버 오류" : msg;
}
