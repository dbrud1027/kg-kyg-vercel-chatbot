import { discoverByName, discoverByUrl } from "@/lib/discover";
import { toSummary } from "@/lib/games";
import { signGame } from "@/lib/sign";
import { addFailure, getSettings, newId } from "@/lib/store";

export const maxDuration = 60;

/**
 * 모르는 게임 자동 분석
 * POST { name } → 웹 검색으로 공식 홈페이지를 찾아 분석
 * POST { name, url } → 사용자가 준 링크로 분석
 * 실패하면 관리자 페이지의 '탐색 실패한 게임' 목록에 남겨, 관리자가 직접 링크를 넣을 수 있게 합니다.
 */
export async function POST(req: Request) {
  let body: { name?: string; url?: string; userName?: string };
  try {
    body = await req.json();
  } catch {
    return Response.json({ ok: false, reason: "bad_request" }, { status: 400 });
  }
  const name = (body.name ?? "").trim().slice(0, 60);
  const url = (body.url ?? "").trim().slice(0, 500);
  const userName = (body.userName ?? "").trim().slice(0, 30) || "이름 없음";
  if (!name && !url) return Response.json({ ok: false, reason: "bad_request" }, { status: 400 });

  const fail = async (reason: string) => {
    await addFailure({ id: newId(), ts: new Date().toISOString(), userName, gameName: name || url, reason, url: url || undefined }).catch(
      (err) => console.error("[discover] 실패 기록 저장 실패:", err),
    );
    return Response.json({ ok: false, reason });
  };

  const { limits } = await getSettings();
  if (!limits.allowAutoDiscovery) return fail("disabled");

  try {
    const result = url ? await discoverByUrl(name || "이 게임", url) : await discoverByName(name);
    if (!result.ok) return fail(result.reason);
    return Response.json({
      ok: true,
      game: { ...toSummary(result.config), auto: true },
      signed: signGame(result.config),
      updateCount: result.updateCount,
      eventCount: result.eventCount,
    });
  } catch (err) {
    console.error("[discover] 실패:", err);
    return fail("error");
  }
}
