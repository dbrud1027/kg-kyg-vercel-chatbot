import { getGame } from "@/lib/games";
import { createImageRewriter, NOT_FOUND_MESSAGE, planQuery, streamAnswer } from "@/lib/llm";
import { verifyGame } from "@/lib/sign";
import { getPosts } from "@/lib/sources";
import { chunkPosts, latestChunks, searchChunks } from "@/lib/text";
import type { ChatMessage, Chunk, GameConfig, SignedGame } from "@/lib/types";

export const maxDuration = 60;

/** '최신/최근' 질문일 때 우선해서 볼 최근 공지 개수 */
const RECENT_POSTS = 10;

/**
 * 답변 근거 고르기
 * - 업데이트 게시판에서 질문과 관련된 항목을 먼저 고르고
 * - 이벤트 게시판에서도 관련 글을 조금 더해 (업데이트 공지에 없는 세부 내용·이미지 보충용)
 * - '최신/최근' 질문이면 각 게시판의 최근 글 안에서만 찾습니다.
 */
function pickChunks(chunks: Chunk[], keywords: string[], wantsLatest: boolean): Chunk[] {
  const updates = chunks.filter((c) => c.kind !== "event");
  const events = chunks.filter((c) => c.kind === "event");
  const recent = (list: Chunk[]) => {
    const ranks = [...new Set(list.map((c) => c.postRank))].sort((a, b) => a - b).slice(0, RECENT_POSTS);
    return list.filter((c) => ranks.includes(c.postRank));
  };
  const pool = (list: Chunk[]) => (wantsLatest ? recent(list) : list);

  const picked: Chunk[] = [];
  const add = (list: Chunk[]) => {
    for (const c of list) if (!picked.includes(c)) picked.push(c);
  };
  add(searchChunks(pool(updates), keywords, 10000));
  if (wantsLatest) add(latestChunks(updates.length ? updates : events, 4000));
  add(searchChunks(pool(events), keywords, 5000));
  if (!picked.length) add(searchChunks(chunks, keywords));
  return picked;
}

function safeVerify(signed: SignedGame | undefined): GameConfig | null {
  try {
    return verifyGame(signed);
  } catch {
    return null;
  }
}

const textResponse = (text: string, status = 200) =>
  new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

export async function POST(req: Request) {
  let body: { gameId?: string; autoGame?: SignedGame; messages?: ChatMessage[] };
  try {
    body = await req.json();
  } catch {
    return textResponse("잘못된 요청이에요.", 400);
  }

  // 등록된 게임이거나, 자동 분석으로 만든(서버가 서명한) 게임만 받습니다
  const game = (body.gameId ? getGame(body.gameId) : undefined) ?? safeVerify(body.autoGame);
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

  const picked = pickChunks(chunkPosts(postsResult.value), plan.keywords, plan.wants_latest);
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
