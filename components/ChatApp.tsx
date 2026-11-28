"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { matchGame } from "@/lib/match";
import type { GameSummary } from "@/lib/types";

type Message = {
  role: "user" | "assistant";
  content: string;
  /** 화면 안내용 메시지 (서버로 보내지 않음) */
  local?: boolean;
};

const SWITCH_WORDS = /(바꿔|바꿀|바꾸|변경|전환|넘어가|switch)/i;

export default function ChatApp({ games }: { games: GameSummary[] }) {
  const [game, setGame] = useState<GameSummary | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  function selectGame(next: GameSummary, keepHistory = false) {
    const greeting: Message = {
      role: "assistant",
      local: true,
      content: `${next.emoji} **${next.name}** 업데이트 요정이에요!\n\n궁금한 업데이트나 이벤트를 물어봐 주세요. 공식 홈페이지 소식을 찾아서 정리해 드릴게요.`,
    };
    setGame(next);
    setNotice("");
    setInput("");
    // 게임을 바꾸면 이전 게임 대화는 화면에만 남기고 서버로는 보내지 않습니다.
    setMessages((prev) => (keepHistory ? [...prev.map((m) => ({ ...m, local: true })), greeting] : [greeting]));
    setTimeout(() => inputRef.current?.focus(), 0);
  }

  function submitGameName(name: string) {
    const found = matchGame(name, games);
    if (found) selectGame(found);
    else
      setNotice(
        `앗, '${name.trim()}'은(는) 아직 공부하지 않은 게임이에요. 🥲 지금은 아래 게임들의 업데이트를 알려 드릴 수 있어요!`,
      );
  }

  async function ask(question: string) {
    const text = question.trim();
    if (!text || !game || loading) return;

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
          gameId: game.id,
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
        setMessages((prev) => [...prev.slice(0, -1), { role: "assistant", content: current }]);
      }
      if (!answer.trim()) throw new Error("빈 응답");
    } catch {
      setMessages((prev) => [
        ...prev.slice(0, -1),
        { role: "assistant", content: "앗, 연결에 문제가 생겼어요. 잠시 후 다시 물어봐 주세요. 🙏" },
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
    a.download = `업데이트요정_${game.name}_${date}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (!game) {
    return (
      <GamePicker
        games={games}
        notice={notice}
        onSubmit={submitGameName}
        onPick={(g) => selectGame(g)}
      />
    );
  }

  const showExamples = messages.filter((m) => !m.local).length === 0;

  return (
    <main className="mx-auto flex h-dvh w-full max-w-3xl flex-col px-3 sm:px-4">
      <header className="flex items-center gap-2 py-3">
        <span className="text-2xl" aria-hidden>
          🧚
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs text-violet-500 dark:text-violet-300">업데이트 요정</p>
          <h1 className="truncate text-lg font-bold">
            {game.emoji} {game.name}
          </h1>
        </div>
        <button
          onClick={downloadChat}
          disabled={!messages.some((m) => m.role === "user")}
          className="rounded-full border border-violet-200 bg-white/70 px-3 py-1.5 text-sm text-violet-700 transition hover:bg-violet-50 disabled:opacity-40 dark:border-violet-800 dark:bg-white/5 dark:text-violet-200"
          title="대화를 마크다운 파일로 저장"
        >
          💾 <span className="hidden sm:inline">정리본 저장</span>
        </button>
        <button
          onClick={() => {
            setGame(null);
            setMessages([]);
          }}
          className="rounded-full bg-violet-600 px-3 py-1.5 text-sm font-medium text-white transition hover:bg-violet-700"
        >
          🔄 게임 바꾸기
        </button>
      </header>

      <div ref={listRef} className="flex-1 space-y-4 overflow-y-auto py-2" aria-live="polite">
        {messages.map((m, i) =>
          m.role === "user" ? (
            <div key={i} className="flex justify-end">
              <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-violet-600 px-4 py-2.5 text-white shadow-sm">
                {m.content}
              </div>
            </div>
          ) : (
            <div key={i} className="flex gap-2">
              <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-lg shadow-sm dark:bg-white/10">
                🧚
              </div>
              <div className="max-w-[85%] rounded-2xl rounded-tl-md border border-violet-100 bg-white/90 px-4 py-3 shadow-sm dark:border-white/10 dark:bg-white/5">
                {m.content ? (
                  <div className="md">
                    <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
                      {m.content}
                    </ReactMarkdown>
                  </div>
                ) : (
                  <Thinking />
                )}
              </div>
            </div>
          ),
        )}

        {showExamples && game.examples.length > 0 && (
          <div className="flex flex-wrap gap-2 pl-10">
            {game.examples.map((ex) => (
              <button
                key={ex}
                onClick={() => ask(ex)}
                className="rounded-full border border-violet-200 bg-white/80 px-3 py-1.5 text-sm text-violet-700 transition hover:bg-violet-50 dark:border-violet-800 dark:bg-white/5 dark:text-violet-200"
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
        placeholder="무엇이 궁금하세요?"
      />
    </main>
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

function Thinking() {
  return (
    <div className="flex items-center gap-2 text-sm text-violet-500">
      공식 홈페이지 공지를 읽는 중
      <span className="flex gap-0.5">
        <span className="dot h-1.5 w-1.5 rounded-full bg-violet-400" />
        <span className="dot h-1.5 w-1.5 rounded-full bg-violet-400" />
        <span className="dot h-1.5 w-1.5 rounded-full bg-violet-400" />
      </span>
    </div>
  );
}

function GamePicker({
  games,
  notice,
  onSubmit,
  onPick,
}: {
  games: GameSummary[];
  notice: string;
  onSubmit: (name: string) => void;
  onPick: (g: GameSummary) => void;
}) {
  const [name, setName] = useState("");
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col items-center justify-center px-4 py-10 text-center">
      <div className="mb-4 text-6xl" aria-hidden>
        🧚
      </div>
      <h1 className="text-3xl font-extrabold tracking-tight">업데이트 요정</h1>
      <p className="mt-2 text-violet-700/80 dark:text-violet-200/80">
        패치노트 다 읽기 귀찮을 때, 공식 업데이트 소식을 대신 읽고 정리해 드려요.
      </p>

      <form
        className="mt-8 flex w-full gap-2"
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
          className="min-w-0 flex-1 rounded-2xl border border-violet-200 bg-white/90 px-4 py-3 shadow-sm outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-200 dark:border-white/10 dark:bg-white/5 dark:focus:ring-violet-900"
        />
        <button className="rounded-2xl bg-violet-600 px-5 font-semibold text-white shadow-sm transition hover:bg-violet-700">
          시작
        </button>
      </form>

      {notice && (
        <p className="mt-4 rounded-xl bg-amber-50 px-4 py-2 text-sm text-amber-800 dark:bg-amber-900/30 dark:text-amber-200">
          {notice}
        </p>
      )}

      <div className="mt-6 flex flex-wrap justify-center gap-2">
        {games.map((g) => (
          <button
            key={g.id}
            onClick={() => onPick(g)}
            className="rounded-full border border-violet-200 bg-white/80 px-4 py-2 text-sm font-medium transition hover:-translate-y-0.5 hover:bg-violet-50 dark:border-white/10 dark:bg-white/5"
          >
            {g.emoji} {g.name}
          </button>
        ))}
      </div>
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
      className="mb-3 mt-2 flex items-end gap-2 rounded-3xl border border-violet-200 bg-white/90 p-2 shadow-sm dark:border-white/10 dark:bg-white/5"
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
