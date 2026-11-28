"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { matchGame } from "@/lib/match";
import type { GameSummary, SignedGame } from "@/lib/types";

type Message = {
  role: "user" | "assistant";
  content: string;
  /** 화면 안내용 메시지 (서버로 보내지 않음) */
  local?: boolean;
  /** 비어 있는 동안 보여 줄 '작업 중' 문구 */
  pending?: string;
  /** 강조해서 보여 줄 안내 (게임 탐색 실패 등) */
  alert?: boolean;
};

type DiscoverResponse =
  | { ok: true; game: GameSummary; signed: SignedGame; updateCount: number; eventCount: number }
  | { ok: false; reason: string };

const SWITCH_WORDS = /(바꿔|바꿀|바꾸|변경|전환|넘어가|switch)/i;
const URL_RE = /https?:\/\/[^\s<>"']+/i;
const DEFAULT_GREETING =
  "{game} 소식을 전하러 왔다냥! 📣\n\n궁금한 업데이트나 이벤트를 물어봐 주세요. 공식 홈페이지 공지를 찾아서 정리해 드릴게요.";

/** 브라우저에 이름을 기억해 두기 (실패해도 동작에는 지장 없음) */
const storage = {
  get(key: string) {
    try {
      return localStorage.getItem(key) ?? "";
    } catch {
      return "";
    }
  },
  set(key: string, value: string) {
    try {
      localStorage.setItem(key, value);
    } catch {}
  },
};

const newSessionId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Date.now() + Math.random());

