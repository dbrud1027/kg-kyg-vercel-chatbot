// 브라우저에서도 쓰는 코드라서 node 모듈(fs 등)을 가져오면 안 됩니다.

export const normalizeName = (s: string) => s.toLowerCase().replace(/[\s\-_:·.!?~]/g, "");

/** 사용자가 입력한 게임명을 등록된 게임과 맞춰 봅니다 (별칭·부분 일치 허용). */
export function matchGame<T extends { name: string; aliases: string[] }>(input: string, games: T[]): T | undefined {
  const q = normalizeName(input);
  if (!q) return undefined;
  const names = (g: T) => [g.name, ...g.aliases].map(normalizeName);
  return (
    games.find((g) => names(g).includes(q)) ??
    games.find((g) => names(g).some((n) => n.length >= 2 && q.includes(n))) ??
    games.find((g) => q.length >= 2 && normalizeName(g.name).includes(q))
  );
}
