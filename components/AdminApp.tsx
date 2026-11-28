"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { ChatLog, DiscoveryFailure, KnowledgeEntry, Settings } from "@/lib/store";
import type { Stats } from "@/lib/stats";

// ---------- 타입 ----------

type AdminGameRow = {
  id: string;
  name: string;
  emoji: string;
  aliases: string[];
  origin: "file" | "admin";
  hosts: string[];
  boards: { label: string; kind: string; url: string }[];
};

type Overview = {
  storage: "redis" | "memory";
  settings: Settings;
  knowledge: KnowledgeEntry[];
  games: AdminGameRow[];
  failures: DiscoveryFailure[];
  logs: ChatLog[];
  stats: Stats;
};

type Tab = "dashboard" | "logs" | "games" | "knowledge" | "rules" | "limits";

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: "dashboard", label: "대시보드", icon: "📊" },
  { id: "logs", label: "채팅 기록", icon: "💬" },
  { id: "games", label: "게임 관리", icon: "🎮" },
  { id: "knowledge", label: "기초 지식", icon: "📚" },
  { id: "rules", label: "챗봇 규칙", icon: "📝" },
  { id: "limits", label: "이용 제한", icon: "🚦" },
];

const STATUS_LABEL: Record<string, { text: string; cls: string }> = {
  answered: { text: "답변함", cls: "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300" },
  not_found: { text: "정보 없음", cls: "bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300" },
  unrelated: { text: "관련 없음", cls: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300" },
  limited: { text: "이용 제한", cls: "bg-orange-50 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300" },
  blocked: { text: "차단됨", cls: "bg-rose-50 text-rose-700 dark:bg-rose-900/30 dark:text-rose-300" },
  error: { text: "오류", cls: "bg-rose-50 text-rose-700 dark:bg-rose-900/30 dark:text-rose-300" },
};

const FAIL_REASON: Record<string, string> = {
  not_found: "공식 홈페이지를 못 찾음",
  not_official: "공식 사이트로 보기 어려움",
  read_failed: "게시판을 읽지 못함",
  no_posts: "게시글이 없음",
  bad_url: "잘못된 링크",
  disabled: "자동 분석 꺼짐",
  error: "오류",
};

const fmtTime = (ts: string) =>
  new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(ts));

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `요청 실패 (${res.status})`);
  return data as T;
}

// ---------- 공통 UI ----------

const card = "rounded-3xl border border-violet-100 bg-white/90 p-5 shadow-sm dark:border-white/10 dark:bg-[#1c1829]/90";
const inputCls =
  "w-full rounded-xl border border-violet-200 bg-white px-3 py-2 text-sm outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-200 dark:border-white/10 dark:bg-white/5 dark:focus:ring-violet-900";
const btn = "rounded-xl bg-violet-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-violet-700 disabled:opacity-40";
const btnGhost =
  "rounded-xl border border-violet-200 bg-white px-3 py-1.5 text-sm text-violet-700 transition hover:bg-violet-50 disabled:opacity-40 dark:border-white/10 dark:bg-white/5 dark:text-violet-200";