export default function ChatApp({ games: fileGames }: { games: GameSummary[] }) {
  const [userName, setUserName] = useState("");
  const [nameReady, setNameReady] = useState(false);
  // 대화 묶음 id: 화면을 미리 그릴 때가 아니라 첫 질문 때 만듭니다
  const sessionRef = useRef("");
  const sessionId = () => (sessionRef.current ||= newSessionId());
  const [games, setGames] = useState(fileGames);
  const [greeting, setGreeting] = useState(DEFAULT_GREETING);
  const [game, setGame] = useState<GameSummary | null>(null);
  /** 자동 분석한 게임의 서명된 설정 (질문할 때 서버로 함께 보냄) */
  const [signed, setSigned] = useState<SignedGame | null>(null);
  /** 자동 분석에 실패해 사용자에게 링크를 기다리는 중 */
  const [needLink, setNeedLink] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // 저장된 이름 불러오기 + 관리자가 추가한 게임·인사말 받아오기
  useEffect(() => {
    const saved = storage.get("gamei:name");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 브라우저 저장소는 화면을 그린 뒤에만 읽을 수 있음
    if (saved) setUserName(saved);
    fetch("/api/games")
      .then((r) => r.json())
      .then((data: { games: GameSummary[]; greeting?: string }) => {
        if (data.greeting) setGreeting(data.greeting);
        if (data.games?.length) setGames([...fileGames, ...data.games.filter((g) => !fileGames.some((f) => f.id === g.id))]);
      })
      .catch(() => {});
  }, [fileGames]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  const say = (content: string, extra: Partial<Message> = {}) =>
    setMessages((prev) => [...prev, { role: "assistant", content, local: true, ...extra }]);
  const replaceLast = (content: string, extra: Partial<Message> = {}) =>
    setMessages((prev) => [...prev.slice(0, -1), { role: "assistant", content, local: true, ...extra }]);

  function selectGame(next: GameSummary, keepHistory = false) {
    const hello: Message = {
      role: "assistant",
      local: true,
      content: `${next.emoji} ${greeting.replaceAll("{game}", `**${next.name}**`)}`,
    };
    setGame(next);
    setSigned(null);
    setNeedLink(false);
    setInput("");
    // 게임을 바꾸면 이전 게임 대화는 화면에만 남기고 서버로는 보내지 않습니다.
    setMessages((prev) => (keepHistory ? [...prev.map((m) => ({ ...m, local: true })), hello] : [hello]));
    setTimeout(() => inputRef.current?.focus(), 0);
  }

  /** 모르는 게임: 공식 홈페이지를 찾아(또는 사용자가 준 링크로) 바로 분석합니다. */
  async function discover(name: string, url?: string) {
    setLoading(true);
    setMessages((prev) => [
      ...prev,
      { role: "assistant", content: "", local: true, pending: url ? "링크 속 공지를 읽는 중" : "공식 홈페이지를 찾는 중" },
    ]);
    let data: DiscoverResponse;
    try {
      const res = await fetch("/api/discover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, url, userName }),
      });
      data = (await res.json()) as DiscoverResponse;
    } catch {
      data = { ok: false, reason: "error" };
    }
    setLoading(false);

    if (data.ok) {
      setGame(data.game);
      setSigned(data.signed);
      setNeedLink(false);
      const counts = [
        data.updateCount ? `업데이트 공지 ${data.updateCount}개` : "",
        data.eventCount ? `이벤트 글 ${data.eventCount}개` : "",
      ]
        .filter(Boolean)
        .join("와 ");
      replaceLast(
        `분석 완료! 🎉 **${data.game.name}** 공식 홈페이지에서 최근 ${counts || "공지"}를 읽었어요.\n\n궁금한 업데이트나 이벤트를 물어봐 주세요!`,
      );
    } else {
      setNeedLink(true);
      replaceLast(
        data.reason === "disabled"
          ? `**${name}**은(는) 아직 등록되지 않은 게임이에요.\n\n관리자에게 알려 두었어요! 공식 홈페이지의 **업데이트 공지 게시판 링크**를 알고 계시면 붙여 주세요.`
          : url
            ? "이 링크에서는 공지 내용을 읽을 수 없었어요.\n\n**업데이트 공지 게시판 목록**이나 **공지 글 하나**의 링크를 다시 붙여 주시겠어요?"
            : `**${name}**의 공식 홈페이지를 찾지 못했어요.\n\n공식 홈페이지의 **업데이트 공지 게시판 링크**를 붙여 주시면, 그 링크로 바로 정리해 드릴게요!`,
        { alert: true },
      );
    }
    setTimeout(() => inputRef.current?.focus(), 0);
  }

  function submitGameName(raw: string) {
    const name = raw.trim();
    const found = matchGame(name, games);
    if (found) return selectGame(found);
    // 등록되지 않은 게임 → 자동 분석
    setGame({ id: "pending", name, aliases: [], emoji: "🔍", examples: [], auto: true });
    setSigned(null);
    setNeedLink(false);
    setMessages([
      {
        role: "assistant",
        local: true,
        content: `**${name}**은(는) 아직 모르는 게임이에요! 🧐\n\n지금 바로 공식 홈페이지를 분석해서 정보를 정리해 드릴게요.`,
      },
    ]);
    void discover(name);
  }

  async function ask(question: string) {
    const text = question.trim();
    if (!text || !game || loading) return;

    // 자동 분석 실패 후: 사용자가 준 링크로 다시 분석
    if (needLink || (!signed && game.auto)) {
      setMessages((prev) => [...prev, { role: "user", content: text, local: true }]);
      setInput("");
      const url = text.match(URL_RE)?.[0];
      if (url) void discover(game.name, url);
      else say("공식 홈페이지의 업데이트 공지 링크(https://로 시작하는 주소)를 붙여 주세요! 🔗", { alert: true });
      return;
    }

    // "메이플로 바꿔줘" 처럼 대화 중 게임 변경
    const other = matchGame(text, games);
    if (other && other.id !== game.id && SWITCH_WORDS.test(text)) {
      setMessages((prev) => [...prev, { role: "user", content: text, local: true }]);
      selectGame(other, true);
      return;
    }

    const history = [...messages, { role: "user" as const, content: text }];
    setMessages([...history, { role: "assistant", content: "" }]);
    setInput("");
    setLoading(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          gameId: signed ? undefined : game.id,
          autoGame: signed ?? undefined,
          userName,
          sessionId: sessionId(),
          messages: history.filter((m) => !m.local).map(({ role, content }) => ({ role, content })),
        }),
      });
      if (!res.body) throw new Error("응답이 비어 있어요");
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let answer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        answer += decoder.decode(value, { stream: true });
        const current = answer;
        setMessages((prev) => [...prev.slice(0, -1), { role: "assistant", content: current, alert: !res.ok }]);
      }
      if (!answer.trim()) throw new Error("빈 응답");
    } catch {
      setMessages((prev) => [
        ...prev.slice(0, -1),
        { role: "assistant", content: "앗, 연결에 문제가 생겼어요. 잠시 후 다시 물어봐 주세요. 🙏", alert: true },
      ]);
    } finally {
      setLoading(false);
      inputRef.current?.focus();
    }
  }

  function downloadChat() {
    if (!game) return;
    const date = new Date().toISOString().slice(0, 10);
    const body = messages
      .filter((m) => m.content.trim())
      .map((m) => (m.role === "user" ? `**🙋 질문:** ${m.content}` : m.content))
      .join("\n\n---\n\n");
    const md = `# ${game.emoji} ${game.name} 업데이트 정리 (${date})\n\n${body}\n`;
    const url = URL.createObjectURL(new Blob([md], { type: "text/markdown;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `개미_${game.name}_${date}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (!nameReady) {
    return (
      <NameStep
        initial={userName}
        onSubmit={(name) => {
          setUserName(name);
          storage.set("gamei:name", name);
          setNameReady(true);
        }}
      />
    );
  }

  if (!game) {
    return (
      <GamePicker
        games={games}
        userName={userName}
        onChangeName={() => setNameReady(false)}
        onSubmit={submitGameName}
        onPick={(g) => selectGame(g)}
      />
    );
  }

  const showExamples = !loading && !needLink && messages.filter((m) => !m.local).length === 0;

  return (
    <main className="mx-auto flex h-dvh w-full max-w-3xl flex-col px-3 sm:px-4">
      <header className="mt-2 flex items-center gap-2 rounded-3xl border border-white/70 bg-white/75 px-3 py-2 shadow-sm backdrop-blur dark:border-white/10 dark:bg-white/5">
        <Mascot size={44} />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-violet-500 dark:text-violet-300">
            개미 <span className="font-normal text-violet-400">· {userName}님과 대화 중</span>
          </p>
          <h1 className="truncate text-lg font-bold">
            {game.emoji} {game.name}
          </h1>
        </div>
        <button
          onClick={downloadChat}
          disabled={!messages.some((m) => m.role === "user")}
          className="rounded-full border border-violet-200 bg-white/80 px-3 py-1.5 text-sm text-violet-700 transition hover:bg-violet-50 disabled:opacity-40 dark:border-violet-800 dark:bg-white/5 dark:text-violet-200"
          title="대화를 마크다운 파일로 저장"
        >
          💾 <span className="hidden sm:inline">정리본 저장</span>
        </button>
        <button
          onClick={() => {
            setGame(null);
            setSigned(null);
            setNeedLink(false);
            setLoading(false);
            setMessages([]);
          }}
          className="rounded-full bg-violet-600 px-3 py-1.5 text-sm font-medium text-white transition hover:bg-violet-700"
        >
          🔄 <span className="hidden sm:inline">게임 바꾸기</span>
        </button>
      </header>

      <div ref={listRef} className="flex-1 space-y-4 overflow-y-auto py-4" aria-live="polite">
        {messages.map((m, i) =>
          m.role === "user" ? (
            <div key={i} className="flex justify-end">
              <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-violet-600 px-4 py-2.5 text-white shadow-sm">
                {m.content}
              </div>
            </div>
          ) : (
            <div key={i} className="flex gap-2">
              <div className="mt-1 shrink-0">
                <Mascot size={36} round />
              </div>
              <div
                className={
                  m.alert
                    ? "max-w-[85%] rounded-2xl rounded-tl-md border-2 border-amber-300 bg-amber-50 px-4 py-3 text-amber-950 shadow-md dark:border-amber-500/60 dark:bg-amber-950/40 dark:text-amber-100"
                    : "max-w-[85%] rounded-2xl rounded-tl-md border border-violet-100 bg-white/90 px-4 py-3 shadow-sm dark:border-white/10 dark:bg-[#1e1a2e]/90"
                }
              >
                {m.alert && <p className="mb-1 text-sm font-bold text-amber-700 dark:text-amber-300">⚠️ 확인이 필요해요</p>}
                {m.content ? (
                  <div className="md">
                    <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
                      {m.content}
                    </ReactMarkdown>
                  </div>
                ) : (
                  <Thinking label={m.pending} />
                )}
              </div>
            </div>
          ),
        )}

        {showExamples && game.examples.length > 0 && (
          <div className="flex flex-wrap gap-2 pl-11">
            {game.examples.map((ex) => (
              <button
                key={ex}
                onClick={() => ask(ex)}
                className="rounded-full border border-violet-200 bg-white/85 px-3 py-1.5 text-sm text-violet-700 shadow-sm transition hover:-translate-y-0.5 hover:bg-violet-50 dark:border-violet-800 dark:bg-white/5 dark:text-violet-200"
              >
                {ex}
              </button>
            ))}
          </div>
        )}
      </div>

      <Composer
        inputRef={inputRef}
        value={input}
        onChange={setInput}
        onSend={() => ask(input)}
        disabled={loading}
        placeholder={needLink ? "공지 링크를 붙여 주세요 (https://…)" : "무엇이 궁금하세요?"}
      />
    </main>
  );
}

/** 마스코트 '개미' (우체부 고양이) */
function Mascot({ size, round = false }: { size: number; round?: boolean }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- 작은 정적 이미지라 그대로 사용
    <img
      src={size <= 96 ? "/mascot-192.png" : "/mascot.png"}
      alt="개미"
      width={size}
      height={size}
      className={
        round
          ? "rounded-full border border-violet-100 bg-white object-contain p-0.5 shadow-sm dark:border-white/10"
          : "object-contain drop-shadow-sm"
      }
      style={{ width: size, height: size }}
    />
  );
}

/** 답변 속 공지 이미지: 누르면 원본을 새 탭으로, 못 불러오면 조용히 숨김 */
const markdownComponents: Components = {
  img: ({ src, alt }) => {
    if (typeof src !== "string" || !src.startsWith("https://")) return null;
    return (
      <a href={src} target="_blank" rel="noreferrer" className="notice-img" title="크게 보기">
        {/* eslint-disable-next-line @next/next/no-img-element -- 공식 홈페이지 외부 이미지라 next/image 최적화 대상이 아님 */}
        <img
          src={src}
          alt={alt || "공지 이미지"}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={(e) => {
            (e.currentTarget.parentElement as HTMLElement).style.display = "none";
          }}
        />
      </a>
    );
  },
  // 이미지가 문단(p) 안에 들어가도 레이아웃이 깨지지 않게 div로 렌더링
  p: ({ children }) => <div className="md-p">{children}</div>,
};

function Thinking({ label = "공식 홈페이지 공지를 읽는 중" }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 text-sm text-violet-500">
      {label}
      <span className="flex gap-0.5">
        <span className="dot h-1.5 w-1.5 rounded-full bg-violet-400" />
        <span className="dot h-1.5 w-1.5 rounded-full bg-violet-400" />
        <span className="dot h-1.5 w-1.5 rounded-full bg-violet-400" />
      </span>
    </div>
  );
}

