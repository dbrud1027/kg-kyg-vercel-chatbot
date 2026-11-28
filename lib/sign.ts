import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { GameConfig, SignedGame } from "./types";

/**
 * 자동 분석한 게임 설정은 서버에 저장하지 않고 브라우저가 들고 있다가 질문 때 함께 보냅니다.
 * 이때 누군가 설정 속 주소를 바꿔치기하지 못하도록 서버만 아는 비밀값으로 서명합니다.
 */
function secret(): string {
  const base = process.env.GAME_SIGNING_SECRET || process.env.OPENAI_API_KEY || "";
  if (!base) throw new Error("OPENAI_API_KEY 가 설정되지 않았어요.");
  return createHash("sha256").update(`update-fairy:${base}`).digest("hex");
}

const digest = (config: GameConfig) => createHmac("sha256", secret()).update(JSON.stringify(config)).digest("hex");

export function signGame(config: GameConfig): SignedGame {
  return { config, signature: digest(config) };
}

export function verifyGame(signed: SignedGame | undefined): GameConfig | null {
  if (!signed?.config || typeof signed.signature !== "string") return null;
  const expected = Buffer.from(digest(signed.config), "hex");
  const given = Buffer.from(signed.signature, "hex");
  return expected.length === given.length && timingSafeEqual(expected, given) ? signed.config : null;
}
