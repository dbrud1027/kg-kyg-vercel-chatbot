import { after } from "next/server";
import { findGame } from "@/lib/games";
import { createImageRewriter, planQuery, streamAnswer } from "@/lib/llm";
import { verifyGame } from "@/lib/sign";
import { scheduleChunk } from "@/lib/schedule";
import { getPosts } from "@/lib/sources";
import {
  addChatLog,
  checkRateLimit,
  getSettings,
  listKnowledge,
  newId,
  type ChatLog,
  type ChatStatus,
  type QuestionCategory,
} from "@/lib/store";
import { chunkPosts, latestChunks, searchChunks } from "@/lib/text";
import type { ChatMessage, Chunk, GameConfig, Post, SignedGame } from "@/lib/types";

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
  add(searchChunks(pool(events), keywords, 8000));
  if (!picked.length) add(searchChunks(chunks, keywords));
  return picked;
}

/** 관리자가 입력한 기초 지식 → 항상 답변 자료에 함께 넣음 (게임별 + 전체 공통) */
async function knowledgeChunks(gameId: string): Promise<Chunk[]> {
  const entries = (await listKnowledge()).filter((k) => k.gameId === gameId || k.gameId === "*");
  const posts: Post[] = entries.map((k) => ({
    id: `knowledge-${k.id}`,
    title: `[관리자 안내] ${k.title}`,
    date: k.updatedAt.slice(0, 10),
    text: k.content,
    kind: "update",
  }));
  // 최신 글 순위에 끼어들지 않도록 순위를 뒤로 미룹니다
  return chunkPosts(posts, { excludeBugFixes: false })
    .map((c) => ({ ...c, postRank: 1000 + c.postRank }))
    .slice(0, 12);
}

