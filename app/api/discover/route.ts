import { discoverByName, discoverByUrl } from "@/lib/discover";
import { toSummary } from "@/lib/games";
import { signGame } from "@/lib/sign";

export const maxDuration = 60;

/**
 * 모르는 게임 자동 분석
 * POST { name } → 웹 검색으로 공식 홈페이지를 찾아 분석
 * POST { name, url } → 사용자가 준 링크로 분석
 */
export async function POST(req: Request) {
  let body: { name?: string; url?: string };
  try {
    body = await req.json();
  } catch {
    return Response.json({ ok: false, reason: "bad_request" }, { status: 400 });
  }
  const name = (body.name ?? "").trim().slice(0, 60);
  const url = (body.url ?? "").trim();
  if (!name && !url) return Response.json({ ok: false, reason: "bad_request" }, { status: 400 });

  try {
    const result = url ? await discoverByUrl(name || "이 게임", url) : await discoverByName(name);
    if (!result.ok) return Response.json(result);
    return Response.json({
      ok: true,
      game: { ...toSummary(result.config), auto: true },
      signed: signGame(result.config),
      updateCount: result.updateCount,
      eventCount: result.eventCount,
    });
  } catch (err) {
    console.error("[discover] 실패:", err);
    return Response.json({ ok: false, reason: "error" });
  }
}