function Hero({ subtitle }: { subtitle: string }) {
  return (
    <>
      <div className="mascot-float mb-2 flex justify-center">
        <Mascot size={168} />
      </div>
      <h1 className="text-4xl font-black tracking-tight text-violet-950 dark:text-violet-50">
        개미 <span className="align-middle text-lg font-bold text-violet-400">gamei</span>
      </h1>
      <p className="mt-2 text-violet-700/80 dark:text-violet-200/80">{subtitle}</p>
    </>
  );
}

/** 첫 화면 오른쪽 아래의 관리자 페이지 바로가기 */
function AdminLink() {
  return (
    <a
      href="/admin"
      className="fixed bottom-4 right-4 z-10 flex items-center gap-1.5 rounded-full border border-violet-200 bg-white/90 px-3.5 py-2 text-sm font-medium text-violet-700 shadow-md backdrop-blur transition hover:-translate-y-0.5 hover:bg-violet-50 dark:border-white/10 dark:bg-[#1e1a2e]/90 dark:text-violet-200"
    >
      🔐 관리자
    </a>
  );
}

const inputClass =
  "min-w-0 flex-1 rounded-2xl border border-violet-200 bg-white/95 px-4 py-3 shadow-sm outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-200 dark:border-white/10 dark:bg-white/5 dark:focus:ring-violet-900";

