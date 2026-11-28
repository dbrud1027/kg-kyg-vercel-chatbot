import { isAdmin, unauthorized } from "@/lib/admin";
import { buildConfig } from "@/lib/discover";
import { loadGames } from "@/lib/games";
import { getPosts, isPublicWebUrl } from "@/lib/sources";
import { listAdminGames, saveAdminGames, updateFailures, type AdminGame } from "@/lib/store";

export const maxDuration = 60;

/**
 * 관리자가 게임 사이트 링크를 직접 넣어 게임을 추가합니다.
 * 저장하기 전에 실제로 게시판을 읽어 보고, 글이 나와야 저장합니다.
 */
export async function POST(req: Request) {
  if (!isAdmin(req)) return unauthorized();
  const body = (await req.json().catch(() => ({}))) as {
    name?: string;
    aliases?: string;
    emoji?: string;
    updateUrl?: string;
    eventUrl?: string;
    failureId?: string;
  };
  const name = (body.name ?? "").trim().slice(0, 40);
  const updateUrl = (body.updateUrl ?? "").trim();
  const eventUrl = (body.eventUrl ?? "").trim();
  if (!name) return Response.json({ error: "게임 이름을 입력해 주세요." }, { status: 400 });
  if (!isPublicWebUrl(updateUrl)) return Response.json({ error: "업데이트 공지 링크가 올바르지 않아요." }, { status: 400 });
  if (eventUrl && !isPublicWebUrl(eventUrl)) return Response.json({ error: "이벤트 링크가 올바르지 않아요." }, { status: 400 });

  const config = buildConfig(name, updateUrl, updateUrl, eventUrl || undefined);
  const id = `admin-${config.id.replace(/^auto-/, "")}`;
  const game: AdminGame = {
    ...config,
    id,
    aliases: (body.aliases ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 10),
    emoji: (body.emoji ?? "").trim().slice(0, 4) || "🎮",
    // 관리자가 넣은 링크는 최신 글이 계속 반영되도록 글 목록을 고정하지 않습니다
    sources: config.sources?.map((s) => (s.type === "auto" ? { ...s, maxPosts: 12 } : s)),
    createdAt: new Date().toISOString(),
  };

  let posts;
  try {
    posts = await getPosts(game);
  } catch (err) {
    console.error("[admin/games] 읽기 실패:", err);
    return Response.json({ error: "링크를 읽지 못했어요. 게시판 목록 페이지 주소인지 확인해 주세요." }, { status: 422 });
  }
  if (!posts.length) {
    return Response.json(
      { error: "링크에서 공지 글을 찾지 못했어요. 자바스크립트로만 그려지는 페이지일 수 있어요." },
      { status: 422 },
    );
  }

  const others = (await listAdminGames()).filter((g) => g.id !== id && g.name !== name);
  await saveAdminGames([...others, game]);
  if (body.failureId) {
    await updateFailures((list) => list.map((f) => (f.id === body.failureId ? { ...f, resolved: true } : f)));
  }
  return Response.json({
    ok: true,
    game: { id, name },
    preview: posts.slice(0, 5).map((p) => ({ title: p.title, date: p.date, kind: p.kind })),
    count: posts.length,
  });
}

/** 관리자가 추가한 게임 삭제 (games 폴더의 기본 게임은 삭제 불가) */
export async function DELETE(req: Request) {
  if (!isAdmin(req)) return unauthorized();
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (loadGames().some((g) => g.id === id)) {
    return Response.json({ error: "기본 게임은 코드(games 폴더)에서만 지울 수 있어요." }, { status: 400 });
  }
  await saveAdminGames((await listAdminGames()).filter((g) => g.id !== id));
  return Response.json({ ok: true });
}
