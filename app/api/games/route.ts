import { connection } from "next/server";
import { toSummary } from "@/lib/games";
import { getSettings, listAdminGames } from "@/lib/store";

/** 사용자 화면용: 관리자가 링크로 추가한 게임 목록과 인사말 (요청마다 최신 값) */
export async function GET() {
  await connection();
  const [games, settings] = await Promise.all([listAdminGames(), getSettings()]);
  return Response.json(
    { games: games.map(toSummary), greeting: settings.rules.greeting },
    { headers: { "Cache-Control": "no-store" } },
  );
}
