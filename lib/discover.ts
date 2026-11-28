/**
 * 모르는 게임 자동 분석
 * 1) GPT 웹 검색으로 공식 홈페이지와 업데이트/이벤트 게시판 주소를 찾고
 * 2) 그 게시판을 실제로 읽어 글이 나오는지 확인한 뒤
 * 3) 게임 설정(골라 둔 게시글 주소 포함)을 만들어 돌려줍니다.
 */
import { createHash } from "node:crypto";
import { EFFORT, getClient, MODEL } from "./llm";
import { getPosts, isPublicWebUrl } from "./sources";
import type { AutoSource, GameConfig, Source } from "./types";

export type DiscoverResult =
  | { ok: true; config: GameConfig; updateCount: number; eventCount: number }
  | { ok: false; reason: string };

type Found = {
  found: boolean;
  official_name: string;
  homepage_url: string;
  update_list_url: string;
  event_list_url: string;
};

const idFor = (seed: string) => `auto-${createHash("sha1").update(seed).digest("hex").slice(0, 10)}`;

/** 두 주소가 같은 회사 도메인인지 (예: lostark.game.onstove.com 과 game.onstove.com) */
function sameSite(a: string, b: string): boolean {
  // nexon.com → 2단계, nexon.co.kr 처럼 국가 도메인은 3단계까지 비교
  const tail = (h: string) => {
    const p = h.split(".");
    const n = p.length >= 3 && p.at(-1)!.length === 2 && p.at(-2)!.length <= 3 ? 3 : 2;
    return p.slice(-n).join(".");
  };
  return tail(new URL(a).hostname) === tail(new URL(b).hostname);
}

async function findOfficialBoards(name: string): Promise<Found> {
  const res = await getClient().responses.create({
    model: MODEL,
    reasoning: { effort: EFFORT },
    tools: [{ type: "web_search", user_location: { type: "approximate", country: "KR" } }],
    instructions: [
      `게임 "${name}"의 한국 공식 홈페이지(개발사·퍼블리셔가 운영하는 사이트)를 웹 검색으로 찾아.`,
      "나무위키, 위키, 인벤, 루리웹, 디시, 블로그, 유튜브, 뉴스 기사, 앱 마켓 같은 비공식 사이트는 절대 안 돼.",
      "- update_list_url: 그 공식 사이트의 업데이트/패치노트 게시판 '목록' 페이지 주소 (없으면 공지사항 목록).",
      "- event_list_url: 공식 사이트의 이벤트 게시판 목록 주소. 없으면 빈 문자열.",
      "- 한국어 페이지가 있으면 한국어 페이지 주소를 써.",
      "- 확실한 공식 사이트를 찾지 못했거나 그런 게임이 없으면 found=false, 나머지는 빈 문자열.",
    ].join("\n"),
    input: name,
    text: {
      format: {
        type: "json_schema",
        name: "official_boards",
        strict: true,
        schema: {
          type: "object",
          additionalProperties: false,
          properties: {
            found: { type: "boolean" },
            official_name: { type: "string" },
            homepage_url: { type: "string" },
            update_list_url: { type: "string" },
            event_list_url: { type: "string" },
          },
          required: ["found", "official_name", "homepage_url", "update_list_url", "event_list_url"],
        },
      },
    },
  });
  return JSON.parse(res.output_text) as Found;
}

export function buildConfig(name: string, homepage: string, updateUrl: string, eventUrl?: string): GameConfig {
  const urls = [homepage, updateUrl, eventUrl].filter((u): u is string => !!u && isPublicWebUrl(u));
  const sources: Source[] = [
    { type: "auto", listUrl: updateUrl, label: "업데이트", kind: "update", maxPosts: 8 } satisfies AutoSource & Source,
  ];
  if (eventUrl && isPublicWebUrl(eventUrl) && eventUrl !== updateUrl) {
    sources.push({ type: "auto", listUrl: eventUrl, label: "이벤트", kind: "event", maxPosts: 6 });
  }
  return {
    id: idFor(`${name}|${updateUrl}`),
    name,
    aliases: [],
    emoji: "🎮",
    officialHosts: [...new Set(urls.map((u) => new URL(u).hostname))],
    examples: ["최근 업데이트 요약해 주세요", "지금 진행 중인 이벤트 알려주세요"],
    sources,
  };
}

/** 실제로 읽어 보고, 다음 질문부터는 목록 분석을 건너뛰도록 골라 둔 글 주소를 설정에 넣어 둡니다. */
export async function verifyAndFreeze(config: GameConfig): Promise<DiscoverResult> {
  let posts;
  try {
    posts = await getPosts(config);
  } catch (err) {
    console.warn("[discover] 게시판 읽기 실패:", err);
    return { ok: false, reason: "read_failed" };
  }
  if (!posts.length) return { ok: false, reason: "no_posts" };
  const frozen: GameConfig = {
    ...config,
    sources: config.sources?.map((s) => {
      if (s.type !== "auto") return s;
      const links = posts.filter((p) => p.kind === (s.kind ?? "update")).map((p) => p.id);
      return { ...s, links };
    }),
  };
  return {
    ok: true,
    config: frozen,
    updateCount: posts.filter((p) => p.kind !== "event").length,
    eventCount: posts.filter((p) => p.kind === "event").length,
  };
}

/** 게임 이름만으로 공식 홈페이지를 찾아 분석합니다. */
export async function discoverByName(name: string): Promise<DiscoverResult> {
  const found = await findOfficialBoards(name);
  if (!found.found || !isPublicWebUrl(found.update_list_url)) return { ok: false, reason: "not_found" };
  const homepage = isPublicWebUrl(found.homepage_url) ? found.homepage_url : found.update_list_url;
  const eventUrl =
    found.event_list_url && isPublicWebUrl(found.event_list_url) && sameSite(found.event_list_url, homepage)
      ? found.event_list_url
      : undefined;
  if (!sameSite(found.update_list_url, homepage)) return { ok: false, reason: "not_official" };
  return verifyAndFreeze(buildConfig(found.official_name || name, homepage, found.update_list_url, eventUrl));
}

/** 사용자가 준 링크(업데이트 공지 목록이나 글 하나)로 분석합니다. */
export async function discoverByUrl(name: string, url: string): Promise<DiscoverResult> {
  if (!isPublicWebUrl(url)) return { ok: false, reason: "bad_url" };
  const isEvent = /event|이벤트/i.test(decodeURI(url));
  const config = buildConfig(name, url, url);
  config.sources = [
    {
      type: "auto",
      listUrl: url,
      label: isEvent ? "이벤트" : "업데이트",
      kind: isEvent ? "event" : "update",
      maxPosts: 10,
    },
  ];
  return verifyAndFreeze(config);
}
