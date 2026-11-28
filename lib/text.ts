import * as cheerio from "cheerio";
import { withCrop } from "./imageCrop";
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

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * 긴 이벤트 포스터 나누기
 * 메이플스토리 같은 사이트는 포스터 이미지 한 장 위에, 검색용으로 투명한 글자를
 * "top: 6.50%" 처럼 이미지 속 위치와 함께 올려 둡니다. 이 위치를 이용해
 * 큰 제목(항목)마다 포스터를 나누고, 각 항목 글 옆에 '그 부분만 자른 이미지' 표시를 둡니다.
 */
function splitPosters($: cheerio.CheerioAPI, baseUrl?: string) {
  $("div").each((_, el) => {
    const box = $(el);
    const img = box
      .children("img")
      .filter((_, i) => !/position:\s*absolute/i.test(i.attribs.style ?? ""))
      .first();
    if (!img.length) return;

    const lines = box
      .children("p, div, span")
      .toArray()
      .map((c) => {
        const style = c.attribs?.style ?? "";
        const top = style.match(/(?:^|;)\s*top:\s*([\d.]+)%/);
        const text = $(c).text().replace(/\s+/g, " ").trim();
        const size = Number(style.match(/font-size:\s*([\d.]+)px/)?.[1] ?? 0);
        return top && text ? { top: Number(top[1]), size, text } : null;
      })
      .filter((l): l is { top: number; size: number; text: string } => !!l)
      .sort((a, b) => a.top - b.top);
    if (lines.length < 3) return;

    let src = img.attr("src") || img.attr("data-src") || "";
    try {
      src = baseUrl ? new URL(src, baseUrl).toString() : src;
    } catch {}
    if (!isContentImage(src, img.attr("style"), img.attr("width"))) return;

    // 큰 글씨(제목)를 항목의 시작으로 봅니다
    const sizes = lines.map((l) => l.size).filter(Boolean).sort((a, b) => a - b);
    const median = sizes[Math.floor(sizes.length / 2)] || 0;
    const isHeading = (l: { size: number }) => l.size >= 40 || (median > 0 && l.size >= median * 1.6);
    const isSubHeading = (l: { size: number }) => l.size >= 30 || (median > 0 && l.size >= median * 1.25);

    // 너무 가까운 제목(탭 메뉴 등, 1% 미만 간격)은 다음 제목과 한 덩어리로
    const raw = lines.filter(isHeading).map((l) => l.top);
    const starts: number[] = [];
    raw.forEach((t, i) => {
      if (i + 1 < raw.length && raw[i + 1] - t < 1) return;
      starts.push(t);
    });
    if (!starts.length || starts[0] > 1.5) starts.unshift(0);
    // 앞 칸이 합쳐졌으면 시작점을 앞 제목 위치까지 당겨 잘림 방지
    const firstTops = starts.map((s, i) => (i === 0 ? 0 : Math.min(s, ...raw.filter((t) => t < s && t >= (starts[i - 1] ?? 0) + 1))));

    const MAX_PART = 8; // 한 조각이 포스터의 8%보다 길면 작은 제목 기준으로 더 나눔
    const parts: string[] = [];
    starts.forEach((start, i) => {
      const next = starts[i + 1] ?? 101;
      const from = firstTops[i];
      const inSection = lines.filter((l) => l.top >= from && l.top < next);
      if (!inSection.length) return;

      // 조각 경계: 항목 시작 + (길면) 작은 제목들
      const cuts = [from];
      if (next - from > MAX_PART) {
        for (const l of inSection) {
          if (l.top - cuts[cuts.length - 1] >= 2 && next - l.top >= 2 && isSubHeading(l)) cuts.push(l.top);
        }
      }
      parts.push(`## ${inSection.find((l) => l.top >= start)?.text ?? inSection[0].text}`);
      cuts.forEach((c, j) => {
        const end = cuts[j + 1] ?? next;
        const t0 = i === 0 && j === 0 ? 0 : Math.max(0, c - 0.4);
        const t1 = Math.min(100, Math.max(t0 + 0.5, end - 0.4));
        const piece = inSection.filter((l) => l.top >= c && l.top < end);
        if (!piece.length) return;
        // 조각마다 '### 작은 제목'을 붙여, 검색할 때 조각 단위로 따로 찾을 수 있게 합니다
        parts.push(
          ...(j > 0 ? [`### ${piece[0].text}`] : []),
          imageMarker(withCrop(src, t0, t1), piece[0].text).trim(),
          ...piece.slice(j > 0 ? 1 : 0).map((l) => l.text),
        );
      });
    });
    box.replaceWith(`\n${escapeHtml(parts.join("\n"))}\n`);
  });
}

