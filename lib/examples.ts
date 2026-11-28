/**
 * 예시 질문 버튼 만들기
 * 고정된 문장 대신, 지금 공식 홈페이지에 올라와 있는 공지를 보고 GPT가 '그 공지로 답할 수 있는 질문'만 만듭니다.
 * 만든 질문은 원래 공지와 글자가 충분히 겹치는지 한 번 더 확인하고, 6시간 동안 저장해 두고 씁니다.
 */
import { EFFORT, getClient, MODEL } from "./llm";
import { getPosts } from "./sources";
import { getCachedExamples, saveCachedExamples } from "./store";
import { chunkPosts, stripImages } from "./text";
import type { GameConfig } from "./types";

/** 언제나 답할 수 있는 기본 질문 (최신 공지 앞부분으로 답함) */
export const SAFE_EXAMPLE = "최근 업데이트 요약해 주세요";
/** 정기 업데이트 주기를 아는 게임이면 언제나 답할 수 있는 질문 */
export const NEXT_UPDATE_EXAMPLE = "다음 업데이트는 언제예요?";

/** 주기를 아는 게임은 '다음 업데이트' 질문을 맨 끝에 붙임 (저장해 둔 예시에도 바로 반영되도록 읽을 때 붙임) */
const withNextUpdate = (game: GameConfig, questions: string[]): string[] =>
  game.schedule ? [...questions.filter((q) => q !== NEXT_UPDATE_EXAMPLE), NEXT_UPDATE_EXAMPLE] : questions;

const CACHE_MS = 6 * 3600 * 1000;
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** 질문과 공지 내용이 2글자 묶음 기준으로 충분히 겹치는지 */
function grounded(question: string, source: string): boolean {
  const q = norm(question.replace(/(알려|보여|요약|정리|궁금|언제|어떻게|무엇|뭐|주세요|줘|해요|예요|이에요|나요)/g, ""));
  const s = norm(source);
  const grams = new Set<string>();
  for (let i = 0; i < q.length - 1; i++) grams.add(q.slice(i, i + 2));
  if (grams.size === 0) return false;
  let hit = 0;
  for (const g of grams) if (s.includes(g)) hit++;
  return hit >= Math.min(3, grams.size) && hit / grams.size >= 0.5;
}

async function generate(game: GameConfig): Promise<string[]> {
  const posts = await getPosts(game);
  // 최근 공지 8개의 제목과 앞부분 (버그 수정 내용은 이미 빠진 상태)
  const recent = posts.slice(0, 8).map((p) => {
    const body = chunkPosts([p])
      .map((c) => stripImages(c.text))
      .join("\n")
      .slice(0, 700);
    return { title: p.title, date: p.date, body };
  });
  if (!recent.length) return [];

  const res = await getClient().responses.create({
    model: MODEL,
    reasoning: { effort: EFFORT },
    instructions: [
      `너는 게임 "${game.name}" 업데이트 챗봇의 '예시 질문 버튼'을 만드는 도우미야.`,
      "아래 최근 공지를 보고, 사용자가 누르고 싶어 할 짧은 질문 3개를 만들어.",
      "- 반드시 아래 공지 내용만으로 구체적으로 답할 수 있는 질문이어야 해. 공지에 없는 정보를 묻지 마.",
      "- 새 이벤트, 신규 아이템·코디·캐릭터, 보상, 기간처럼 흥미로운 주제를 골라. 버그·오류 수정이나 단순 점검 안내는 고르지 마.",
      "- '다음 ~ 언제예요?'처럼 아직 공지되지 않은 미래를 묻는 질문은 만들지 마.",
      "- 공지에 나온 고유 이름(이벤트명·아이템명)을 그대로 넣고, 20자 안팎의 존댓말 질문으로 써.",
      "- source에는 그 질문의 근거가 된 공지 번호를 넣어.",
    ].join("\n"),
    input: recent.map((r, i) => `[${i}] (${r.date}) ${r.title}\n${r.body}`).join("\n\n"),
    text: {
      format: {
        type: "json_schema",
        name: "example_questions",
        strict: true,
        schema: {
          type: "object",
          additionalProperties: false,
          properties: {
            questions: {
              type: "array",
              items: {
                type: "object",
                additionalProperties: false,
                properties: { q: { type: "string" }, source: { type: "integer" } },
                required: ["q", "source"],
              },
            },
          },
          required: ["questions"],
        },
      },
    },
  });
  const out = JSON.parse(res.output_text) as { questions: { q: string; source: number }[] };
  return out.questions
    .map(({ q, source }) => ({ q: q.trim(), src: recent[source] }))
    .filter(({ q, src }) => q.length >= 4 && q.length <= 40 && src && grounded(q, `${src.title}\n${src.body}`))
    .map(({ q }) => q)
    .slice(0, 3);
}

/** 게임의 예시 질문 (실패하면 언제나 답할 수 있는 기본 질문 하나) */
export async function getExamples(game: GameConfig): Promise<string[]> {
  try {
    const cached = await getCachedExamples(game.id, CACHE_MS);
    if (cached?.length) return withNextUpdate(game, cached);
    const made = await generate(game);
    const questions = [...made, SAFE_EXAMPLE].filter((q, i, a) => a.indexOf(q) === i).slice(0, 4);
    await saveCachedExamples(game.id, questions);
    return withNextUpdate(game, questions);
  } catch (err) {
    console.warn("[examples] 예시 질문 만들기 실패:", err);
    return withNextUpdate(game, [SAFE_EXAMPLE]);
  }
}