function Section({ title, desc, children, action }: { title: string; desc?: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className={card}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-bold">{title}</h2>
          {desc && <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{desc}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-sm font-semibold">{label}</span>
      {hint && <span className="ml-2 text-xs text-slate-500 dark:text-slate-400">{hint}</span>}
      <div className="mt-1.5">{children}</div>
    </label>
  );
}

function Toast({ msg }: { msg: { text: string; error?: boolean } | null }) {
  if (!msg) return null;
  return (
    <div
      role="status"
      className={`fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-2xl px-4 py-2.5 text-sm font-medium text-white shadow-lg ${
        msg.error ? "bg-rose-600" : "bg-slate-900 dark:bg-violet-600"
      }`}
    >
      {msg.text}
    </div>
  );
}

// ---------- 차트 (단일 계열 막대: 브랜드 보라 한 가지 색, 값은 글자로 함께 표시) ----------

// ---------- 그래프 색 ----------
// 항목마다 고정된 색 (순위가 바뀌어도 같은 항목은 같은 색). 색약·대비 검사를 통과한 8가지 색 [밝은 화면, 어두운 화면]
type Pair = [string, string];
const SERIES: Pair[] = [
  ["#2a78d6", "#3987e5"], // 파랑
  ["#eb6834", "#d95926"], // 주황
  ["#1baf7a", "#199e70"], // 청록
  ["#eda100", "#c98500"], // 노랑
  ["#e87ba4", "#d55181"], // 분홍
  ["#008300", "#0ca30c"], // 초록
  ["#6250d6", "#9085e9"], // 보라
  ["#e34948", "#e66767"], // 빨강
];
/** 진짜 분류가 아닌 항목('게임과 무관', '분류 실패', 9번째 이후 게임)은 회색 */
const NEUTRAL: Pair = ["#8c8b84", "#77766f"];

const CATEGORY_COLOR: Record<string, Pair> = {
  "코디·아이템": SERIES[0],
  이벤트: SERIES[1],
  "업데이트·패치": SERIES[2],
  점검: SERIES[3],
  밸런스: SERIES[4],
  "보상·쿠폰": SERIES[5],
  "기타 게임 질문": SERIES[6],
  "버그·오류": SERIES[7],
};

/** 처리 결과는 의미가 있는 상태 색 + 아이콘 (색만으로 구분하지 않도록) */
const STATUS_STYLE: Record<string, { color: Pair; icon: string }> = {
  답변함: { color: ["#0ca30c", "#0ca30c"], icon: "✅" },
  "정보 없음": { color: ["#fab219", "#fab219"], icon: "⚠️" },
  "관련 없는 질문": { color: NEUTRAL, icon: "➖" },
  "이용 제한": { color: ["#ec835a", "#ec835a"], icon: "⏳" },
  차단됨: { color: ["#d03b3b", "#d03b3b"], icon: "⛔" },
  오류: { color: ["#d03b3b", "#d03b3b"], icon: "❌" },
};

type BarRow = { name: string; count: number; sub?: string; color?: Pair; icon?: string };

function BarList({ rows, unit = "건", empty = "아직 데이터가 없어요" }: { rows: BarRow[]; unit?: string; empty?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  if (!rows.some((r) => r.count > 0)) return <p className="py-6 text-center text-sm text-slate-500">{empty}</p>;
  return (
    <table className="w-full text-sm">
      <tbody>
        {rows.map((r) => {
          const [light, dark] = r.color ?? ["#7c3aed", "#8b5cf6"];
          const colorVars = { "--c": light, "--cd": dark } as React.CSSProperties;
          return (
          <tr key={r.name} className="group" style={colorVars} title={`${r.name}: ${r.count.toLocaleString()}${unit}${r.sub ? ` · ${r.sub}` : ""}`}>
            <td className="w-36 truncate py-1.5 pr-3 align-middle text-slate-700 dark:text-slate-300">
              {/* 막대와 같은 색 점 + 이름: 색과 글자로 함께 구분 */}
              <span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full bg-[var(--c)] align-middle dark:bg-[var(--cd)]" aria-hidden />
              {r.icon && <span className="mr-1" aria-hidden>{r.icon}</span>}
              {r.name}
            </td>
            <td className="py-1.5 align-middle">
              <div className="h-3.5 w-full">
                <div
                  className="h-full rounded-r-[4px] bg-[var(--c)] transition-opacity group-hover:opacity-80 dark:bg-[var(--cd)]"
                  style={{ width: `${(r.count / max) * 100}%`, minWidth: r.count ? 3 : 0 }}
                />
              </div>
            </td>
            <td className="w-20 py-1.5 pl-3 text-right align-middle tabular-nums text-slate-600 dark:text-slate-300">
              {r.count.toLocaleString()}
              {r.sub && <span className="block text-[11px] text-slate-400">{r.sub}</span>}
            </td>
          </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function DailyChart({ days }: { days: { day: string; count: number }[] }) {
  const max = Math.max(1, ...days.map((d) => d.count));
  const [hover, setHover] = useState<number | null>(null);
  const shown = hover ?? days.length - 1;
  return (
    <div>
      <p className="mb-2 text-sm text-slate-600 dark:text-slate-300">
        <span className="font-semibold">{days[shown]?.day.slice(5).replace("-", "/")}</span> 질문{" "}
        <span className="font-bold tabular-nums">{days[shown]?.count ?? 0}</span>건
      </p>
      <div className="flex h-36 items-end gap-[2px] border-b border-slate-200 dark:border-white/10" onMouseLeave={() => setHover(null)}>
        {days.map((d, i) => (
          <button
            key={d.day}
            type="button"
            onMouseEnter={() => setHover(i)}
            onFocus={() => setHover(i)}
            className="flex h-full flex-1 items-end"
            aria-label={`${d.day} 질문 ${d.count}건`}
          >
            <span
              className={`block w-full rounded-t-[4px] bg-[#7c3aed] dark:bg-[#8b5cf6] ${hover === i ? "opacity-100" : "opacity-75"}`}
              style={{ height: `${(d.count / max) * 100}%`, minHeight: d.count ? 3 : 0 }}
            />
          </button>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-slate-400">
        <span>{days[0]?.day.slice(5).replace("-", "/")}</span>
        <span>오늘</span>
      </div>
    </div>
  );
}

function StatTile({ label, value, note, tone }: { label: string; value: string; note?: string; tone?: "alert" }) {
  return (
    <div
      className={`rounded-3xl border p-4 shadow-sm ${
        tone === "alert"
          ? "border-rose-200 bg-rose-50 dark:border-rose-500/40 dark:bg-rose-950/40"
          : "border-violet-100 bg-white/90 dark:border-white/10 dark:bg-[#1c1829]/90"
      }`}
    >
      <p className={`text-xs font-semibold ${tone === "alert" ? "text-rose-700 dark:text-rose-300" : "text-slate-500 dark:text-slate-400"}`}>{label}</p>
      <p className="mt-1 text-2xl font-black tabular-nums">{value}</p>
      {note && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{note}</p>}
    </div>
  );
}

// ---------- 메인 ----------

export default function AdminApp() {
  const [phase, setPhase] = useState<"loading" | "login" | "ready" | "unconfigured">("loading");
  const [data, setData] = useState<Overview | null>(null);
  const [tab, setTab] = useState<Tab>("dashboard");
  const [toast, setToast] = useState<{ text: string; error?: boolean } | null>(null);

  const notify = useCallback((text: string, error = false) => {
    setToast({ text, error });
    setTimeout(() => setToast(null), 2600);
  }, []);

  const load = useCallback(async () => {
    try {
      const d = await api<Overview>("/api/admin/overview");
      setData(d);
      setPhase("ready");
    } catch {
      setPhase("login");
    }
  }, []);

  useEffect(() => {
    api<{ configured: boolean; loggedIn: boolean }>("/api/admin/login")
      .then((s) => {
        if (!s.configured) setPhase("unconfigured");
        else if (s.loggedIn) void load();
        else setPhase("login");
      })
      .catch(() => setPhase("login"));
  }, [load]);

  if (phase === "loading") return <Center>불러오는 중…</Center>;
  if (phase === "unconfigured")
    return (
      <Center>
        <div className={`${card} max-w-md text-left`}>
          <h1 className="text-lg font-bold">관리자 비밀번호가 아직 없어요</h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
            환경 변수 <code className="rounded bg-violet-50 px-1 dark:bg-white/10">ADMIN_PASSWORD</code>를 설정한 뒤 다시 배포(또는 개발 서버 재시작)해 주세요.
          </p>
        </div>
      </Center>
    );
  if (phase === "login" || !data) return <Login onDone={load} />;

  const openFailures = data.failures.filter((f) => !f.resolved);

  return (
    <div className="min-h-dvh bg-[#f6f4fb] text-slate-900 dark:bg-[#121019] dark:text-slate-100">
      <header className="sticky top-0 z-20 border-b border-violet-100 bg-white/85 backdrop-blur dark:border-white/10 dark:bg-[#121019]/85">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- 작은 정적 이미지 */}
          <img src="/mascot-192.png" alt="" width={40} height={40} className="h-10 w-10 object-contain" />
          <div className="mr-auto">
            <h1 className="text-lg font-black">개미 관리자</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              저장소: {data.storage === "redis" ? "Upstash Redis" : "임시 메모리 (서버 재시작 시 사라짐)"}
            </p>
          </div>
          <a href="/" target="_blank" className={btnGhost}>
            사용자 화면 ↗
          </a>
          <button className={btnGhost} onClick={() => load().then(() => notify("새로고침했어요"))}>
            ↻ 새로고침
          </button>
          <button
            className={btnGhost}
            onClick={async () => {
              await api("/api/admin/login", { method: "DELETE" });
              setPhase("login");
            }}
          >
            로그아웃
          </button>
        </div>
        <nav className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 pb-2" aria-label="관리 메뉴">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`relative shrink-0 rounded-xl px-3 py-1.5 text-sm font-medium transition ${
                tab === t.id ? "bg-violet-600 text-white" : "text-slate-600 hover:bg-violet-50 dark:text-slate-300 dark:hover:bg-white/5"
              }`}
            >
              {t.icon} {t.label}
              {t.id === "games" && openFailures.length > 0 && (
                <span className="ml-1.5 rounded-full bg-rose-500 px-1.5 py-0.5 text-[11px] font-bold text-white">{openFailures.length}</span>
              )}
            </button>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-6xl space-y-5 px-4 py-6">
        {data.storage === "memory" && (
          <div className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-100">
            ⚠️ 아직 저장소(Upstash Redis)가 연결되지 않아 기록·설정이 서버 메모리에만 있어요. Vercel 배포 환경에서는 금방 사라질 수 있어요.
          </div>
        )}

        {openFailures.length > 0 && tab !== "games" && (
          <button
            onClick={() => setTab("games")}
            className="flex w-full items-center gap-3 rounded-2xl border-2 border-rose-300 bg-rose-50 px-4 py-3 text-left text-rose-900 shadow-sm transition hover:bg-rose-100 dark:border-rose-500/50 dark:bg-rose-950/40 dark:text-rose-100"
          >
            <span className="text-2xl">🚨</span>
            <span className="flex-1">
              <b>사용자가 찾았지만 탐색하지 못한 게임이 {openFailures.length}개 있어요.</b>
              <span className="block text-sm opacity-80">
                {[...new Set(openFailures.map((f) => f.gameName))].slice(0, 5).join(", ")} — 눌러서 공식 사이트 링크를 직접 넣어 주세요.
              </span>
            </span>
            <span className="text-sm font-semibold">게임 관리 →</span>
          </button>
        )}

        {tab === "dashboard" && <Dashboard data={data} openFailures={openFailures.length} />}
        {tab === "logs" && <Logs logs={data.logs} games={data.games} />}
        {tab === "games" && <Games data={data} reload={load} notify={notify} />}
        {tab === "knowledge" && <Knowledge data={data} reload={load} notify={notify} />}
        {tab === "rules" && <Rules data={data} reload={load} notify={notify} />}
        {tab === "limits" && <Limits data={data} reload={load} notify={notify} />}
      </main>
      <Toast msg={toast} />
    </div>
  );
}

function Center({ children }: { children: React.ReactNode }) {
  return <main className="flex min-h-dvh items-center justify-center bg-[#f6f4fb] p-4 dark:bg-[#121019]">{children}</main>;
}

function Login({ onDone }: { onDone: () => Promise<void> }) {
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Center>
      <form
        className={`${card} w-full max-w-sm text-center`}
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setErr("");
          try {
            await api("/api/admin/login", { method: "POST", body: JSON.stringify({ password: pw }) });
            await onDone();
          } catch (error) {
            setErr((error as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- 작은 정적 이미지 */}
        <img src="/mascot-192.png" alt="" width={88} height={88} className="mx-auto h-22 w-22 object-contain" />
        <h1 className="mt-2 text-xl font-black">개미 관리자</h1>
        <p className="mt-1 text-sm text-slate-500">관리자 비밀번호를 입력해 주세요.</p>
        <input type="password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} className={`${inputCls} mt-5`} placeholder="비밀번호" />
        {err && <p className="mt-2 text-sm text-rose-600">{err}</p>}
        <button className={`${btn} mt-4 w-full`} disabled={busy || !pw}>
          {busy ? "확인 중…" : "로그인"}
        </button>
      </form>
    </Center>
  );
}

// ---------- 대시보드 ----------

function Dashboard({ data, openFailures }: { data: Overview; openFailures: number }) {
  const s = data.stats;
  // 게임 색: 지원 게임 목록 순서로 고정 (8개까지), 그 밖의 게임(자동 분석 등)은 회색
  const gameColor = (name: string): Pair => {
    const i = data.games.findIndex((g) => g.name === name);
    return i >= 0 && i < SERIES.length ? SERIES[i] : NEUTRAL;
  };
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="전체 질문" value={s.total.toLocaleString()} note="최근 기록 기준" />
        <StatTile label="사용자" value={s.users.toLocaleString()} note="이름 기준" />
        <StatTile label="답변 성공률" value={`${Math.round(s.answeredRate * 100)}%`} note="정보를 찾아 답한 비율" />
        <StatTile label="탐색 실패한 게임" value={openFailures.toLocaleString()} note="처리 안 된 항목" tone={openFailures ? "alert" : undefined} />
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Section title="질문 분류" desc="GPT가 질문마다 자동으로 분류한 결과예요.">
          <BarList rows={s.byCategory.map((c) => ({ ...c, color: CATEGORY_COLOR[c.name] ?? NEUTRAL }))} />
        </Section>
        <Section title="최근 14일 질문 수" desc="막대에 마우스를 올리면 그날 질문 수가 보여요.">
          <DailyChart days={s.byDay} />
        </Section>
        <Section title="게임별 질문" desc="아래 작은 숫자는 '정보 없음'으로 끝난 질문 수예요.">
          <BarList
            rows={s.byGame.map((g) => ({
              name: g.name,
              count: g.count,
              sub: g.notFound ? `정보 없음 ${g.notFound}` : undefined,
              color: gameColor(g.name),
            }))}
          />
        </Section>
        <Section title="처리 결과">
          <BarList rows={s.byStatus.map((st) => ({ ...st, color: STATUS_STYLE[st.name]?.color ?? NEUTRAL, icon: STATUS_STYLE[st.name]?.icon }))} />
        </Section>
        <Section title="답변에 남긴 반응" desc="여행자들이 개미의 답변에 남긴 이모티콘이에요.">
          <BarList
            rows={(s.byReaction ?? []).map((r, i) => ({ ...r, color: SERIES[i] ?? NEUTRAL }))}
            unit="개"
            empty="아직 남긴 반응이 없어요"
          />
        </Section>
      </div>
      <Section title="많이 질문한 사용자">
        {s.topUsers.length ? (
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-slate-500">
              <tr>
                <th className="py-1.5 font-medium">이름</th>
                <th className="py-1.5 text-right font-medium">질문 수</th>
                <th className="py-1.5 text-right font-medium">마지막 이용</th>
              </tr>
            </thead>
            <tbody>
              {s.topUsers.map((u) => (
                <tr key={u.name} className="border-t border-slate-100 dark:border-white/5">
                  <td className="py-1.5">{u.name}</td>
                  <td className="py-1.5 text-right tabular-nums">{u.count}</td>
                  <td className="py-1.5 text-right tabular-nums text-slate-500">{fmtTime(u.lastTs)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="py-4 text-center text-sm text-slate-500">아직 데이터가 없어요</p>
        )}
      </Section>
    </div>
  );
}

// ---------- 채팅 기록 ----------

function Logs({ logs, games }: { logs: ChatLog[]; games: AdminGameRow[] }) {
  const [q, setQ] = useState("");
  const [game, setGame] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  const gameNames = useMemo(() => [...new Set([...games.map((g) => g.name), ...logs.map((l) => l.gameName)])], [games, logs]);
  const categories = useMemo(() => [...new Set(logs.map((l) => l.category))], [logs]);
  const filtered = logs.filter(
    (l) =>
      (!game || l.gameName === game) &&
      (!category || l.category === category) &&
      (!status || l.status === status) &&
      (!q || `${l.userName} ${l.question} ${l.answer}`.toLowerCase().includes(q.toLowerCase())),
  );

  function downloadCsv() {
    const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
    const rows = [
      ["시간", "이름", "게임", "자동분석", "분류", "결과", "질문", "답변", "응답시간(ms)"],
      ...filtered.map((l) => [fmtTime(l.ts), l.userName, l.gameName, l.autoGame ? "Y" : "", l.category, STATUS_LABEL[l.status]?.text ?? l.status, l.question, l.answer, String(l.ms)]),
    ];
    const csv = "﻿" + rows.map((r) => r.map(esc).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `개미_채팅기록_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <Section
      title="채팅 기록"
      desc={`누가, 언제, 어떤 게임에서 무엇을 물었는지 보여요. (최근 ${logs.length.toLocaleString()}건)`}
      action={
        <button className={btnGhost} onClick={downloadCsv} disabled={!filtered.length}>
          ⬇ CSV 내려받기
        </button>
      }
    >
      <div className="mb-3 grid gap-2 sm:grid-cols-4">
        <input className={inputCls} placeholder="이름·질문·답변 검색" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className={inputCls} value={game} onChange={(e) => setGame(e.target.value)}>
          <option value="">모든 게임</option>
          {gameNames.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
        <select className={inputCls} value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">모든 분류</option>
          {categories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <select className={inputCls} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">모든 결과</option>
          {Object.entries(STATUS_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v.text}
            </option>
          ))}
        </select>
      </div>
      {filtered.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-500">조건에 맞는 기록이 없어요</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="text-left text-xs text-slate-500">
              <tr>
                <th className="py-2 pr-2 font-medium">시간</th>
                <th className="py-2 pr-2 font-medium">이름</th>
                <th className="py-2 pr-2 font-medium">게임</th>
                <th className="py-2 pr-2 font-medium">분류</th>
                <th className="py-2 pr-2 font-medium">질문</th>
                <th className="py-2 font-medium">결과</th>
              </tr>
            </thead>
            <tbody>
              {filtered.slice(0, 300).map((l) => (
                <LogRow key={l.id} log={l} open={open === l.id} onToggle={() => setOpen(open === l.id ? null : l.id)} />
              ))}
            </tbody>
          </table>
          {filtered.length > 300 && <p className="mt-2 text-center text-xs text-slate-500">화면에는 300건까지 보여요. 전체는 CSV로 내려받으세요.</p>}
        </div>
      )}
    </Section>
  );
}

function LogRow({ log, open, onToggle }: { log: ChatLog; open: boolean; onToggle: () => void }) {
  const st = STATUS_LABEL[log.status] ?? { text: log.status, cls: "" };
  return (
    <>
      <tr className="cursor-pointer border-t border-slate-100 align-top hover:bg-violet-50/60 dark:border-white/5 dark:hover:bg-white/5" onClick={onToggle}>
        <td className="whitespace-nowrap py-2 pr-2 tabular-nums text-slate-500">{fmtTime(log.ts)}</td>
        <td className="whitespace-nowrap py-2 pr-2 font-medium">{log.userName}</td>
        <td className="whitespace-nowrap py-2 pr-2">
          {log.gameName}
          {log.autoGame && <span className="ml-1 rounded bg-sky-50 px-1 text-[11px] text-sky-700 dark:bg-sky-900/30 dark:text-sky-300">자동</span>}
        </td>
        <td className="whitespace-nowrap py-2 pr-2">{log.category}</td>
        <td className="py-2 pr-2">
          <span className="line-clamp-2">{log.question}</span>
        </td>
        <td className="whitespace-nowrap py-2">
          <span className={`rounded-lg px-2 py-0.5 text-xs font-medium ${st.cls}`}>{st.text}</span>
          {log.reaction && (
            <span className="ml-1.5 text-base" title="사용자가 남긴 반응">
              {log.reaction}
            </span>
          )}
        </td>
      </tr>
      {open && (
        <tr className="bg-violet-50/50 dark:bg-white/5">
          <td colSpan={6} className="px-3 py-3">
            <p className="text-xs font-semibold text-slate-500">질문</p>
            <p className="mb-2 whitespace-pre-wrap">{log.question}</p>
            <p className="text-xs font-semibold text-slate-500">답변 ({(log.ms / 1000).toFixed(1)}초)</p>
            <p className="max-h-72 overflow-y-auto whitespace-pre-wrap text-slate-700 dark:text-slate-300">
              {log.answer.replace(/!\[[^\]]*\]\([^)]*\)/g, "[이미지]")}
            </p>
          </td>
        </tr>
      )}
    </>
  );
}

// ---------- 게임 관리 ----------

type Saver = { data: Overview; reload: () => Promise<void>; notify: (t: string, e?: boolean) => void };

function GameLinkForm({
  initialName = "",
  failureId,
  notify,
  reload,
  compact,
}: {
  initialName?: string;
  failureId?: string;
  notify: Saver["notify"];
  reload: Saver["reload"];
  compact?: boolean;
}) {
  const [name, setName] = useState(initialName);
  const [aliases, setAliases] = useState("");
  const [emoji, setEmoji] = useState("🎮");
  const [updateUrl, setUpdateUrl] = useState("");
  const [eventUrl, setEventUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string>("");

  return (
    <form
      className="space-y-2"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setResult("");
        try {
          const r = await api<{ count: number; preview: { title: string; date: string }[] }>("/api/admin/games", {
            method: "POST",
            body: JSON.stringify({ name, aliases, emoji, updateUrl, eventUrl, failureId }),
          });
          notify(`'${name}' 등록 완료! 글 ${r.count}개를 읽었어요.`);
          setResult(r.preview.map((p) => `${p.date || "날짜 없음"} · ${p.title}`).join("\n"));
          await reload();
        } catch (err) {
          notify((err as Error).message, true);
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className={`grid gap-2 ${compact ? "sm:grid-cols-[1fr_1fr]" : "sm:grid-cols-[2fr_2fr_80px]"}`}>
        <input className={inputCls} placeholder="게임 이름 (예: 마비노기)" value={name} onChange={(e) => setName(e.target.value)} required />
        <input className={inputCls} placeholder="별칭, 쉼표로 구분 (예: 마비, mabi)" value={aliases} onChange={(e) => setAliases(e.target.value)} />
        {!compact && <input className={inputCls} placeholder="이모지" value={emoji} onChange={(e) => setEmoji(e.target.value)} />}
      </div>
      <input
        className={inputCls}
        placeholder="업데이트 공지 게시판 목록 링크 (필수, https://…)"
        value={updateUrl}
        onChange={(e) => setUpdateUrl(e.target.value)}
        required
      />
      <input className={inputCls} placeholder="이벤트 게시판 목록 링크 (선택)" value={eventUrl} onChange={(e) => setEventUrl(e.target.value)} />
      <div className="flex items-center gap-3">
        <button className={btn} disabled={busy || !name.trim() || !updateUrl.trim()}>
          {busy ? "게시판 읽는 중… (최대 1분)" : "링크로 게임 등록"}
        </button>
        <span className="text-xs text-slate-500">저장 전에 실제로 게시판을 읽어 보고, 글이 나와야 등록돼요.</span>
      </div>
      {result && <pre className="whitespace-pre-wrap rounded-xl bg-emerald-50 p-3 text-xs text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100">{`읽은 글 예시:\n${result}`}</pre>}
    </form>
  );
}

function Games({ data, reload, notify }: Saver) {
  const open = data.failures.filter((f) => !f.resolved);
  const done = data.failures.filter((f) => f.resolved);
  const [showDone, setShowDone] = useState(false);

  const patchFailure = async (id: string, resolved: boolean) => {
    await api("/api/admin/failures", { method: "PATCH", body: JSON.stringify({ id, resolved }) }).catch((e) => notify(e.message, true));
    await reload();
  };
  const deleteFailure = async (id: string) => {
    await api(`/api/admin/failures?id=${encodeURIComponent(id)}`, { method: "DELETE" }).catch((e) => notify(e.message, true));
    await reload();
  };

  return (
    <div className="space-y-5">
      <section className={`${card} ${open.length ? "border-2 border-rose-300 dark:border-rose-500/50" : ""}`}>
        <div className="mb-4 flex items-center gap-2">
          <span className="text-xl">{open.length ? "🚨" : "✅"}</span>
          <div>
            <h2 className="text-base font-bold">탐색하지 못한 게임 {open.length ? <span className="text-rose-600">{open.length}건</span> : ""}</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              사용자가 입력했지만 공식 홈페이지를 찾거나 읽지 못한 게임이에요. 링크를 넣어 등록하면 다음부터 바로 답할 수 있어요.
            </p>
          </div>
        </div>
        {open.length === 0 ? (
          <p className="rounded-2xl bg-slate-50 py-6 text-center text-sm text-slate-500 dark:bg-white/5">처리할 항목이 없어요 🎉</p>
        ) : (
          <ul className="space-y-3">
            {open.map((f) => (
              <li key={f.id} className="rounded-2xl border border-rose-200 bg-rose-50/70 p-4 dark:border-rose-500/30 dark:bg-rose-950/30">
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <b className="text-lg">{f.gameName}</b>
                  <span className="rounded-lg bg-rose-100 px-2 py-0.5 text-xs font-semibold text-rose-700 dark:bg-rose-900/50 dark:text-rose-200">
                    {FAIL_REASON[f.reason] ?? f.reason}
                  </span>
                  <span className="text-xs text-slate-500">
                    {f.userName} · {fmtTime(f.ts)}
                  </span>
                  {f.url && <span className="truncate text-xs text-slate-500">시도한 링크: {f.url}</span>}
                  <span className="ml-auto flex gap-1">
                    <button className={btnGhost} onClick={() => patchFailure(f.id, true)}>
                      처리됨
                    </button>
                    <button className={btnGhost} onClick={() => deleteFailure(f.id)}>
                      삭제
                    </button>
                  </span>
                </div>
                <GameLinkForm initialName={f.gameName} failureId={f.id} notify={notify} reload={reload} compact />
              </li>
            ))}
          </ul>
        )}
        {done.length > 0 && (
          <div className="mt-4">
            <button className="text-sm text-violet-600 hover:underline dark:text-violet-300" onClick={() => setShowDone(!showDone)}>
              처리된 항목 {done.length}개 {showDone ? "접기" : "보기"}
            </button>
            {showDone && (
              <ul className="mt-2 space-y-1 text-sm text-slate-500">
                {done.map((f) => (
                  <li key={f.id} className="flex items-center gap-2">
                    <span>
                      {f.gameName} · {f.userName} · {fmtTime(f.ts)}
                    </span>
                    <button className="text-xs text-violet-600 hover:underline" onClick={() => patchFailure(f.id, false)}>
                      되돌리기
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      <Section title="게임 사이트 직접 추가" desc="공식 홈페이지의 업데이트 공지 게시판 목록 주소를 넣으면 바로 지원 게임에 추가돼요.">
        <GameLinkForm notify={notify} reload={reload} />
      </Section>

      <Section title={`지원 중인 게임 ${data.games.length}개`} desc="기본 게임은 코드(games 폴더)에 들어 있고, 관리자 추가 게임은 여기서 지울 수 있어요.">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="text-left text-xs text-slate-500">
              <tr>
                <th className="py-2 pr-2 font-medium">게임</th>
                <th className="py-2 pr-2 font-medium">구분</th>
                <th className="py-2 pr-2 font-medium">게시판</th>
                <th className="py-2 font-medium" />
              </tr>
            </thead>
            <tbody>
              {data.games.map((g) => (
                <tr key={g.id} className="border-t border-slate-100 align-top dark:border-white/5">
                  <td className="py-2 pr-2">
                    <b>
                      {g.emoji} {g.name}
                    </b>
                    {g.aliases.length > 0 && <p className="text-xs text-slate-500">{g.aliases.join(", ")}</p>}
                  </td>
                  <td className="whitespace-nowrap py-2 pr-2">
                    <span
                      className={`rounded-lg px-2 py-0.5 text-xs ${
                        g.origin === "file" ? "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300" : "bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-200"
                      }`}
                    >
                      {g.origin === "file" ? "기본" : "관리자 추가"}
                    </span>
                  </td>
                  <td className="py-2 pr-2 text-xs text-slate-600 dark:text-slate-300">
                    {g.boards.map((b, i) => (
                      <p key={i} className="truncate">
                        <b>{b.label || (b.kind === "event" ? "이벤트" : "업데이트")}</b>{" "}
                        {b.url ? (
                          <a href={b.url} target="_blank" rel="noreferrer" className="text-violet-600 hover:underline dark:text-violet-300">
                            {b.url.replace(/^https?:\/\//, "").slice(0, 70)}
                          </a>
                        ) : (
                          "(파일)"
                        )}
                      </p>
                    ))}
                  </td>
                  <td className="py-2 text-right">
                    {g.origin === "admin" && (
                      <button
                        className={btnGhost}
                        onClick={async () => {
                          if (!window.confirm(`'${g.name}'을(를) 지원 목록에서 지울까요?`)) return;
                          await api(`/api/admin/games?id=${encodeURIComponent(g.id)}`, { method: "DELETE" }).catch((e) => notify(e.message, true));
                          notify("삭제했어요");
                          await reload();
                        }}
                      >
                        삭제
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
    </div>
  );
}

// ---------- 기초 지식 ----------

function Knowledge({ data, reload, notify }: Saver) {
  const [entries, setEntries] = useState<KnowledgeEntry[]>(data.knowledge);
  const [busy, setBusy] = useState(false);
  const update = (i: number, patch: Partial<KnowledgeEntry>) => setEntries(entries.map((e, j) => (j === i ? { ...e, ...patch, updatedAt: new Date().toISOString() } : e)));

  return (
    <Section
      title="기초 지식"
      desc="공지에 없는 정보(예: 운영 정책, 자주 묻는 질문, 공식 홈페이지에 아직 안 올라온 소식)를 직접 입력해요. 챗봇이 답할 때 공지와 함께 참고해요."
      action={
        <button
          className={btn}
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await api("/api/admin/knowledge", { method: "PUT", body: JSON.stringify({ entries }) });
              notify("기초 지식을 저장했어요");
              await reload();
            } catch (e) {
              notify((e as Error).message, true);
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "저장 중…" : "저장"}
        </button>
      }
    >
      <div className="space-y-3">
        {entries.length === 0 && <p className="rounded-2xl bg-slate-50 py-6 text-center text-sm text-slate-500 dark:bg-white/5">아직 입력한 기초 지식이 없어요</p>}
        {entries.map((e, i) => (
          <div key={e.id || i} className="rounded-2xl border border-violet-100 p-3 dark:border-white/10">
            <div className="grid gap-2 sm:grid-cols-[180px_1fr_auto]">
              <select className={inputCls} value={e.gameId} onChange={(ev) => update(i, { gameId: ev.target.value })}>
                <option value="*">모든 게임 공통</option>
                {data.games.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
              <input className={inputCls} placeholder="제목 (예: 12월 정기점검 보상 안내)" value={e.title} onChange={(ev) => update(i, { title: ev.target.value })} />
              <button className={btnGhost} onClick={() => setEntries(entries.filter((_, j) => j !== i))}>
                삭제
              </button>
            </div>
            <textarea
              className={`${inputCls} mt-2 min-h-24`}
              placeholder="내용 (날짜·기간을 함께 적어 주면 챗봇이 진행 상태를 판단할 수 있어요)"
              value={e.content}
              onChange={(ev) => update(i, { content: ev.target.value })}
            />
          </div>
        ))}
        <button
          className={btnGhost}
          onClick={() => setEntries([...entries, { id: "", gameId: "*", title: "", content: "", updatedAt: new Date().toISOString() }])}
        >
          + 기초 지식 추가
        </button>
      </div>
    </Section>
  );
}

// ---------- 챗봇 규칙 / 이용 제한 ----------

function useSettingsForm({ data, reload, notify }: Saver) {
  const [s, setS] = useState<Settings>(data.settings);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      await api("/api/admin/settings", { method: "PUT", body: JSON.stringify(s) });
      notify("설정을 저장했어요");
      await reload();
    } catch (e) {
      notify((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  };
  return { s, setS, busy, save };
}

function Rules(props: Saver) {
  const { s, setS, busy, save } = useSettingsForm(props);
  const r = s.rules;
  const set = (patch: Partial<Settings["rules"]>) => setS({ ...s, rules: { ...r, ...patch } });
  return (
    <Section
      title="챗봇 규칙"
      desc="답변 방식과 문구를 바꿀 수 있어요. 저장하면 10초 안에 반영돼요."
      action={
        <button className={btn} onClick={save} disabled={busy}>
          {busy ? "저장 중…" : "저장"}
        </button>
      }
    >
      <div className="grid gap-4">
        <Field label="첫 인사말" hint="{game} 자리에 게임 이름이 들어가요">
          <textarea className={`${inputCls} min-h-20`} value={r.greeting} onChange={(e) => set({ greeting: e.target.value })} />
        </Field>
        <Field label="답을 찾지 못했을 때 문구">
          <input className={inputCls} value={r.notFoundMessage} onChange={(e) => set({ notFoundMessage: e.target.value })} />
        </Field>
        <Field label="추가 규칙" hint="한 줄에 하나씩, 챗봇에게 지시하듯 적어 주세요">
          <textarea
            className={`${inputCls} min-h-32`}
            placeholder={"예)\n- 답변 끝에 '오늘도 즐거운 게임 되세요!'를 붙여 줘\n- 유료 상품 가격은 말하지 마"}
            value={r.extraRules}
            onChange={(e) => set({ extraRules: e.target.value })}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="flex items-center gap-3 rounded-2xl border border-violet-100 p-3 dark:border-white/10">
            <input type="checkbox" className="h-5 w-5 accent-violet-600" checked={r.excludeBugFixes} onChange={(e) => set({ excludeBugFixes: e.target.checked })} />
            <span>
              <b className="text-sm">버그·오류 수정 내용 빼기</b>
              <span className="block text-xs text-slate-500">‘~ 현상 수정’ 같은 내용은 답변에 넣지 않아요</span>
            </span>
          </label>
          <Field label="답변 하나에 넣을 이미지 최대 개수" hint="0이면 이미지 없음">
            <input type="number" min={0} max={20} className={inputCls} value={r.maxImages} onChange={(e) => set({ maxImages: Number(e.target.value) })} />
          </Field>
        </div>
      </div>
    </Section>
  );
}

function Limits(props: Saver) {
  const { s, setS, busy, save } = useSettingsForm(props);
  const l = s.limits;
  const set = (patch: Partial<Settings["limits"]>) => setS({ ...s, limits: { ...l, ...patch } });
  const [blocked, setBlocked] = useState(l.blockedNames.join(", "));
  return (
    <Section
      title="이용 제한"
      desc="사용자 이름 기준으로 질문 횟수를 제한해요. 숫자를 0으로 두면 제한이 없어요."
      action={
        <button className={btn} onClick={save} disabled={busy}>
          {busy ? "저장 중…" : "저장"}
        </button>
      }
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="하루 질문 수 (1인)">
          <input type="number" min={0} className={inputCls} value={l.dailyPerUser} onChange={(e) => set({ dailyPerUser: Number(e.target.value) })} />
        </Field>
        <Field label="1분 질문 수 (1인)">
          <input type="number" min={0} className={inputCls} value={l.perMinutePerUser} onChange={(e) => set({ perMinutePerUser: Number(e.target.value) })} />
        </Field>
        <Field label="질문 최대 글자 수">
          <input type="number" min={20} className={inputCls} value={l.maxQuestionLength} onChange={(e) => set({ maxQuestionLength: Number(e.target.value) })} />
        </Field>
      </div>
      <div className="mt-4 grid gap-4">
        <Field label="하루 제한에 걸렸을 때 문구">
          <input className={inputCls} value={l.limitMessage} onChange={(e) => set({ limitMessage: e.target.value })} />
        </Field>
        <Field label="이용 차단할 이름" hint="쉼표로 구분">
          <input
            className={inputCls}
            value={blocked}
            onChange={(e) => {
              setBlocked(e.target.value);
              set({ blockedNames: e.target.value.split(",").map((n) => n.trim()).filter(Boolean) });
            }}
            placeholder="예: 테스트, spam"
          />
        </Field>
        <label className="flex items-center gap-3 rounded-2xl border border-violet-100 p-3 dark:border-white/10">
          <input type="checkbox" className="h-5 w-5 accent-violet-600" checked={l.allowAutoDiscovery} onChange={(e) => set({ allowAutoDiscovery: e.target.checked })} />
          <span>
            <b className="text-sm">모르는 게임 자동 분석 허용</b>
            <span className="block text-xs text-slate-500">끄면 등록된 게임만 답하고, 나머지는 ‘탐색하지 못한 게임’으로 쌓여요 (GPT 비용 절약)</span>
          </span>
        </label>
      </div>
    </Section>
  );
}