/** 검색어 중 공지 제목·본문에 실제로 나오는 것 (띄어쓰기 무시, 3글자 이상만) */
function keywordsInPosts(posts: Post[], keywords: string[]): string[] {
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, "");
  const haystack = norm(posts.map((p) => `${p.title}\n${p.text}`).join("\n"));
  return [...new Set(keywords.map(norm))].filter((k) => k.length >= 3 && haystack.includes(k));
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
  const started = Date.now();
  // 이 질문·답변 기록의 id (답변에 이모티콘 반응을 남길 때 씀)
  const logId = newId();
  let body: { gameId?: string; autoGame?: SignedGame; messages?: ChatMessage[]; userName?: string; sessionId?: string };
  try {
    body = await req.json();
  } catch {
    return textResponse("잘못된 요청이에요.", 400);
  }

  // 등록된 게임 / 관리자가 추가한 게임 / 자동 분석으로 만든(서버가 서명한) 게임만 받습니다
  const game = (body.gameId ? await findGame(body.gameId) : undefined) ?? safeVerify(body.autoGame);
  if (!game) return textResponse("먼저 게임을 골라 주세요!", 400);

  const userName = (body.userName ?? "").trim().slice(0, 30) || "이름 없음";
  const sessionId = (body.sessionId ?? "").slice(0, 60);
  const messages = (body.messages ?? [])
    .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .slice(-12);
  const question = messages.at(-1)?.role === "user" ? messages.at(-1)!.content : "";
  if (!question.trim()) return textResponse("질문을 입력해 주세요!", 400);

  const settings = await getSettings();
  const { limits, rules } = settings;

  // 채팅 기록 남기기
  const makeLog = (answer: string, status: ChatStatus, category: QuestionCategory): ChatLog => ({
    id: logId,
    ts: new Date().toISOString(),
    userName,
    sessionId,
    gameId: game.id,
    gameName: game.name,
    autoGame: !!body.autoGame,
    question: question.slice(0, 1000),
    answer: answer.slice(0, 4000),
    category,
    status,
    ms: Date.now() - started,
  });
  const saveLog = (entry: ChatLog) => addChatLog(entry).catch((err) => console.error("[chat] 기록 저장 실패:", err));
  /** 바로 응답하는 경우: 응답을 보낸 뒤 저장 */
  const log = (answer: string, status: ChatStatus, category: QuestionCategory) => {
    const entry = makeLog(answer, status, category);
    after(() => saveLog(entry));
  };

  // ---------- 이용 제한 ----------
  if (limits.blockedNames.some((n) => n.trim() && n.trim().toLowerCase() === userName.toLowerCase())) {
    log("(이용 제한된 사용자)", "blocked", "분류 실패");
    return textResponse("관리자에 의해 이용이 제한되었어요. 🙏", 403);
  }
  if (question.length > limits.maxQuestionLength) {
    return textResponse(`질문이 너무 길어요! ${limits.maxQuestionLength}자 이내로 줄여서 물어봐 주세요. ✂️`, 400);
  }
  const limited = await checkRateLimit(userName, limits).catch(() => null);
  if (limited) {
    const msg = limited === "minute" ? "질문이 너무 빨라요! 1분 뒤에 다시 물어봐 주세요. 🐾" : limits.limitMessage;
    log(msg, "limited", "분류 실패");
    return textResponse(msg, 429);
  }

  // ---------- 질문 분석(GPT) + 공식 홈페이지 수집 + 기초 지식을 동시에 ----------
  const [planResult, postsResult, knowledge] = await Promise.all([
    planQuery(game, messages).then(
      (v) => ({ ok: true as const, v }),
      (e) => ({ ok: false as const, e }),
    ),
    getPosts(game).then(
      (v) => ({ ok: true as const, v }),
      (e) => ({ ok: false as const, e }),
    ),
    knowledgeChunks(game.id).catch(() => [] as Chunk[]),
  ]);

  if (!planResult.ok) {
    console.error("[chat] 질문 분석 실패:", planResult.e);
    const msg = `앗, 질문을 이해하는 중에 문제가 생겼어요. 잠시 후 다시 물어봐 주세요. 🙏\n\n(${errorMessage(planResult.e)})`;
    log(msg, "error", "분류 실패");
    return textResponse(msg, 500);
  }
  const plan = planResult.v;
  if (!plan.related) {
    // 안전장치: 관련 없다고 판단했어도, 검색어가 이 게임 공지에 뚜렷하게 나오면 답해 봅니다
    // (예: 메이플스토리의 '블루 아카이브' 컬래버처럼 다른 게임 이름이 들어간 이벤트)
    const found = postsResult.ok ? keywordsInPosts(postsResult.v, plan.keywords) : [];
    const strong = found.some((k) => k.length >= 4) || found.length >= 2;
    console.info(
      "[chat] 관련 없는 질문으로 판단",
      JSON.stringify({ game: game.id, category: plan.category, keywords: plan.keywords, foundInNotices: found, override: strong }),
    );
    if (!strong) {
      log(rules.notFoundMessage, "unrelated", plan.category);
      return textResponse(rules.notFoundMessage);
    }
    plan.related = true;
    if (plan.category === "게임과 무관") plan.category = "기타 게임 질문";
  }
  if (!postsResult.ok && !knowledge.length) {
    console.error("[chat] 공식 홈페이지 수집 실패:", postsResult.e);
    const msg = `${game.name} 공식 홈페이지에 지금 접속이 어려워요. 잠시 후 다시 시도해 주세요. 🙏`;
    log(msg, "error", plan.category);
    return textResponse(msg, 502);
  }

  const posts = postsResult.ok ? postsResult.v : [];
  const picked = pickChunks(chunkPosts(posts, { excludeBugFixes: rules.excludeBugFixes }), plan.keywords, plan.wants_latest);
  // '다음 업데이트 언제?' 질문이면 공지 날짜로 계산한 예상 일정을 자료에 더합니다
  if (plan.asks_schedule) picked.push(scheduleChunk(game, posts));
  // 답을 못 찾는 원인을 Vercel 로그에서 확인할 수 있도록 분석 결과를 남깁니다
  console.info(
    "[chat] 분석",
    JSON.stringify({
      game: game.id,
      related: plan.related,
      latest: plan.wants_latest,
      schedule: plan.asks_schedule,
      category: plan.category,
      keywords: plan.keywords,
      posts: posts.length,
      picked: picked.slice(0, 8).map((c) => `${c.kind}:${c.postTitle.slice(0, 30)}`),
    }),
  );
  if (!picked.length && !knowledge.length) {
    log(rules.notFoundMessage, "not_found", plan.category);
    return textResponse(rules.notFoundMessage);
  }

  try {
    const { stream, images } = await streamAnswer(game, messages, [...picked, ...knowledge], settings);
    const rewriter = createImageRewriter(images, rules.maxImages);
    const encoder = new TextEncoder();
    let full = "";
    return new Response(
      new ReadableStream({
        async start(controller) {
          const send = (t: string) => {
            if (!t) return;
            full += t;
            controller.enqueue(encoder.encode(t));
          };
          let status: ChatStatus = "answered";
          try {
            for await (const event of stream) {
              if (event.type === "response.output_text.delta") send(rewriter.push(event.delta));
            }
            send(rewriter.flush());
          } catch (err) {
            console.error("[chat] 스트리밍 오류:", err);
            status = "error";
            send("\n\n(답변을 만드는 중에 연결이 끊겼어요. 다시 물어봐 주세요.)");
          } finally {
            if (status === "answered" && full.trim() === rules.notFoundMessage.trim()) status = "not_found";
            // 스트리밍 중에는 함수가 살아 있으니 닫기 전에 바로 저장
            await saveLog(makeLog(full, status, plan.category));
            controller.close();
          }
        },
      }),
      { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Log-Id": logId } },
    );
  } catch (err) {
    console.error("[chat] 답변 생성 실패:", err);
    const msg = `앗, 답변을 만드는 중에 문제가 생겼어요. 🙏\n\n(${errorMessage(err)})`;
    log(msg, "error", plan.category);
    return textResponse(msg, 500);
  }
}

/** 개발 중에는 원인을 보여 주고, 배포 환경에서는 내부 오류 내용을 숨깁니다. */
function errorMessage(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes("OPENAI_API_KEY")) return msg;
  return process.env.NODE_ENV === "production" ? "서버 오류" : msg;
}
