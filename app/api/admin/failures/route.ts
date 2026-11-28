import { isAdmin, unauthorized } from "@/lib/admin";
import { updateFailures } from "@/lib/store";

/** 탐색 실패 항목을 '처리됨'으로 표시하거나 되돌립니다. */
export async function PATCH(req: Request) {
  if (!isAdmin(req)) return unauthorized();
  const { id, resolved } = (await req.json().catch(() => ({}))) as { id?: string; resolved?: boolean };
  if (!id) return Response.json({ error: "잘못된 요청이에요." }, { status: 400 });
  await updateFailures((list) => list.map((f) => (f.id === id ? { ...f, resolved: resolved !== false } : f)));
  return Response.json({ ok: true });
}

/** 탐색 실패 항목 삭제 */
export async function DELETE(req: Request) {
  if (!isAdmin(req)) return unauthorized();
  const id = new URL(req.url).searchParams.get("id") ?? "";
  await updateFailures((list) => list.filter((f) => f.id !== id));
  return Response.json({ ok: true });
}
