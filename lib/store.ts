/**
 * 관리자 기능용 저장소
 * - Vercel에 Upstash Redis를 연결하면(환경 변수 KV_REST_API_URL/TOKEN 또는 UPSTASH_REDIS_REST_URL/TOKEN) 그곳에 저장
 * - 연결 전(내 컴퓨터 개발 중)에는 서버 메모리에 임시 저장 (서버가 재시작되면 사라짐)
 */
import { Redis } from "@upstash/redis";
import type { GameConfig } from "./types";

// ---------- 타입 ----------

export type QuestionCategory =
  | "코디·아이템"
  | "이벤트"
  | "업데이트·패치"
  | "점검"
  | "밸런스"
  | "보상·쿠폰"
  | "버그·오류"
  | "기타 게임 질문"
  | "게임과 무관"
  | "분류 실패";

export const QUESTION_CATEGORIES: QuestionCategory[] = [
  "코디·아이템",
  "이벤트",
  "업데이트·패치",
  "점검",
  "밸런스",
  "보상·쿠폰",
  "버그·오류",
  "기타 게임 질문",
  "게임과 무관",
];

export type Settings = {
  rules: {
    /** 답을 못 찾았을 때 문구 */
    notFoundMessage: string;
    /** 게임을 고른 뒤 첫 인사말 ({game} 자리에 게임 이름) */
    greeting: string;
    /** 관리자가 추가하는 답변 규칙 (자유 문장) */
    extraRules: string;
    /** 버그·오류 수정 내용 제외 */
    excludeBugFixes: boolean;
    /** 답변 하나에 넣을 이미지 최대 개수 */
    maxImages: number;
  };
  limits: {
    /** 사용자 한 명이 하루에 할 수 있는 질문 수 (0 = 제한 없음) */
    dailyPerUser: number;
    /** 사용자 한 명이 1분에 할 수 있는 질문 수 (0 = 제한 없음) */
    perMinutePerUser: number;
    /** 질문 최대 글자 수 */
    maxQuestionLength: number;
    /** 이용을 막을 이름 */
    blockedNames: string[];
    /** 등록되지 않은 게임 자동 분석 허용 */
    allowAutoDiscovery: boolean;
    /** 제한에 걸렸을 때 문구 */
    limitMessage: string;
  };
};

export const DEFAULT_SETTINGS: Settings = {
  rules: {
    notFoundMessage: "정보를 찾지 못했어요. 조금 더 열심히 공부할게요. 📚✏️",
    greeting: "{game} 세계에 도착했어요! ✈️\n\n이곳의 최신 업데이트와 이벤트 소식을 안내해 드릴게요. 궁금한 걸 물어봐 주세요!",
    extraRules: "",
    excludeBugFixes: true,
    maxImages: 8,
  },
  limits: {
    dailyPerUser: 50,
    perMinutePerUser: 6,
    maxQuestionLength: 300,
    blockedNames: [],
    allowAutoDiscovery: true,
    limitMessage: "오늘은 질문을 너무 많이 했어요! 잠시 쉬었다가 다시 물어봐 주세요. 🐾",
  },
};

/** 관리자가 직접 입력하는 기초 지식 (gameId 가 "*" 이면 모든 게임에 적용) */
export type KnowledgeEntry = {
  id: string;
  gameId: string;
  title: string;
  content: string;
  updatedAt: string;
};

export type ChatStatus = "answered" | "not_found" | "unrelated" | "limited" | "blocked" | "error";

export type ChatLog = {
  id: string;
  ts: string;
  userName: string;
  sessionId: string;
  gameId: string;
  gameName: string;
  /** 자동 분석으로 만든 게임에서 한 질문인지 */
  autoGame: boolean;
  question: string;
  answer: string;
  category: QuestionCategory;
  status: ChatStatus;
  ms: number;
  /** 사용자가 이 답변에 남긴 반응 (관리자 화면에서 합쳐서 보여 줌) */
  reaction?: string;
};

export type DiscoveryFailure = {
  id: string;
  ts: string;
  userName: string;
  gameName: string;
  reason: string;
  /** 사용자가 링크를 줬다가 실패한 경우 그 링크 */
  url?: string;
  resolved?: boolean;
};

export type AdminGame = GameConfig & { createdAt: string };

// ---------- 저장소 ----------

const MAX_LOGS = 5000;
const MAX_FAILURES = 500;

type Backend = {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown): Promise<void>;
  pushCapped(key: string, value: unknown, max: number): Promise<void>;
  range<T>(key: string, count: number): Promise<T[]>;
  incr(key: string, ttlSec: number): Promise<number>;
};

function redisBackend(): Backend | null {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  const r = new Redis({ url, token });
  return {
    get: (key) => r.get(key),
    set: async (key, value) => {
      await r.set(key, value);
    },
    pushCapped: async (key, value, max) => {
      await r.lpush(key, value);
      await r.ltrim(key, 0, max - 1);
    },
    range: (key, count) => r.lrange(key, 0, count - 1),
    incr: async (key, ttl) => {
      const n = await r.incr(key);
      if (n === 1) await r.expire(key, ttl);
      return n;
    },
  };
}

