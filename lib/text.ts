import * as cheerio from "cheerio";
import type { Chunk, Post } from "./types";

/**
 * 본문 속 이미지 표시: ⟦IMG 주소|설명⟧
 * 이미지가 공지의 어느 위치(어떤 항목 근처)에 있었는지 텍스트 안에 남겨 둡니다.
 */
export const IMG_MARKER = /⟦IMG (\S+?)(?:\|([^⟧]*))?⟧/g;

export function imageMarker(src: string, alt = ""): string {
  const cleanAlt = alt.replace(/[|⟧\n]/g, " ").trim().slice(0, 60);
  return `\n⟦IMG ${src}${cleanAlt ? `|${cleanAlt}` : ""}⟧\n`;
}

export const stripImages = (s: string) => s.replace(IMG_MARKER, "");

/** 아이콘·추적용 1px 이미지 등은 빼고, https 이미지만 씁니다 (http는 https 사이트에서 막힘). */
function isContentImage(src: string, style = "", width = ""): boolean {
  if (!/^https:\/\//i.test(src)) return false;
  const w = Number(width) || Number(style.match(/(?:^|;)\s*width:\s*(\d+)px/i)?.[1] ?? NaN);
  if (!Number.isNaN(w) && w < 40) return false;
  return !/(icon|ico_|spacer|blank|pixel)/i.test(src);
}

/** 게시글 HTML → 줄 단위 텍스트 (이미지는 위치 표시로 남김) */
export function htmlToText(html: string, baseUrl?: string): string {
  const $ = cheerio.load(html);
  $("script, style, noscript, iframe").remove();
  $("img").each((_, el) => {
    const raw = $(el).attr("src") || $(el).attr("data-src") || "";
    let src = raw;
    try {
      src = baseUrl ? new URL(raw, baseUrl).toString() : raw;
    } catch {}
    $(el).replaceWith(
      isContentImage(src, $(el).attr("style"), $(el).attr("width")) ? imageMarker(src, $(el).attr("alt")) : "",
    );
  });
  $("br").replaceWith("\n");
  $("p, div, li, tr, h1, h2, h3, h4, h5, h6, table, section, dt, dd").each((_, el) => {
    $(el).append("\n");
  });
  $("td, th").each((_, el) => {
    $(el).append(" | ");
  });
  return cleanText($.root().text());
}

export function cleanText(text: string): string {
  return text
    .replace(/ /g, " ")
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").replace(/(\s*\|\s*)+$/, "").trim())
    .filter((line) => line && !/^\[?자세히\]?$/.test(line))
    .join("\n");
}

/** 2026-11-17T16:00:00, 2026.10.22, 2026/1/5 등 → 2026-11-17 */
export function toIsoDate(raw: string | undefined | null): string {
  if (!raw) return "";
  const m = String(raw).match(/(\d{4})[.\-/년\s]+(\d{1,2})[.\-/월\s]+(\d{1,2})/);
  if (!m) return "";
  return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
}

// ▶ ■ ◆ 같은 기호로 시작하는 줄을 새 항목의 시작으로 봅니다.
const SECTION_START = /^(▶|■|◆|●|◈|□|◇|▣|【|#{1,4}\s|<[^>]{2,40}>$|\d{1,2}\.\s)/;
const MIN_CHUNK = 200;
const MAX_CHUNK = 1800;

/** 게시글을 항목(섹션) 단위로 잘라 검색하기 좋게 만듭니다. */
export function chunkPosts(posts: Post[]): Chunk[] {
  const chunks: Chunk[] = [];
  posts.forEach((post, postRank) => {
    let buf: string[] = [];
    let size = 0;
    const flush = () => {
      const text = buf.join("\n").trim();
      if (text) chunks.push({ postTitle: post.title, date: post.date, text, postRank });
      buf = [];
      size = 0;
    };
    for (const line of post.text.split("\n")) {
      const startsSection = SECTION_START.test(line);
      if ((startsSection && size >= MIN_CHUNK) || size + line.length > MAX_CHUNK) flush();
      buf.push(line);
      size += line.length + 1;
    }
    flush();
  });
  return chunks;
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, "");

function bigrams(s: string): string[] {
  const t = norm(s).replace(/[^\p{L}\p{N}]/gu, "");
  const out: string[] = [];
  for (let i = 0; i < t.length - 1; i++) out.push(t.slice(i, i + 2));
  return out;
}

/**
 * 키워드로 관련 항목을 고릅니다.
 * 키워드가 그대로 들어 있으면 큰 점수, 글자 조각(2글자)만 겹치면 작은 점수를 줍니다.
 * 흔한 단어(예: "이벤트")는 여러 글에 다 나오므로 점수를 낮춥니다(IDF).
 */
export function searchChunks(chunks: Chunk[], keywords: string[], budgetChars = 14000): Chunk[] {
  const terms = [...new Set(keywords.map(norm).filter((k) => k.length >= 2))];
  if (!terms.length || !chunks.length) return [];

  const normed = chunks.map((c) => norm(`${c.postTitle}\n${stripImages(c.text)}`));
  const N = chunks.length;
  const idf = (needle: string) => {
    const df = normed.filter((t) => t.includes(needle)).length;
    return df === 0 ? 0 : Math.log(1 + N / df);
  };
  const termIdf = new Map(terms.map((t) => [t, idf(t)]));
  const grams = [...new Set(terms.flatMap(bigrams))];
  const gramIdf = new Map(grams.map((g) => [g, idf(g)]));

  const scored = chunks.map((chunk, i) => {
    const text = normed[i];
    let score = 0;
    for (const t of terms) {
      if (!text.includes(t)) continue;
      const count = text.split(t).length - 1;
      score += (termIdf.get(t) ?? 0) * Math.min(count, 3) * (1 + t.length / 4);
    }
    for (const g of grams) if (text.includes(g)) score += (gramIdf.get(g) ?? 0) * 0.15;
    // 같은 점수라면 최근 글을 조금 더 우선
    score *= 1 + 0.15 / (1 + chunk.postRank);
    return { chunk, score };
  });

  const best = scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score);
  if (!best.length) return [];
  // 1등보다 한참 낮은 점수는 버립니다 (엉뚱한 글자 조각 일치 방지)
  const cutoff = best[0].score * 0.2;

  const picked: Chunk[] = [];
  let used = 0;
  for (const { chunk, score } of best) {
    if (score < cutoff) break;
    if (used + chunk.text.length > budgetChars) continue;
    picked.push(chunk);
    used += chunk.text.length;
  }
  return picked;
}

/** "최신 업데이트 알려줘" 처럼 키워드가 없는 질문용: 최신 글 앞부분 */
export function latestChunks(chunks: Chunk[], budgetChars = 9000): Chunk[] {
  const picked: Chunk[] = [];
  let used = 0;
  for (const c of chunks.filter((c) => c.postRank === 0)) {
    if (used + c.text.length > budgetChars) break;
    picked.push(c);
    used += c.text.length;
  }
  return picked;
}