/** 게시글 HTML → 줄 단위 텍스트 (이미지는 위치 표시로 남김) */
export function htmlToText(html: string, baseUrl?: string): string {
  const $ = cheerio.load(html);
  $("script, style, noscript, iframe").remove();
  splitPosters($, baseUrl);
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
  // 제목 태그는 "## 제목" 으로 남겨 항목 구분에 씁니다
  $("h1, h2, h3, h4").each((_, el) => {
    $(el).prepend("\n## ");
  });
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
  // 2026-11-17T19:00:00Z 처럼 시간대가 붙은 값은 한국 날짜로 바꿉니다
  const iso = String(raw).match(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})/);
  if (iso) {
    const d = new Date(iso[0]);
    if (!Number.isNaN(d.getTime())) return new Date(d.getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10);
  }
  const m = String(raw).match(/(\d{4})[.\-/년\s]+(\d{1,2})[.\-/월\s]+(\d{1,2})/);
  if (!m) return "";
  return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
}

// ▶ ■ ◆ 같은 기호로 시작하는 줄을 새 항목의 시작으로 봅니다.
const SECTION_START = /^(▶|■|◆|●|◈|□|◇|▣|【|#{1,4}\s|<[^>]{2,40}>$|\d{1,2}\.\s)/;
const MIN_CHUNK = 200;
const MAX_CHUNK = 1800;

/**
 * 버그·오류 수정 내용은 답변에 쓰지 않습니다.
 * - BUG_SECTION: "버그 수정", "오류 수정", "개선 사항" 같은 제목 → 다음 제목이 나올 때까지 통째로 제외
 * - BUG_LINE: "~ 현상 수정", "~ 오류가 수정됩니다" 같은 줄 → 그 줄(제목이면 그 아래 내용까지) 제외
 */
const BUG_SECTION =
  /^(##\s*|[[(【<▶■◆●□◇▣]\s*)*(버그\s*수정|오류\s*수정|버그\s*픽스|bug\s*fix|수정\s*사항|개선\s*사항|알려진\s*(문제|이슈)|해결된\s*(문제|이슈))/i;
const BUG_LINE =
  /(현상|오류|버그|문제|이슈|에러|오작동|끊김|멈추는)[^\n]{0,60}?(수정|해결|조치|개선|완화)|(수정|해결|완화)(됩니다|되었습니다|했습니다|하였습니다|될 예정)|^[▶■◆●\-·※\s[\]가-힣A-Za-z0-9.,()'"]{0,80}(현상|오류)\s*$/;

export const isBugFixLine = (line: string) => BUG_SECTION.test(line) || BUG_LINE.test(line);

/** 게시글을 항목(섹션) 단위로 잘라 검색하기 좋게 만듭니다. 버그 수정 내용은 여기서 빠집니다. */
export function chunkPosts(posts: Post[], { excludeBugFixes = true } = {}): Chunk[] {
  const chunks: Chunk[] = [];
  posts.forEach((post, postRank) => {
    const kind = post.kind ?? "update";
    let buf: string[] = [];
    let size = 0;
    let skipping = false;
    const flush = () => {
      const text = buf.join("\n").trim();
      if (text) chunks.push({ postTitle: post.title, date: post.date, text, postRank, kind });
      buf = [];
      size = 0;
    };
    for (const line of post.text.split("\n")) {
      const startsSection = SECTION_START.test(line) || BUG_SECTION.test(line);
      if (excludeBugFixes) {
        if (startsSection) {
          // 새 항목이 시작되면, 그 항목이 버그 수정인지 다시 판단
          skipping = isBugFixLine(line);
          if (skipping) continue;
        }
        if (skipping || BUG_LINE.test(line)) continue;
      }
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

  // 본문과 글 제목을 따로 봅니다. 글 제목은 같은 글의 모든 조각에 똑같이 붙어 있어서,
  // 제목에서 맞는 검색어는 점수를 적게 줘야 본문에서 딱 맞는 조각이 위로 올라옵니다.
  const bodies = chunks.map((c) => norm(stripImages(c.text)));
  const titles = chunks.map((c) => norm(c.postTitle));
  const normed = bodies.map((b, i) => `${titles[i]}\n${b}`);
  const N = chunks.length;
  const idf = (needle: string) => {
    const df = normed.filter((t) => t.includes(needle)).length;
    return df === 0 ? 0 : Math.log(1 + N / df);
  };
  const termIdf = new Map(terms.map((t) => [t, idf(t)]));
  const grams = [...new Set(terms.flatMap(bigrams))];
  const gramIdf = new Map(grams.map((g) => [g, idf(g)]));

  const scored = chunks.map((chunk, i) => {
    const body = bodies[i];
    const title = titles[i];
    let score = 0;
    const matched: string[] = [];
    // 긴 검색어부터 보고, 이미 맞은 긴 검색어에 포함된 짧은 검색어("블루아카" ⊂ "블루아카이브")는 두 번 세지 않음
    for (const t of [...terms].sort((a, b) => b.length - a.length)) {
      if (matched.some((m) => m.includes(t))) continue;
      const weight = (termIdf.get(t) ?? 0) * (1 + t.length / 4);
      if (body.includes(t)) {
        score += weight * Math.min(body.split(t).length - 1, 3);
        matched.push(t);
      } else if (title.includes(t)) {
        score += weight * 0.3;
        matched.push(t);
      }
    }
    for (const g of grams) {
      if (body.includes(g)) score += (gramIdf.get(g) ?? 0) * 0.15;
      else if (title.includes(g)) score += (gramIdf.get(g) ?? 0) * 0.05;
    }
    // 같은 점수라면 최근 글을 조금 더 우선
    score *= 1 + 0.15 / (1 + chunk.postRank);
    return { chunk, score };
  });

  const best = scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score);
  if (!best.length) return [];
  // 1등보다 한참 낮은 점수는 버립니다 (엉뚱한 글자 조각 일치 방지)
  const cutoff = best[0].score * 0.2;

  const picked: Chunk[] = [];
  const seen = new Set<string>();
  let used = 0;
  for (const { chunk, score } of best) {
    if (score < cutoff) break;
    // PC용·모바일용 포스터처럼 글 내용이 똑같은 조각은 한 번만
    const key = norm(stripImages(chunk.text));
    if (seen.has(key)) continue;
    if (used + chunk.text.length > budgetChars) continue;
    seen.add(key);
    picked.push(chunk);
    used += chunk.text.length;
  }
  return picked;
}

/** "최신 업데이트 알려줘" 처럼 키워드가 없는 질문용: 가장 최근 글 앞부분 */
export function latestChunks(chunks: Chunk[], budgetChars = 9000): Chunk[] {
  const picked: Chunk[] = [];
  let used = 0;
  const newest = Math.min(...chunks.map((c) => c.postRank));
  for (const c of chunks.filter((c) => c.postRank === newest)) {
    if (used + c.text.length > budgetChars) break;
    picked.push(c);
    used += c.text.length;
  }
  return picked;
}
