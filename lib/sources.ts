import fs from "node:fs";
import path from "node:path";
import * as cheerio from "cheerio";
import { extractMain, mainTextPreview, pickPostLinks } from "./auto";
import type { AutoSource, BoardKind, FilesSource, GameConfig, HtmlSource, JsonApiSource, Post, Source } from "./types";
import { cleanText, htmlToText, imageMarker, toIsoDate } from "./text";

const LIST_TTL = 10 * 60 * 1000; // 목록은 10분마다 새로 확인
const POST_TTL = 60 * 60 * 1000; // 본문은 1시간 캐시 (공지가 수정될 수 있으므로)
const CONCURRENCY = 6;

type Entry<T> = { value: T; expires: number };
const cache = new Map<string, Entry<unknown>>();

async function cached<T>(key: string, ttl: number, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key) as Entry<T> | undefined;
  if (hit && hit.expires > Date.now()) return hit.value;
  const value = await load();
  cache.set(key, { value, expires: Date.now() + ttl });
  return value;
}

/** 사내망·내 컴퓨터 주소 같은 곳은 막습니다 (사용자가 링크를 직접 줄 수 있으므로). */
export function isPublicWebUrl(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return false;
  const h = u.hostname.toLowerCase();
  if (!h.includes(".") || h.endsWith(".local") || h.endsWith(".internal") || h === "localhost") return false;
  if (/^[\d.]+$/.test(h) || h.includes(":") || h.startsWith("[")) return false; // IP 주소로 직접 접근 금지
  return true;
}

/**
 * 응답을 글자로 읽습니다. 오래된 한국 사이트는 UTF-8이 아닌 EUC-KR을 쓰는 경우가 있어서,
 * 응답 헤더나 <meta charset>을 보고 알맞게 해석합니다.
 */
export async function readText(res: Response): Promise<string> {
  const buf = new Uint8Array(await res.arrayBuffer());
  const fromHeader = res.headers.get("content-type")?.match(/charset=([\w-]+)/i)?.[1];
  const head = new TextDecoder("latin1").decode(buf.slice(0, 4096));
  const fromMeta = head.match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1];
  let charset = (fromHeader || fromMeta || "utf-8").toLowerCase();
  if (["ks_c_5601-1987", "ksc5601", "cp949", "x-windows-949", "ms949"].includes(charset)) charset = "euc-kr";
  try {
    return new TextDecoder(charset).decode(buf);
  } catch {
    return new TextDecoder("utf-8").decode(buf);
  }
}

/** 공식 홈페이지(officialHosts)가 아닌 주소는 절대 가져오지 않습니다. 리다이렉트도 한 단계씩 확인합니다. */
export async function fetchOfficial(game: GameConfig, url: string): Promise<Response> {
  let current = url;
  for (let hop = 0; hop < 5; hop++) {
    const host = new URL(current).hostname;
    if (!game.officialHosts.includes(host) || !isPublicWebUrl(current)) {
      throw new Error(`공식 홈페이지가 아닌 주소라서 가져오지 않았어요: ${host}`);
    }
    const res = await fetch(current, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36",
        "Accept-Language": "ko-KR,ko;q=0.9",
      },
      signal: AbortSignal.timeout(15000),
      cache: "no-store",
      redirect: "manual",
    });
    const location = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && location) {
      current = new URL(location, current).toString();
      continue;
    }
    if (!res.ok) throw new Error(`${current} 응답 오류 (${res.status})`);
    return res;
  }
  throw new Error(`${url} 리다이렉트가 너무 많아요`);
}

function getPath(obj: unknown, p: string): unknown {
  return p.split(".").reduce<unknown>((o, key) => (o == null ? undefined : (o as Record<string, unknown>)[key]), obj);
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return results;
}

// ---------- json-api ----------

type ListItem = { id: string; title: string; date: string; url: string };

