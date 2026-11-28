import { QUESTION_CATEGORIES, REACTIONS, type ChatLog } from "./store";

export type Stats = {
  total: number;
  users: number;
  answeredRate: number;
  byCategory: { name: string; count: number }[];
  byGame: { name: string; count: number; notFound: number }[];
  byStatus: { name: string; count: number }[];
  byDay: { day: string; count: number }[];
  topUsers: { name: string; count: number; lastTs: string }[];
  /** 답변에 남긴 이모티콘 반응 수 */
  byReaction: { name: string; count: number }[];
};

const STATUS_LABEL: Record<string, string> = {
  answered: "답변함",
  not_found: "정보 없음",
  unrelated: "관련 없는 질문",
  limited: "이용 제한",
  blocked: "차단됨",
  error: "오류",
};

const kstDay = (ts: string) => new Date(new Date(ts).getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10);

function countBy<T>(items: T[], key: (t: T) => string) {
  const m = new Map<string, number>();
  for (const it of items) m.set(key(it), (m.get(key(it)) ?? 0) + 1);
  return m;
}

/** 채팅 기록으로 관리자 대시보드 지표를 만듭니다. */
export function buildStats(logs: ChatLog[]): Stats {
  const questions = logs.filter((l) => l.status !== "blocked");
  const cat = countBy(questions, (l) => l.category);
  const games = new Map<string, { count: number; notFound: number }>();
  for (const l of questions) {
    const g = games.get(l.gameName) ?? { count: 0, notFound: 0 };
    g.count++;
    if (l.status === "not_found") g.notFound++;
    games.set(l.gameName, g);
  }
  const users = new Map<string, { count: number; lastTs: string }>();
  for (const l of logs) {
    const u = users.get(l.userName) ?? { count: 0, lastTs: l.ts };
    u.count++;
    if (l.ts > u.lastTs) u.lastTs = l.ts;
    users.set(l.userName, u);
  }
  // 최근 14일
  const days: { day: string; count: number }[] = [];
  const perDay = countBy(questions, (l) => kstDay(l.ts));
  for (let i = 13; i >= 0; i--) {
    const day = kstDay(new Date(Date.now() - i * 86400000).toISOString());
    days.push({ day, count: perDay.get(day) ?? 0 });
  }
  const answered = questions.filter((l) => l.status === "answered").length;

  return {
    total: questions.length,
    users: users.size,
    answeredRate: questions.length ? answered / questions.length : 0,
    byCategory: [...QUESTION_CATEGORIES, "분류 실패"]
      .map((name) => ({ name, count: cat.get(name) ?? 0 }))
      .filter((c) => c.count > 0 || c.name !== "분류 실패")
      .sort((a, b) => b.count - a.count),
    byGame: [...games.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.count - a.count),
    byStatus: [...countBy(logs, (l) => STATUS_LABEL[l.status] ?? l.status).entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count),
    byDay: days,
    byReaction: REACTIONS.map((emoji) => ({ name: emoji, count: logs.filter((l) => l.reaction === emoji).length })),
    topUsers: [...users.entries()]
      .map(([name, v]) => ({ name, ...v }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10),
  };
}
