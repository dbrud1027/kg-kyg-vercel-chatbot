import { isAdmin, unauthorized } from "@/lib/admin";
import { loadGames, toSummary } from "@/lib/games";
import { gameSources } from "@/lib/sources";
import { buildStats } from "@/lib/stats";
import { getSettings, listAdminGames, listChatLogs, listFailures, listKnowledge, listReactions, storageMode } from "@/lib/store";

/** 관리자 페이지에 필요한 데이터를 한 번에 돌려줍니다. */
export async function GET(req: Request) {
  if (!isAdmin(req)) return unauthorized();
  const [settings, knowledge, adminGames, failures, rawLogs, reactions] = await Promise.all([
    getSettings(),
    listKnowledge(),
    listAdminGames(),
    listFailures(),
    listChatLogs(),
    listReactions(),
  ]);
  // 사용자가 답변에 남긴 이모티콘 반응을 기록에 붙여서 보여 줌
  const logs = rawLogs.map((l) => (reactions[l.id] ? { ...l, reaction: reactions[l.id] } : l));
  const describe = (g: ReturnType<typeof loadGames>[number], origin: "file" | "admin") => ({
    ...toSummary(g),
    origin,
    hosts: g.officialHosts,
    boards: gameSources(g).map((s) => ({
      label: s.label ?? "",
      kind: s.kind ?? "",
      url: "listUrl" in s ? s.listUrl : "",
    })),
  });
  return Response.json(
    {
      storage: storageMode(),
      settings,
      knowledge,
      games: [...loadGames().map((g) => describe(g, "file")), ...adminGames.map((g) => describe(g, "admin"))],
      failures,
      logs: logs.slice(0, 1000),
      stats: buildStats(logs),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
