// 사용법: npx tsx scripts/update-dates.ts [게임id]
// 업데이트 게시판 글의 날짜·요일을 보여 줘서 정기 업데이트 주기(games/*.json 의 schedule)를 정할 때 참고하는 용도입니다.
import { loadGames } from "../lib/games";
import { getPosts } from "../lib/sources";

const DAYS = "일월화수목금토";
async function main() {
  const [id] = process.argv.slice(2);
  for (const game of loadGames().filter((g) => !id || g.id === id)) {
    try {
      const posts = (await getPosts(game)).filter((p) => p.kind !== "event");
      console.log(`\n=== ${game.name} (${game.id}) 업데이트 글 ${posts.length}개`);
      for (const p of posts.slice(0, 40)) {
        const day = DAYS[new Date(`${p.date}T12:00:00Z`).getUTCDay()];
        console.log(`  ${p.date}(${day}) ${p.title.slice(0, 60)}`);
      }
    } catch (e) {
      console.log(`\n=== ${game.name}: 실패 ${e instanceof Error ? e.message : e}`);
    }
  }
}
main();