async function jsonApiPosts(game: GameConfig, src: JsonApiSource, key: string): Promise<Post[]> {
  const max = src.maxPosts ?? 40;
  const items = await cached(`${key}:list`, LIST_TTL, async () => {
    const out: ListItem[] = [];
    for (let page = 1; out.length < max && page <= 20; page++) {
      const res = await fetchOfficial(game, src.listUrl.replace("{page}", String(page)));
      const list = getPath(await res.json(), src.listItemsPath);
      if (!Array.isArray(list) || list.length === 0) break;
      for (const raw of list) {
        const id = String(getPath(raw, src.idField));
        out.push({
          id,
          title: String(getPath(raw, src.titleField) ?? ""),
          date: toIsoDate(String(getPath(raw, src.dateField) ?? "")),
          url: src.detailUrl.replace("{id}", encodeURIComponent(id)),
        });
      }
    }
    return out.slice(0, max);
  });

  const posts = await mapLimit(items, CONCURRENCY, (item) =>
    cached(`${key}:post:${item.id}`, POST_TTL, async () => {
      const res = await fetchOfficial(game, item.url);
      const html = String(getPath(await res.json(), src.detailContentPath) ?? "");
      return { id: item.id, title: item.title, date: item.date, text: htmlToText(html, item.url) } satisfies Post;
    }).catch((err) => {
      console.warn(`[sources] ${game.id} ${item.id} 실패:`, err);
      return null;
    }),
  );
  return posts.filter((p): p is Post => !!p);
}

// ---------- html ----------

