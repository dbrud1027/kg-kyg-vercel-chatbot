// 브라우저에서도 쓰는 코드라서 node 모듈을 가져오면 안 됩니다.
import { matchGame, normalizeName } from "./match";

type GameLike = { id: string; name: string; aliases: string[] };

/** 다른 세계로 옮기고 싶다는 말 (아는 게임과 함께 쓰였을 때) */
const TRAVEL_WORDS = /(바꿔|바꿀|바꾸|변경|전환|넘어가|이동|떠나|가자|갈래|갈게|가고\s*싶|가\s*볼|가\s*줘|옮겨|여행|switch)/i;

/** 모르는 게임일 때는 더 분명한 이동 표현만: "○○ (세계)로 가자/갈래/가고 싶어/이동하자/떠나자…" */
const UNKNOWN_TRAVEL =
  /^(.{2,30}?)\s*(?:세계|월드)?\s*(?:으로|로)\s*(?:가자|갈래|갈게|가고\s*싶|가\s*볼래|가\s*줘|이동\s*(?:해|하자|할래|해\s*줘)|떠나(?:자|고\s*싶|볼래)|넘어가(?:자|줘)|여행\s*(?:가자|갈래|하자))/;

/**
 * 대화 중 다른 게임 세계로 옮기려는 말인지 판단
 * 1) 게임 이름만 단독으로: "테일즈런너", "메이플!", "로아 세계로"
 * 2) 이동하고 싶다는 말 + 아는 게임: "테일즈런너 세계로 갈래", "피파로 가자"
 * 3) 분명한 이동 표현 + 모르는 게임: "마비노기 세계로 갈래" → 그 이름으로 자동 분석
 */
export function detectTravel<G extends GameLike>(
  text: string,
  games: G[],
  current: GameLike,
): { game: G; name?: undefined; here?: undefined } | { game?: undefined; name: string; here?: undefined } | { here: true; game?: undefined; name?: undefined } | null {
  const names = (g: GameLike) => [g.name, ...g.aliases].map(normalizeName);
  const bare = normalizeName(text).replace(/(세계|월드)?(으로|로)?(요|가자|갈래|갈게|가줘)?$/, "");
  // 지금 있는 세계 이름만 말하면 '이미 여기예요'
  if (names(current).includes(bare)) return { here: true };
  const exact = games.find((g) => names(g).includes(bare));
  if (exact) return { game: exact };

  if (!TRAVEL_WORDS.test(text)) return null;
  const known = matchGame(text, games);
  if (known) return known.id === current.id ? null : { game: known };

  const name = text.trim().match(UNKNOWN_TRAVEL)?.[1]?.trim();
  if (name && normalizeName(name) !== normalizeName(current.name)) return { name };
  return null;
}
