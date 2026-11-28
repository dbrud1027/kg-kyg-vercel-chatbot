/**
 * 등록되지 않은 게임용 자동 분석 도구
 * - extractMain: 페이지 구조를 몰라도 글이 가장 많이 모인 영역을 본문으로 찾음
 * - pickPostLinks: 목록 페이지의 링크 중 실제 공지/이벤트 게시글 링크를 GPT가 고름
 */
import * as cheerio from "cheerio";
import type { AnyNode, Element } from "domhandler";
import { EFFORT, getClient, MODEL } from "./llm";
import { cleanText, htmlToText, toIsoDate } from "./text";

const NOISE = "script, style, noscript, iframe, header, nav, footer, aside, form, button, select, svg";

/** 본문 후보 점수: 직접 들고 있는 글자가 많은 문단일수록, 그 부모·조부모 영역 점수를 올립니다. */
function bestContentNode($: cheerio.CheerioAPI): cheerio.Cheerio<AnyNode> {
  const scores = new Map<Element, number>();
  $("p, li, td, dd, span, div, h2, h3").each((_, el) => {
    const own = $(el)
      .contents()
      .filter((_, n) => n.type === "text")
      .text()
      .replace(/\s+/g, " ")
      .trim();
    if (own.length < 15) return;
    const s = Math.min(own.length, 400);
    const parent = el.parent as Element | null;
    const grand = parent?.parent as Element | null;
    for (const [node, w] of [
      [el, 0.5],
      [parent, 1],
      [grand, 0.6],
    ] as const) {
      if (node && node.type === "tag") scores.set(node, (scores.get(node) ?? 0) + s * w);
    }
  });
  let best: Element | null = null;
  let bestScore = 0;
  for (const [node, score] of scores) {
    // 링크 글자가 대부분인 영역(메뉴·목록)은 감점
    const text = $(node).text().length || 1;
    const linkText = $(node).find("a").text().length;
    const adjusted = score * (1 - Math.min(linkText / text, 0.9));
    if (adjusted > bestScore) {
      best = node;
      bestScore = adjusted;
    }
  }
  return best ? $(best) : $("body");
}

export function extractMain(html: string, url: string): { title: string; date: string; text: string } {
  const $ = cheerio.load(html);
  const clean = (s?: string) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  const siteTitle = clean($('meta[property="og:title"]').attr("content")) || clean($("title").text());
  const metaDate =
    $('meta[property="article:published_time"]').attr("content") ||
    $("time[datetime]").first().attr("datetime") ||
    "";
  $(NOISE).remove();
  const main = bestContentNode($);
  // 사이트 이름만 들어 있는 og:title 보다, 페이지 안의 글 제목을 먼저 씁니다
  const GENERIC = /^(공지사항|공지|이벤트|업데이트|뉴스|새소식|소식|news|notice|event|update)$/i;
  const candidates = [
    ...main.find("h1, h2, h3").toArray(),
    ...$("h1, h2, h3, [class*=subject], [class*=title], [class*=tit]").toArray(),
  ]
    .map((el) =>
      clean($(el).text())
        // "제목 작성자 2026.11.27 21:14" 처럼 뒤에 붙은 작성자·날짜는 떼어 냄
        .replace(/\s+\S*\s*\d{4}[.\-/]\s?\d{1,2}[.\-/]\s?\d{1,2}.*$/, "")
        .trim(),
    )
    .filter((s) => s.length >= 4 && s.length <= 120 && s !== siteTitle && !GENERIC.test(s));
  const title = candidates[0] || siteTitle;
  const text = htmlToText($.html(main), url);
  const date = toIsoDate(metaDate) || toIsoDate(cleanText($("body").text()).slice(0, 3000)) || toIsoDate(text);
  return { title, date, text };
}

export function mainTextPreview(html: string): string {
  const $ = cheerio.load(html);
  $(NOISE).remove();
  return cleanText(bestContentNode($).text()).slice(0, 1500);
}

/** 목록 페이지의 링크 중 실제 게시글(업데이트·패치노트·이벤트 글) 링크를 최신순으로 고릅니다. */
export async function pickPostLinks(
  gameName: string,
  listUrl: string,
  links: { url: string; text: string }[],
  preview: string,
  max: number,
): Promise<{ isSinglePost: boolean; urls: string[] }> {
  if (!links.length && preview.length < 200) throw new Error("페이지 내용을 읽을 수 없어요 (자바스크립트로 그리는 페이지일 수 있어요)");
  const listing = links.map((l, i) => `${i}\t${l.text}\t${new URL(l.url).pathname}${new URL(l.url).search}`).join("\n");
  const res = await getClient().responses.create({
    model: MODEL,
    reasoning: { effort: EFFORT },
    instructions: [
      `너는 게임 "${gameName}" 공식 홈페이지의 게시판 페이지를 분석하는 도우미야.`,
      "아래는 페이지 본문 앞부분과, 페이지 안의 링크 목록(번호, 링크 글자, 주소)이야.",
      "- is_single_post: 이 페이지가 게시판 목록이 아니라 공지/패치노트/이벤트 글 하나의 본문이면 true.",
      `- indices: 목록 페이지라면, 업데이트 안내·패치노트·이벤트 안내 같은 개별 게시글 링크의 번호를 최신 글부터 최대 ${max}개.`,
      "  메뉴, 카테고리, 페이지 번호, 로그인, 다운로드, 고객센터, 다른 게임, SNS 링크는 빼.",
    ].join("\n"),
    input: `페이지 주소: ${listUrl}\n\n[본문 앞부분]\n${preview}\n\n[링크 목록]\n${listing}`,
    text: {
      format: {
        type: "json_schema",
        name: "post_links",
        strict: true,
        schema: {
          type: "object",
          additionalProperties: false,
          properties: {
            is_single_post: { type: "boolean" },
            indices: { type: "array", items: { type: "integer" } },
          },
          required: ["is_single_post", "indices"],
        },
      },
    },
  });
  const out = JSON.parse(res.output_text) as { is_single_post: boolean; indices: number[] };
  const urls = [...new Set(out.indices.map((i) => links[i]?.url).filter((u): u is string => !!u))].slice(0, max);
  return { isSinglePost: out.is_single_post && urls.length === 0, urls };
}
