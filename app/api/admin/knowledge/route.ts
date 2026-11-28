import { isAdmin, unauthorized } from "@/lib/admin";
import { newId, saveKnowledge, type KnowledgeEntry } from "@/lib/store";

/** 기초 지식 목록 전체 저장 */
export async function PUT(req: Request) {
  if (!isAdmin(req)) return unauthorized();
  const { entries } = (await req.json().catch(() => ({}))) as { entries?: Partial<KnowledgeEntry>[] };
  if (!Array.isArray(entries)) return Response.json({ error: "잘못된 요청이에요." }, { status: 400 });
  const now = new Date().toISOString();
  const list: KnowledgeEntry[] = entries
    .filter((e) => typeof e.title === "string" && typeof e.content === "string" && e.content.trim())
    .slice(0, 100)
    .map((e) => ({
      id: typeof e.id === "string" && e.id ? e.id : newId(),
      gameId: typeof e.gameId === "string" && e.gameId ? e.gameId.slice(0, 60) : "*",
      title: e.title!.trim().slice(0, 100) || "제목 없음",
      content: e.content!.trim().slice(0, 4000),
      updatedAt: typeof e.updatedAt === "string" && e.updatedAt ? e.updatedAt : now,
    }));
  await saveKnowledge(list);
  return Response.json({ ok: true, entries: list });
}
