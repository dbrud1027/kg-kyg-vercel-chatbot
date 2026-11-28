import fs from "node:fs";
import path from "node:path";
import * as cheerio from "cheerio";
import type { FilesSource, GameConfig, HtmlSource, JsonApiSource, Post } from "./types";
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

/** 공식 홈페이지(officialHosts)가 아닌 주소는 절대 가져오지 않습니다. */
async function fetchOfficial(game: GameConfig, url: string): Promise<Response> {
  const host = new URL(url).hostname;
  if (!game.officialHosts.includes(host)) {
    throw new Error(`공식 홈페이지가 아닌 주소라서 가져오지 않았어요: ${host}`);
  }
  const res = await fetch(url, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36",
      "Accept-Language": "ko-KR,ko;q=0.9",
    },
    signal: AbortSignal.timeout(15000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`${url} 응답 오류 (${res.status})`);
  return res;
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

async function jsonApiPosts(game: GameConfig, src: JsonApiSource): Promise<Post[]> {
  const max = src.maxPosts ?? 40;
  const items = await cached(`${game.id}:list`, LIST_TTL, async () => {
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
    cached(`${game.id}:post:${item.id}`, POST_TTL, async () => {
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

async function htmlPosts(game: GameConfig, src: HtmlSource): Promise<Post[]> {
  const max = src.maxPosts ?? 20;
  const pattern = new RegExp(src.linkPattern, "i");
  const urls = await cached(`${game.id}:list`, LIST_TTL, async () => {
    const out: string[] = [];
    for (let page = 1; out.length < max && page <= 10; page++) {
      const pageUrl = src.listUrl.replace("{page}", String(page));
      const $ = cheerio.load(await (await fetchOfficial(game, pageUrl)).text());
      const before = out.length;
      $("a[href]").each((_, a) => {
        const href = ($(a).attr("href") ?? "").split(/[?#]/)[0];
        if (!pattern.test(href)) return;
        const abs = new URL(href, pageUrl).toString();
        if (!out.includes(abs)) out.push(abs);
      });
      if (out.length === before) break;
    }
    return out.slice(0, max);
  });

  const posts = await mapLimit(urls, CONCURRENCY, (url) =>
    cached(`${game.id}:post:${url}`, POST_TTL, async () => {
      const $ = cheerio.load(await (await fetchOfficial(game, url)).text());
      const title = cleanText($(src.titleSelector).first().text()).replace(/^수정\d*\s*/, "");
      const date = toIsoDate(src.dateSelector ? $(src.dateSelector).first().text() : "");
      const text = htmlToText($(src.contentSelector).first().html() ?? "", url);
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

/** 게임 설정에 맞는 방식으로 업데이트 게시글을 최신순으로 가져옵니다. */
export async function getPosts(game: GameConfig): Promise<Post[]> {
  const src = game.source;
  switch (src.type) {
    case "json-api":
      return jsonApiPosts(game, src);
    case "html":
      return htmlPosts(game, src);
    case "files":
      return filePosts(src);
  }
}