function NameStep({ initial, onSubmit }: { initial: string; onSubmit: (name: string) => void }) {
  const [name, setName] = useState(initial);
  // 저장된 이름이 나중에 읽혀 오면 입력칸에도 반영
  const [seen, setSeen] = useState(initial);
  if (initial !== seen) {
    setSeen(initial);
    if (!name) setName(initial);
  }
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col items-center justify-center px-4 py-10 text-center">
      <div className="w-full rounded-[2rem] border border-white/70 bg-white/70 px-6 py-8 shadow-xl shadow-violet-200/50 backdrop-blur dark:border-white/10 dark:bg-white/5 dark:shadow-none">
        <Hero subtitle="새 소식 왔다냥! 게임 공지, 제가 대신 읽고 배달해 드릴게요. 📮" />
        <form
          className="mt-7 flex w-full gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const n = name.trim().slice(0, 20);
            if (n) onSubmit(n);
          }}
        >
          <input
            autoFocus
            value={name}
            maxLength={20}
            onChange={(e) => setName(e.target.value)}
            placeholder="먼저 이름(닉네임)을 알려 주세요"
            className={inputClass}
          />
          <button className="rounded-2xl bg-violet-600 px-5 font-semibold text-white shadow-sm transition hover:bg-violet-700">
            시작
          </button>
        </form>
        <p className="mt-3 text-xs text-violet-600/60 dark:text-violet-300/60">
          서비스 개선을 위해 이름, 질문, 질문한 게임과 시간이 기록돼요.
        </p>
      </div>
      <AdminLink />
    </main>
  );
}

