import { connection } from "next/server";
import { adminConfigured, checkPassword, isAdmin, loginCookie, logoutCookie } from "@/lib/admin";
import { storageMode } from "@/lib/store";

/** 로그인 상태 확인 (빌드 때 미리 만들어 두지 않고 요청마다 확인) */
export async function GET(req: Request) {
  await connection();
  return Response.json(
    { configured: adminConfigured(), loggedIn: adminConfigured() && isAdmin(req), storage: storageMode() },
    { headers: { "Cache-Control": "no-store" } },
  );
}

/** 로그인 */
export async function POST(req: Request) {
  if (!adminConfigured()) {
    return Response.json({ error: "ADMIN_PASSWORD 환경 변수를 먼저 설정해 주세요." }, { status: 503 });
  }
  const { password } = (await req.json().catch(() => ({}))) as { password?: string };
  if (!password || !checkPassword(password)) {
    // 비밀번호 무작위 대입을 늦추기 위한 짧은 지연
    await new Promise((r) => setTimeout(r, 600));
    return Response.json({ error: "비밀번호가 맞지 않아요." }, { status: 401 });
  }
  return Response.json({ ok: true }, { headers: { "Set-Cookie": loginCookie() } });
}

/** 로그아웃 */
export async function DELETE() {
  return Response.json({ ok: true }, { headers: { "Set-Cookie": logoutCookie() } });
}