function memoryBackend(): Backend {
  const g = globalThis as unknown as { __gameiStore?: Map<string, unknown> };
  const m = (g.__gameiStore ??= new Map<string, unknown>());
  const expires = new Map<string, number>();
  return {
    get: async <T,>(key: string) => (m.get(key) as T) ?? null,
    set: async (key, value) => {
      m.set(key, structuredClone(value));
    },
    pushCapped: async (key, value, max) => {
      const list = (m.get(key) as unknown[]) ?? [];
      m.set(key, [structuredClone(value), ...list].slice(0, max));
    },
    range: async <T,>(key: string, count: number) => (((m.get(key) as T[]) ?? []).slice(0, count)),
    incr: async (key, ttl) => {
      if ((expires.get(key) ?? 0) < Date.now()) {
        m.set(key, 0);
        expires.set(key, Date.now() + ttl * 1000);
      }
      const n = ((m.get(key) as number) ?? 0) + 1;
      m.set(key, n);
      return n;
    },
  };
}

let backend: Backend | null = null;
const db = () => (backend ??= redisBackend() ?? memoryBackend());

export const storageMode = () => (redisBackend() ? "redis" : "memory");

export const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

// ---------- 설정 (자주 읽으니 10초 캐시) ----------

let settingsCache: { value: Settings; at: number } | null = null;

export async function getSettings(): Promise<Settings> {
  if (settingsCache && Date.now() - settingsCache.at < 10_000) return settingsCache.value;
  const saved = await db().get<Partial<Settings>>("gamei:settings");
  const value: Settings = {
    rules: { ...DEFAULT_SETTINGS.rules, ...(saved?.rules ?? {}) },
    limits: { ...DEFAULT_SETTINGS.limits, ...(saved?.limits ?? {}) },
  };
  settingsCache = { value, at: Date.now() };
  return value;
}

export async function saveSettings(value: Settings): Promise<void> {
  await db().set("gamei:settings", value);
  settingsCache = { value, at: Date.now() };
}

// ---------- 기초 지식 / 관리자 게임 ----------

export const listKnowledge = async () => (await db().get<KnowledgeEntry[]>("gamei:knowledge")) ?? [];
export const saveKnowledge = (list: KnowledgeEntry[]) => db().set("gamei:knowledge", list);

export const listAdminGames = async () => (await db().get<AdminGame[]>("gamei:games")) ?? [];
export const saveAdminGames = (list: AdminGame[]) => db().set("gamei:games", list);

// ---------- 채팅 기록 / 탐색 실패 ----------

export const addChatLog = (log: ChatLog) => db().pushCapped("gamei:logs", log, MAX_LOGS);
export const listChatLogs = (count = MAX_LOGS) => db().range<ChatLog>("gamei:logs", count);

export const listFailures = async () => (await db().get<DiscoveryFailure[]>("gamei:failures")) ?? [];
export async function addFailure(f: DiscoveryFailure) {
  const list = await listFailures();
  await db().set("gamei:failures", [f, ...list].slice(0, MAX_FAILURES));
}
export async function updateFailures(fn: (list: DiscoveryFailure[]) => DiscoveryFailure[]) {
  await db().set("gamei:failures", fn(await listFailures()));
}

// ---------- 답변 반응 (이모티콘) ----------

/** 사용자가 개미의 답변에 남길 수 있는 반응 */
export const REACTIONS = ["❤️", "👍", "✨", "😂", "😮"] as const;
const MAX_REACTIONS = 5000;

/** 채팅 기록 id → 반응 이모티콘 */
export const listReactions = async () => (await db().get<Record<string, string>>("gamei:reactions")) ?? {};

export async function setReaction(logId: string, emoji: string | null) {
  const map = await listReactions();
  delete map[logId];
  if (emoji) map[logId] = emoji; // 맨 뒤에 다시 넣어 '최근 반응'이 남도록
  const entries = Object.entries(map).slice(-MAX_REACTIONS);
  await db().set("gamei:reactions", Object.fromEntries(entries));
}

// ---------- 예시 질문 캐시 ----------

type CachedExamples = { questions: string[]; at: number };

/** 게임별 예시 질문 (최근 공지로 만든 것) — 6시간 동안 다시 만들지 않음 */
export async function getCachedExamples(gameId: string, maxAgeMs: number): Promise<string[] | null> {
  const hit = await db().get<CachedExamples>(`gamei:examples:${gameId}`);
  return hit && Date.now() - hit.at < maxAgeMs ? hit.questions : null;
}
export const saveCachedExamples = (gameId: string, questions: string[]) =>
  db().set(`gamei:examples:${gameId}`, { questions, at: Date.now() } satisfies CachedExamples);

// ---------- 이용 제한 ----------

const todayKey = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);

/** 질문 1회를 세고, 제한을 넘었으면 이유를 돌려줍니다. */
export async function checkRateLimit(userName: string, limits: Settings["limits"]): Promise<"daily" | "minute" | null> {
  const user = userName.toLowerCase();
  if (limits.perMinutePerUser > 0) {
    const n = await db().incr(`gamei:rl:min:${Math.floor(Date.now() / 60000)}:${user}`, 120);
    if (n > limits.perMinutePerUser) return "minute";
  }
  if (limits.dailyPerUser > 0) {
    const n = await db().incr(`gamei:rl:day:${todayKey()}:${user}`, 2 * 86400);
    if (n > limits.dailyPerUser) return "daily";
  }
  return null;
}
