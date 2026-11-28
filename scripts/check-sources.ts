// 사용법: npx tsx scripts/check-sources.ts [게임id] [검색어...]
// games 폴더에 새 게임을 추가했을 때 공식 홈페이지를 잘 읽는지 확인하는 용도입니다.
import { loadGames } from "../lib/games";
import { getPosts } from "../lib/sources";
import { chunkPosts, searchChunks } from "../lib/text";

async function main() {
  const [id, ...keywords] = process.argv.slice(2);
  for (const game of loadGames().filter((g) => !id || g.id === id)) {
    const t = Date.now();
    const posts = await getPosts(game);
    const chunks = chunkPosts(posts);
    console.log(`\n=== ${game.name}: 글 ${posts.length}개, 항목 ${chunks.length}개 (${Date.now() - t}ms)`);
    for (const p of posts.slice(0, 5)) console.log(`  ${p.date} ${p.title} (${p.text.length}자)`);
    if (keywords.length) {
      for (const c of searchChunks(chunks, keywords).slice(0, 5)) {
        console.log(`\n--- [${c.date}] ${c.postTitle}\n${c.text.slice(0, 300)}`);
      }
    }
  }
}
main();