async function htmlPosts(game: GameConfig, src: HtmlSource, key: string): Promise<Post[]> {
  const max = src.maxPosts ?? 20;
  const pattern = new RegExp(src.linkPattern ?? "$^", "i");
  const urls = await cached(`${key}:list`, LIST_TTL, async () => {
    const out: string[] = [];
    for (let page = 1; out.length < max && page <= 10; page++) {
      const pageUrl = src.listUrl.replace("{page}", String(page));
      const $ = cheerio.load(await readText(await fetchOfficial(game, pageUrl)));
      const before = out.length;
      $("a[href]").each((_, a) => {
        const raw = $(a).attr("href") ?? "";
        // 링크 모양은 경로만 보고 판단하되, 주소는 ?n4ArticleSN=123 같은 쿼리까지 그대로 씁니다
        if (!pattern.test(raw.split(/[?#]/)[0])) return;
        const url = new URL(raw, pageUrl);
        url.hash = "";
        const abs = url.toString();
        // 대소문자만 다른 같은 링크(n4ArticleSN / n4articlesn)는 하나로
        if (!out.some((u) => u.toLowerCase() === abs.toLowerCase())) out.push(abs);
      });
      if (src.idAttribute && src.detailUrl) {
        const attr = src.idAttribute;
        $(`[${attr}]`).each((_, el) => {
          const id = ($(el).attr(attr) ?? "").trim();
          if (!/^[\w-]+$/.test(id)) return;
          const abs = new URL(src.detailUrl!.replace("{id}", id), pageUrl).toString();
          if (!out.includes(abs)) out.push(abs);
        });
      }
      if (out.length === before) break;
    }
    return out.slice(0, max);
  });

  const posts = await mapLimit(urls, CONCURRENCY, (url) =>
    cached(`${key}:post:${url}`, POST_TTL, async () => {
      const $ = cheerio.load(await readText(await fetchOfficial(game, url)));
      const title = cleanText($(src.titleSelector).first().text()).replace(/^수정\d*\s*/, "");
      const date = toIsoDate(src.dateSelector ? $(src.dateSelector).first().text() : "");
      // 이벤트 기간처럼 본문 밖에 있는 정보는 본문 맨 앞에 붙여 둡니다
      const period = src.periodSelector ? cleanText($(src.periodSelector).first().text()).replace(/\n/g, " ") : "";
      // 본문이 여러 영역으로 나뉜 사이트도 있어서, 선택자에 맞는 영역을 모두 이어 붙입니다
      const bodyHtml = $(src.contentSelector)
        .toArray()
        .map((el) => $.html(el))
        .join("\n");
      const body = htmlToText(bodyHtml, url);
      const text = period ? `기간: ${period}\n${body}` : body;
      return { id: url, title, date, text } satisfies Post;
    }).catch((err) => {
      console.warn(`[sources] ${game.id} ${url} 실패:`, err);
      return null;
    }),
  );
  // 고정글 때문에 목록 순서가 섞일 수 있으니 날짜 최신순으로 정렬
  return posts.filter((p): p is Post => !!p && !!p.text).sort((a, b) => b.date.localeCompare(a.date));
}

// ---------- files ----------

/**
 * 폴더 안의 .md/.txt 파일 하나 = 게시글 하나.
 * 파일 맨 위에 "title: 제목", "date: 2026-11-18" 줄을 넣으면 그 값을 씁니다.
 */
function filePosts(src: FilesSource): Post[] {
  const dir = path.join(process.cwd(), "games", src.dir);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => /\.(md|txt)$/i.test(f))
    .map((file) => {
      const raw = fs.readFileSync(path.join(dir, file), "utf8");
      const title = raw.match(/^title:\s*(.+)$/im)?.[1]?.trim() ?? file.replace(/\.(md|txt)$/i, "");
      const date = toIsoDate(raw.match(/^date:\s*(.+)$/im)?.[1] ?? file);
      // 마크다운 이미지 ![설명](https://...) 도 이미지로 인식
      const text = cleanText(
        raw
          .replace(/^(title|date):.*$/gim, "")
          .replace(/!\[([^\]]*)\]\((https:\/\/[^)\s]+)\)/g, (_, alt: string, url: string) => imageMarker(url, alt)),
      );
      return { id: file, title, date, text };
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** 게임에 연결된 게시판 목록 (예전 형식인 단일 "source"도 지원) */
export function gameSources(game: GameConfig): Source[] {
  return game.sources ?? (game.source ? [game.source] : []);
}

async function postsFrom(game: GameConfig, src: Source, key: string): Promise<Post[]> {
  switch (src.type) {
    case "json-api":
      return jsonApiPosts(game, src, key);
    case "html":
      return htmlPosts(game, src, key);
    case "files":
      return filePosts(src);
    case "auto":
      return autoPosts(game, src, key);
  }
}

export const sourceKind = (src: Source): BoardKind => src.kind ?? (src.label?.includes("이벤트") ? "event" : "update");

// ---------- auto (등록되지 않은 게임) ----------

/** 목록 페이지에서 같은 사이트 링크와 글자를 모읍니다. */
export async function collectLinks(game: GameConfig, listUrl: string) {
  const html = await readText(await fetchOfficial(game, listUrl));
  const $ = cheerio.load(html);
  const seen = new Set<string>();
  const links: { url: string; text: string }[] = [];
  $("a[href]").each((_, a) => {
    const href = $(a).attr("href") ?? "";
    if (/^(javascript:|mailto:|#)/i.test(href)) return;
    let abs: URL;
    try {
      abs = new URL(href, listUrl);
    } catch {
      return;
    }
    abs.hash = "";
    if (!game.officialHosts.includes(abs.hostname) || seen.has(abs.toString())) return;
    const text = ($(a).text() || $(a).attr("title") || $(a).find("img").attr("alt") || "").replace(/\s+/g, " ").trim();
    if (text.length < 2) return;
    seen.add(abs.toString());
    links.push({ url: abs.toString(), text: text.slice(0, 100) });
  });
  return { html, links: links.slice(0, 250) };
}

async function autoPosts(game: GameConfig, src: AutoSource, key: string): Promise<Post[]> {
  const max = src.maxPosts ?? 8;
  const urls =
    src.links ??
    (await cached(`${key}:list`, LIST_TTL, async () => {
      const { html, links } = await collectLinks(game, src.listUrl);
      const picked = await pickPostLinks(game.name, src.listUrl, links, mainTextPreview(html), max);
      // 목록이 아니라 글 하나짜리 페이지면 그 페이지 자체를 읽습니다
      return picked.isSinglePost ? [src.listUrl] : picked.urls;
    }));
  const posts = await mapLimit(urls.slice(0, max), CONCURRENCY, (url) =>
    cached(`${key}:post:${url}`, POST_TTL, async () => {
      const page = extractMain(await readText(await fetchOfficial(game, url)), url);
      return { id: url, title: page.title, date: page.date, text: page.text } satisfies Post;
    }).catch((err) => {
      console.warn(`[sources] ${game.id} ${url} 실패:`, err);
      return null;
    }),
  );
  return posts.filter((p): p is Post => !!p && p.text.length >= 80);
}

/**
 * 게임에 연결된 모든 게시판(업데이트, 이벤트 등)의 글을 모아 최신순으로 돌려줍니다.
 * 게시판 하나가 실패해도 나머지 게시판 글로 답할 수 있게 합니다.
 */
export async function getPosts(game: GameConfig): Promise<Post[]> {
  const results = await Promise.allSettled(
    gameSources(game).map(async (src, i) => {
      const posts = await postsFrom(game, src, `${game.id}:${i}`);
      const kind = sourceKind(src);
      return posts.map((p) => ({ ...p, kind, title: src.label ? `[${src.label}] ${p.title}` : p.title }));
    }),
  );
  const ok = results.filter((r) => r.status === "fulfilled");
  if (!ok.length) {
    throw (results.find((r) => r.status === "rejected") as PromiseRejectedResult | undefined)?.reason ?? new Error("연결된 게시판이 없어요");
  }
  for (const r of results) if (r.status === "rejected") console.warn(`[sources] ${game.id} 게시판 하나 실패:`, r.reason);
  return ok.flatMap((r) => r.value).sort((a, b) => b.date.localeCompare(a.date));
}
