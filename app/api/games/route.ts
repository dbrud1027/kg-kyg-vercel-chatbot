import { toSummary } from "@/lib/games";
import { getSettings, listAdminGames } from "@/lib/store";

/** 사용자 화면용: 관리자가 링크로 추가한 게임 목록과 인사말 */
export async function GET() {
  const [games, settings] = await Promise.all([listAdminGames(), getSettings()]);
  return Response.json(
    { games: games.map(toSummary), greeting: settings.rules.greeting },
    { headers: { "Cache-Control": "no-store" } },
  );
}