function GamePicker({
  games,
  userName,
  onChangeName,
  onSubmit,
  onPick,
}: {
  games: GameSummary[];
  userName: string;
  onChangeName: () => void;
  onSubmit: (name: string) => void;
  onPick: (g: GameSummary) => void;
}) {
  const [name, setName] = useState("");
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col items-center justify-center px-4 py-10 text-center">
      <div className="w-full rounded-[2rem] border border-white/70 bg-white/70 px-6 py-8 shadow-xl shadow-violet-200/50 backdrop-blur dark:border-white/10 dark:bg-white/5 dark:shadow-none">
        <Hero subtitle={`${userName}님, 어떤 게임 소식을 배달해 드릴까요?`} />
        <button onClick={onChangeName} className="mt-1 text-xs text-violet-500 underline-offset-2 hover:underline">
          이름 바꾸기
        </button>

        <form
          className="mt-6 flex w-full gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) onSubmit(name);
          }}
        >
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="어떤 게임을 하고 계신가요?"
            className={inputClass}
          />
          <button className="rounded-2xl bg-violet-600 px-5 font-semibold text-white shadow-sm transition hover:bg-violet-700">
            시작
          </button>
        </form>

        <p className="mt-3 text-xs text-violet-600/70 dark:text-violet-300/70">
          목록에 없는 게임도 입력해 보세요. 공식 홈페이지를 찾아 바로 분석해 드려요! 🔍
        </p>

        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {games.map((g) => (
            <button
              key={g.id}
              onClick={() => onPick(g)}
              className="rounded-full border border-violet-200 bg-white/90 px-4 py-2 text-sm font-medium shadow-sm transition hover:-translate-y-0.5 hover:bg-violet-50 dark:border-white/10 dark:bg-white/5"
            >
              {g.emoji} {g.name}
            </button>
          ))}
        </div>
      </div>
      <AdminLink />
    </main>
  );
}

const noopSubscribe = () => () => {};

// 브라우저 음성 인식(Web Speech API) 최소 타입
type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
};

function Composer({
  inputRef,
  value,
  onChange,
  onSend,
  disabled,
  placeholder,
}: {
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  disabled: boolean;
  placeholder: string;
}) {
  const [listening, setListening] = useState(false);
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  // 서버 렌더링 때는 false, 브라우저에서는 실제 지원 여부
  const voiceSupported = useSyncExternalStore(
    noopSubscribe,
    () => {
      const w = window as unknown as Record<string, unknown>;
      return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
    },
    () => false,
  );

  function toggleVoice() {
    if (listening) {
      recRef.current?.stop();
      return;
    }
    const w = window as unknown as Record<string, new () => SpeechRecognitionLike>;
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = "ko-KR";
    rec.interimResults = true;
    const base = value ? value + " " : "";
    rec.onresult = (e) => {
      const said = Array.from(e.results)
        .map((r) => r[0].transcript)
        .join("");
      onChange(base + said);
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recRef.current = rec;
    rec.start();
    setListening(true);
  }

  return (
    <form
      className="mb-3 mt-2 flex items-end gap-2 rounded-3xl border border-violet-200 bg-white/95 p-2 shadow-lg shadow-violet-200/40 dark:border-white/10 dark:bg-[#1e1a2e]/95 dark:shadow-none"
      onSubmit={(e) => {
        e.preventDefault();
        onSend();
      }}
    >
      {voiceSupported && (
        <button
          type="button"
          onClick={toggleVoice}
          className={`h-10 w-10 shrink-0 rounded-full text-lg transition ${
            listening ? "animate-pulse bg-rose-500 text-white" : "bg-violet-50 hover:bg-violet-100 dark:bg-white/10"
          }`}
          title={listening ? "듣는 중… (누르면 멈춤)" : "음성으로 질문하기"}
          aria-label="음성으로 질문하기"
        >
          🎤
        </button>
      )}
      <textarea
        ref={inputRef}
        value={value}
        rows={1}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            onSend();
          }
        }}
        placeholder={listening ? "듣고 있어요… 말씀해 주세요 🎧" : placeholder}
        className="max-h-32 min-h-10 flex-1 resize-none bg-transparent px-2 py-2 outline-none"
      />
      <button
        type="submit"
        disabled={disabled || !value.trim()}
        className="h-10 shrink-0 rounded-full bg-violet-600 px-4 font-semibold text-white transition hover:bg-violet-700 disabled:opacity-40"
      >
        보내기
      </button>
    </form>
  );
}
