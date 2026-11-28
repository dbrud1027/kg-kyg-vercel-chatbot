/**
 * '다음 업데이트 언제예요?' 질문용: 공식 공지 날짜로 다음 정기 업데이트 예상일을 계산합니다.
 * - games/*.json 에 schedule(요일·주기)이 있으면: 가장 최근 업데이트 공지 날짜를 기준으로 다음 날짜를 셈
 * - 없으면(자동 분석한 게임 등): 최근 업데이트 공지 날짜·요일 목록만 주고 GPT가 규칙을 읽어 내게 함
 * 날짜는 모두 한국 시간 기준이며, 계산은 '1970-01-01부터 며칠째'인 정수로 합니다.
 */
import type { Chunk, GameConfig, Post } from "./types";

const DAY = 86_400_000;
const DAYS = "일월화수목금토";

/** 'YYYY-MM-DD' → 날짜 번호 */
const toNum = (date: string): number => Math.floor(Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)) / DAY);
/** 날짜 번호 → 'YYYY-MM-DD' */
const toDate = (n: number): string => new Date(n * DAY).toISOString().slice(0, 10);
/** 1970-01-01 은 목요일(4) */
const weekdayOf = (n: number): number => (((n + 4) % 7) + 7) % 7;
/** 그날부터 처음 돌아오는 해당 요일 (그날이 그 요일이면 그날) */
const nextWeekday = (n: number, weekday: number): number => n + ((weekday - weekdayOf(n) + 7) % 7);

/** 사람이 읽기 좋은 날짜: 2026년 12월 3일(목) */
function pretty(n: number): string {
  const [y, m, d] = toDate(n).split("-").map(Number);
  return `${y}년 ${m}월 ${d}일(${DAYS[weekdayOf(n)]})`;
}

/** 오늘 날짜 번호 (한국 시간) */
function todayNum(now = new Date()): number {
  const kst = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  return toNum(kst);
}

function fromToday(n: number, today: number): string {
  const diff = n - today;
  if (diff === 0) return "오늘";
  if (diff === 1) return "내일";
  return `오늘부터 ${diff}일 뒤`;
}

const isUpdatePost = (p: Post) => p.kind !== "event" && /^\d{4}-\d{2}-\d{2}$/.test(p.date);

/**
 * GPT에게 줄 '업데이트 일정' 자료 한 조각.
 * 계산한 예상일과 함께 최근 업데이트 공지 날짜도 넣어서, 공지에 적힌 실제 일정이 있으면 그걸 우선하게 합니다.
 */
export function scheduleChunk(game: GameConfig, posts: Post[], now = new Date()): Chunk {
  const today = todayNum(now);
  const updates = posts.filter(isUpdatePost).filter((p) => toNum(p.date) <= today);
  const recentDates = [...new Set(updates.map((p) => p.date))].slice(0, 8);
  const lines: string[] = [`오늘: ${pretty(today)}`];

  const s = game.schedule;
  if (s && s.weekday >= 0 && s.weekday <= 6 && s.everyWeeks >= 1) {
    const step = s.everyWeeks * 7;
    const cycle = s.everyWeeks === 1 ? `매주 ${DAYS[s.weekday]}요일` : s.everyWeeks === 2 ? `2주마다 ${DAYS[s.weekday]}요일` : `약 ${s.everyWeeks}주(한 달)마다 ${DAYS[s.weekday]}요일`;
    lines.push(`정기 업데이트 주기: ${cycle} (${s.label})`);

    // 가장 최근 정기 업데이트: 제목 규칙에 맞는 가장 최근 공지 → 그 주의 업데이트 요일로 맞춤
    let pattern: RegExp | null = null;
    try {
      pattern = s.titlePattern ? new RegExp(s.titlePattern) : null;
    } catch {
      pattern = null;
    }
    const base = updates.find((p) => !pattern || pattern.test(p.title));
    let next: number;
    if (s.everyWeeks === 1) {
      next = nextWeekday(today, s.weekday);
      const last = next === today ? today : next - 7;
      lines.push(`가장 최근 정기 업데이트: ${pretty(last)}`);
    } else if (base) {
      const last = nextWeekday(toNum(base.date), s.weekday);
      // 공지가 업데이트 하루 이틀 전에 올라오는 게임은 기준 날짜가 아직 안 왔을 수도 있어요
      const label = last > today ? "이미 공지된 이번 정기 업데이트" : "가장 최근 정기 업데이트";
      lines.push(`${label}: ${pretty(last)} (공지 '${base.title.slice(0, 40)}' 기준)`);
      next = last;
      while (next < today) next += step;
    } else {
      // 기준 공지를 못 찾으면 요일만 맞춰서 (주기 정보는 그대로 안내)
      next = nextWeekday(today, s.weekday);
    }
    lines.push(`다음 ${s.label} 예상일: ${pretty(next)} — ${fromToday(next, today)}`);
    lines.push(`그다음 예상일: ${pretty(next + step)}`);
    if (s.note) lines.push(`참고: ${s.note}`);
  } else {
    lines.push("정기 업데이트 주기: 따로 정해 둔 정보 없음 → 아래 최근 업데이트 공지 날짜·요일의 규칙을 보고 추정해.");
  }

  if (recentDates.length) {
    lines.push(`최근 업데이트 공지 게시일: ${recentDates.map((d) => `${d.slice(5)}(${DAYS[weekdayOf(toNum(d))]})`).join(", ")}`);
  }

  return {
    postTitle: "[업데이트 일정] 공식 공지 날짜로 계산한 정기 업데이트 예상 일정",
    date: toDate(today),
    text: lines.join("\n"),
    kind: "update",
    // 최신 공지 순위에 끼어들지 않도록 맨 뒤 순위
    postRank: 2000,
  };
}
