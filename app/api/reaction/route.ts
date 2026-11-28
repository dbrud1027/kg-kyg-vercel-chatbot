import { REACTIONS, setReaction } from "@/lib/store";

/**
 * 개미의 답변에 이모티콘 반응 남기기
 * POST { logId, emoji }  — emoji 가 null 이면 반응 지우기
 */
export async function POST(req: Request) {
  const { logId, emoji } = (await req.json().catch(() => ({}))) as { logId?: string; emoji?: string | null };
  if (typeof logId !== "string" || !/^[a-z0-9]{6,40}$/.test(logId)) {
    return Response.json({ error: "잘못된 요청이에요." }, { status: 400 });
  }
  if (emoji !== null && !REACTIONS.includes(emoji as (typeof REACTIONS)[number])) {
    return Response.json({ error: "사용할 수 없는 반응이에요." }, { status: 400 });
  }
  await setReaction(logId, emoji ?? null);
  return Response.json({ ok: true });
}
