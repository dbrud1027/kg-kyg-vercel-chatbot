import fs from "node:fs";
import path from "node:path";
import { listAdminGames } from "./store";
import type { GameConfig, GameSummary } from "./types";

const GAMES_DIR = path.join(process.cwd(), "games");

/** games 폴더의 *.json 을 모두 읽습니다. 파일을 넣고 배포하면 바로 반영됩니다. */
export function loadGames(): GameConfig[] {
  const files = fs.readdirSync(GAMES_DIR).filter((f) => f.endsWith(".json"));
  const games: GameConfig[] = [];
  for (const file of files) {
    try {
      const game = JSON.parse(fs.readFileSync(path.join(GAMES_DIR, file), "utf8")) as GameConfig;
      if (game.id && game.name && (game.sources?.length || game.source)) games.push(game);
    } catch (err) {
      console.error(`[games] ${file} 을(를) 읽지 못했어요:`, err);
    }
  }
  return games.sort((a, b) => a.name.localeCompare(b.name, "ko"));
}

export function getGame(id: string): GameConfig | undefined {
  return loadGames().find((g) => g.id === id);
}

/** games 폴더의 게임 + 관리자 페이지에서 링크로 추가한 게임 */
export async function findGame(id: string): Promise<GameConfig | undefined> {
  return getGame(id) ?? (await listAdminGames()).find((g) => g.id === id);
}

export function toSummary(game: GameConfig): GameSummary {
  return {
    id: game.id,
    name: game.name,
    aliases: game.aliases ?? [],
    emoji: game.emoji ?? "🎮",
    examples: game.examples ?? [],
  };
}

