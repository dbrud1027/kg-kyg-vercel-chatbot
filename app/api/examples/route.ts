import { getExamples, SAFE_EXAMPLE } from "@/lib/examples";
import { findGame } from "@/lib/games";
import { verifyGame } from "@/lib/sign";
import type { SignedGame } from "@/lib/types";

export const maxDuration = 30;

/** 예시 질문 버튼: 지금 공지로 답할 수 있는 질문만 돌려줍니다. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { gameId?: string; autoGame?: SignedGame };
  let game = body.gameId ? await findGame(body.gameId) : undefined;
  if (!game && body.autoGame) {
    try {
      game = verifyGame(body.autoGame) ?? undefined;
    } catch {}
  }
  if (!game) return Response.json({ questions: [SAFE_EXAMPLE] });
  return Response.json({ questions: await getExamples(game) }, { headers: { "Cache-Control": "no-store" } });
}
