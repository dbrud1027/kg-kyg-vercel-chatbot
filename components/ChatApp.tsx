"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { matchGame } from "@/lib/match";
import { sfx } from "@/lib/sfx";
import { themeFor } from "@/lib/themes";
import { detectTravel } from "@/lib/travel";
import SkyScene from "@/components/SkyScene";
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
  /** 서버 기록 id — 있으면 이 답변에 이모티콘 반응을 남길 수 있음 */
  logId?: string;
  /** 사용자가 남긴 반응 */
  reaction?: string;
};

/** 개미의 답변에 남길 수 있는 반응 (서버 lib/store.ts 의 REACTIONS 와 같아야 함) */
const REACTIONS = ["❤️", "👍", "✨", "😂", "😮"];

type DiscoverResponse =
  | { ok: true; game: GameSummary; signed: SignedGame; updateCount: number; eventCount: number }
  | { ok: false; reason: string };

type Phase = "splash" | "name" | "chat";

const SPLASH_MS = 2000;

const URL_RE = /https?:\/\/[^\s<>"']+/i;
// 여행 가이드 '개미' 컨셉 문구
const DEFAULT_GREETING =
  "{game} 세계에 도착했어요! ✈️\n\n이곳의 최신 업데이트와 이벤트 소식을 안내해 드릴게요. 궁금한 걸 물어봐 주세요!";
const ASK_GAME = "다음 여행지는 어디로 할까요? 🧳\n\n떠나고 싶은 **게임 이름**을 알려 주세요. 아래에서 골라도 돼요!";

// 색: 캐릭터 모자의 남색 + 하늘색
const NAVY = "bg-[#2b3990] hover:bg-[#222e78]";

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
  const [phase, setPhase] = useState<Phase>("splash");
  const [userName, setUserName] = useState("");
  // 대화 묶음 id: 화면을 미리 그릴 때가 아니라 첫 질문 때 만듭니다
  const sessionRef = useRef("");
  const sessionId = () => (sessionRef.current ||= newSessionId());
  const [games, setGames] = useState(fileGames);
  const [greeting, setGreeting] = useState(DEFAULT_GREETING);
  /** 지금 대화 중인 게임 (아직 안 골랐으면 null → 채팅으로 게임 이름을 물어봄) */
  const [game, setGame] = useState<GameSummary | null>(null);
  /** 자동 분석한 게임의 서명된 설정 (질문할 때 서버로 함께 보냄) */
  const [signed, setSigned] = useState<SignedGame | null>(null);
  /** 자동 분석에 실패해 사용자에게 링크를 기다리는 중 */
  const [needLink, setNeedLink] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  /** 예시 질문 버튼 (지금 공지로 답할 수 있는 질문만, 서버가 만들어 줌) */
  const [examples, setExamples] = useState<string[]>([]);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const soundRef = useRef({ users: 0, chimed: -1 });

  // 효과음: 내 말풍선이 새로 올라오면 '뿅', 개미의 답변이 나오기 시작하면 '띠링'
  useEffect(() => {
    const users = messages.filter((m) => m.role === "user").length;
    if (users > soundRef.current.users) setTimeout(sfx.sent, 90);
    soundRef.current.users = users;
    const i = messages.length - 1;
    const last = messages[i];
    if (last?.role === "assistant" && last.content && i > soundRef.current.chimed && messages[i - 1]?.role === "user") {
      soundRef.current.chimed = i;
      sfx.reply();
    }
  }, [messages]);

  // 첫 진입 로딩 화면 → 2초 뒤 이름 입력
  useEffect(() => {
    const t = setTimeout(() => setPhase("name"), SPLASH_MS);
    return () => clearTimeout(t);
  }, []);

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

  const focusInput = () => setTimeout(() => inputRef.current?.focus(), 0);
  const say = (content: string, extra: Partial<Message> = {}) =>
    setMessages((prev) => [...prev, { role: "assistant", content, local: true, ...extra }]);
  const replaceLast = (content: string, extra: Partial<Message> = {}) =>
    setMessages((prev) => [...prev.slice(0, -1), { role: "assistant", content, local: true, ...extra }]);
  /** 지금까지 대화는 화면에만 남기고, 서버로는 보내지 않도록 표시 */
  const archive = (list: Message[]) => list.map((m) => ({ ...m, local: true }));

  function startChat(name: string) {
    setUserName(name);
    storage.set("gamei:name", name);
    setPhase("chat");
    setMessages([
      {
        role: "assistant",
        local: true,
        content: `**${name}** 여행자님, 반가워요! 👋\n\n저는 게임 세계 곳곳의 소식을 안내하는 여행 가이드 **개미**예요. 🧭\n\n오늘은 어느 게임 세계로 떠나 볼까요? **게임 이름**을 알려 주세요. 아래에서 골라도 돼요!`,
      },
    ]);
    focusInput();
  }

  /** 예시 질문 버튼 받아오기 (공지로 답할 수 있는 질문만) */
  function loadExamples(target: { gameId?: string; autoGame?: SignedGame }) {
    setExamples([]);
    fetch("/api/examples", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(target),
    })
      .then((r) => r.json())
      .then((d: { questions?: string[] }) => setExamples(d.questions ?? []))
      .catch(() => setExamples([]));
  }

  /** 게임을 고르고 인사 (이전 대화는 화면에만 남김) */
  function selectGame(next: GameSummary) {
    setGame(next);
    setSigned(null);
    setNeedLink(false);
    loadExamples({ gameId: next.id });
    setMessages((prev) => [
      ...archive(prev),
      { role: "assistant", local: true, content: `${next.emoji} ${greeting.replaceAll("{game}", `**${next.name}**`)}` },
    ]);
    focusInput();
  }

  /** '게임 바꾸기': 채팅 안에서 다시 게임 이름을 물어봄 */
  function resetGame() {
    setGame(null);
    setSigned(null);
    setNeedLink(false);
    setExamples([]);
    setLoading(false);
    setMessages((prev) => [...archive(prev), { role: "assistant", local: true, content: ASK_GAME }]);
    focusInput();
  }

  /** 모르는 게임: 공식 홈페이지를 찾아(또는 사용자가 준 링크로) 바로 분석합니다. */
  async function discover(name: string, url?: string) {
    setLoading(true);
    setMessages((prev) => [
      ...prev,
      { role: "assistant", content: "", local: true, pending: url ? "링크 속 공지를 살펴보는 중" : "공식 홈페이지로 가는 길을 찾는 중" },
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
      loadExamples({ autoGame: data.signed });
      const counts = [
        data.updateCount ? `업데이트 공지 ${data.updateCount}개` : "",
        data.eventCount ? `이벤트 글 ${data.eventCount}개` : "",
      ]
        .filter(Boolean)
        .join("와 ");
      replaceLast(
        `안내 지도 완성! 🗺️ **${data.game.name}** 세계에 도착했어요.\n\n공식 홈페이지에서 최근 ${counts || "공지"}를 읽어 왔어요. 궁금한 업데이트나 이벤트를 물어봐 주세요!`,
      );
    } else {
      setNeedLink(true);
      replaceLast(
        data.reason === "disabled"
          ? `**${name}**은(는) 아직 안내해 드릴 수 없는 세계예요.\n\n관리자에게 알려 두었어요! 공식 홈페이지의 **업데이트 공지 게시판 링크**를 알고 계시면 붙여 주세요.`
          : url
            ? "이 링크로는 길을 찾을 수 없었어요.\n\n**업데이트 공지 게시판 목록**이나 **공지 글 하나**의 링크를 다시 붙여 주시겠어요?"
            : `**${name}** 세계로 가는 길(공식 홈페이지)을 찾지 못했어요.\n\n공식 홈페이지의 **업데이트 공지 게시판 링크**를 붙여 주시면, 그 링크로 바로 안내해 드릴게요!`,
        { alert: true },
      );
    }
    focusInput();
  }

  /** 채팅으로 받은 게임 이름 처리 (said: 말풍선에 보일 원래 문장) */
  function chooseGameByName(raw: string, said = raw) {
    const name = raw.trim();
    setMessages((prev) => [...prev, { role: "user", content: said.trim(), local: true }]);
    setInput("");
    const found = matchGame(name, games);
    if (found) return selectGame(found);
    // 등록되지 않은 게임 → 자동 분석
    setGame({ id: "pending", name, aliases: [], emoji: "🔍", examples: [], auto: true });
    setSigned(null);
    setNeedLink(false);
    say(`**${name}**은(는) 아직 가 보지 못한 세계예요! 🧐\n\n지금 바로 공식 홈페이지를 둘러보고 안내 지도를 만들어 드릴게요.`);
    void discover(name);
  }

  async function ask(question: string) {
    const text = question.trim();
    if (!text || loading) return;

    // 아직 게임을 안 골랐으면 → 입력한 말을 게임 이름으로
    if (!game) return chooseGameByName(text);

    // 다른 세계로 이동: "테일즈런너", "로아로 가자", "마비노기 세계로 갈래" 등
    const travel = detectTravel(text, games, game);
    if (travel) {
      if (travel.here) {
        setMessages((prev) => [...prev, { role: "user", content: text, local: true }]);
        setInput("");
        say(`지금 바로 여기, **${game.name}** 세계에 와 있어요! 📍\n\n궁금한 업데이트나 이벤트를 물어봐 주세요.`);
      } else if (travel.game) {
        setMessages((prev) => [...prev, { role: "user", content: text, local: true }]);
        setInput("");
        selectGame(travel.game);
      } else {
        chooseGameByName(travel.name, text);
      }
      return;
    }

    // 자동 분석 실패 후: 사용자가 준 링크로 다시 분석
    if (needLink || (!signed && game.auto)) {
      setMessages((prev) => [...prev, { role: "user", content: text, local: true }]);
      setInput("");
      const url = text.match(URL_RE)?.[0];
      if (url) void discover(game.name, url);
      else say("공식 홈페이지의 업데이트 공지 링크(https://로 시작하는 주소)를 붙여 주세요! 🔗", { alert: true });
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
      // 진짜 답변일 때만 서버가 기록 id를 줌 → 반응 버튼이 생김
      const logId = res.headers.get("X-Log-Id") ?? undefined;
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let answer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        answer += decoder.decode(value, { stream: true });
        const current = answer;
        setMessages((prev) => [...prev.slice(0, -1), { role: "assistant", content: current, alert: !res.ok, logId }]);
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

  /** 답변에 이모티콘 반응 남기기 (같은 걸 다시 누르면 지우기) */
  function react(index: number, emoji: string) {
    const target = messages[index];
    if (!target?.logId) return;
    const next = target.reaction === emoji ? undefined : emoji;
    setMessages((prev) => prev.map((m, j) => (j === index ? { ...m, reaction: next } : m)));
    if (next) sfx.pop();
    fetch("/api/reaction", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ logId: target.logId, emoji: next ?? null }),
    }).catch(() => {});
  }

  function downloadChat() {
    const date = new Date().toISOString().slice(0, 10);
    const title = game && game.id !== "pending" ? game.name : "게임";
    const body = messages
      .filter((m) => m.content.trim())
      .map((m) => (m.role === "user" ? `**🙋 ${userName}:** ${m.content}` : m.content))
      .join("\n\n---\n\n");
    const md = `# 🧳 개미의 ${title} 세계 여행 노트 (${date})\n\n${body}\n`;
    const url = URL.createObjectURL(new Blob([md], { type: "text/markdown;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `개미_${title}_${date}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (phase === "splash") return <Splash />;
  if (phase === "name") return <NameStep initial={userName} onSubmit={startChat} />;

  const choosing = !game;
  const showExamples = !!game && !loading && !needLink && messages.filter((m) => !m.local).length === 0;

  return (
    <main
      className="mx-auto flex h-dvh w-full max-w-3xl flex-col px-3 sm:px-4"
      // 여행지(게임) 색: 내 말풍선·'검색 중' 글자가 이 색으로 자연스럽게 바뀜
      style={{ "--accent": themeFor(game?.id).accent } as React.CSSProperties}
    >
      {/* 여행지(게임)에 맞춰 바뀌는 배경 */}
      <Backdrop gameId={game?.id} />
      <header className="mt-2 flex items-center gap-2 rounded-3xl border border-white/80 bg-white/80 px-3 py-2 shadow-sm backdrop-blur dark:border-white/10 dark:bg-white/5">
        <Mascot size={44} />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-sky-600 dark:text-sky-300">
            여행 가이드 개미 <span className="font-normal text-sky-500/80">· {userName} 여행자님 안내 중</span>
          </p>
          <h1 className="truncate text-lg font-bold text-slate-800 dark:text-slate-100">
            {game ? `📍 ${game.name} 세계` : "어디로 떠나 볼까요?"}
          </h1>
        </div>
        <button
          onClick={downloadChat}
          disabled={!messages.some((m) => m.role === "user")}
          className="rounded-full border border-sky-200 bg-white/90 px-3 py-1.5 text-sm text-sky-700 transition hover:bg-sky-50 disabled:opacity-40 dark:border-sky-800 dark:bg-white/5 dark:text-sky-200"
          title="대화를 마크다운 파일로 저장"
        >
          💾 <span className="hidden sm:inline">정리본 저장</span>
        </button>
        {game && (
          <button onClick={resetGame} className={`rounded-full px-3 py-1.5 text-sm font-medium text-white transition ${NAVY}`}>
            🧳 <span className="hidden sm:inline">다른 세계로</span>
          </button>
        )}
        <a
          href="/admin"
          title="관리자 페이지"
          className="rounded-full border border-sky-200 bg-white/90 px-2.5 py-1.5 text-sm transition hover:bg-sky-50 dark:border-sky-800 dark:bg-white/5"
        >
          🔐
        </a>
      </header>

      <div ref={listRef} className="flex-1 space-y-4 overflow-y-auto py-4" aria-live="polite">
        {messages.map((m, i) =>
          m.role === "user" ? (
            <div key={i} className="flex justify-end">
              <div className="font-reading max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-[var(--accent)] px-4 py-2.5 text-white shadow-sm transition-colors duration-700">
                {m.content}
              </div>
            </div>
          ) : (
            <div key={i} className={`group/msg flex items-end gap-2 ${m.reaction ? "pb-3" : ""}`}>
              <div className="mb-auto mt-1 shrink-0">
                <Mascot size={36} round />
              </div>
              <div
                className={
                  "font-reading relative " +
                  (m.alert
                    ? "max-w-[80%] rounded-2xl rounded-tl-md border-2 border-amber-300 bg-amber-50 px-4 py-3 text-amber-950 shadow-md dark:border-amber-500/60 dark:bg-amber-950/40 dark:text-amber-100"
                    : "max-w-[80%] rounded-2xl rounded-tl-md border border-sky-100 bg-white/95 px-4 py-3 text-slate-800 shadow-sm dark:border-white/10 dark:bg-[#15223a]/95 dark:text-slate-100")
                }
              >
                {/* 남긴 반응: 말풍선 오른쪽 아래 모서리에 붙은 작은 배지 */}
                {m.reaction && (
                  <button
                    onClick={() => react(i, m.reaction!)}
                    title="반응 지우기"
                    className="reaction-badge absolute -bottom-3 right-3 rounded-full border border-white bg-white px-1.5 py-0.5 text-sm leading-none shadow-md dark:border-white/10 dark:bg-[#15223a]"
                  >
                    {m.reaction}
                  </button>
                )}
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
              {/* 개미의 답변 오른쪽: 이모티콘 반응 남기기 */}
              {m.logId && m.content && !(loading && i === messages.length - 1) && (
                <ReactionPicker current={m.reaction} onPick={(emoji) => react(i, emoji)} />
              )}
            </div>
          ),
        )}

        {/* 게임을 고르는 중이면 지원 게임 버튼 */}
        {choosing && !loading && (
          <div className="flex flex-wrap gap-2 pl-11">
            {games.map((g) => (
              <Chip key={g.id} onClick={() => chooseGameByName(g.name)}>
                {g.emoji} {g.name}
              </Chip>
            ))}
          </div>
        )}

        {showExamples && examples.length > 0 && (
          <div className="flex flex-wrap gap-2 pl-11">
            {examples.map((ex) => (
              <Chip key={ex} onClick={() => ask(ex)}>
                {ex}
              </Chip>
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
        placeholder={
          choosing
            ? "게임 이름을 입력해 주세요"
            : needLink
              ? "공지 링크를 붙여 주세요 (https://…)"
              : "무엇이 궁금하세요?"
        }
      />
    </main>
  );
}

/** 게임 세계별 배경: 게임을 바꾸면 새 패턴이 부드럽게 겹쳐 나타납니다 */
function Backdrop({ gameId }: { gameId?: string }) {
  const theme = themeFor(gameId);
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 -z-10 bg-[var(--theme-base)] transition-colors duration-700 dark:bg-[#0e1726]"
      style={{ "--theme-base": theme.base } as React.CSSProperties}
    >
      <div
        key={theme.id}
        className="theme-fade absolute inset-0 dark:opacity-20"
        style={{
          backgroundImage: `radial-gradient(circle at 12% 0%, ${theme.glow[0]}, transparent 42%), radial-gradient(circle at 92% 8%, ${theme.glow[1]}, transparent 38%), ${theme.pattern}`,
          backgroundSize: "auto, auto, 240px 240px",
        }}
      />
    </div>
  );
}

/**
 * 답변 오른쪽의 반응 버튼: 누르면 이모티콘 고르기 창이 위로 열림
 * (컴퓨터에서는 말풍선에 마우스를 올렸을 때 또렷해지고, 휴대폰에서는 항상 보임)
 */
function ReactionPicker({ current, onPick }: { current?: string; onPick: (emoji: string) => void }) {
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  // 바깥을 누르거나 Esc를 누르면 닫기
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={boxRef} className="relative mb-1 shrink-0">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-label="반응 남기기"
        aria-expanded={open}
        title="반응 남기기"
        className={`flex h-8 w-8 items-center justify-center rounded-full border border-white/80 bg-white/85 text-base shadow-sm transition hover:scale-110 dark:border-white/10 dark:bg-white/10 ${
          open ? "opacity-100" : "opacity-70 sm:opacity-0 sm:group-hover/msg:opacity-100 sm:focus-visible:opacity-100"
        }`}
      >
        🙂
      </button>
      {open && (
        <div
          role="menu"
          className="reaction-pop absolute bottom-10 right-0 z-20 flex gap-1 rounded-full border border-white/80 bg-white px-2 py-1.5 shadow-lg dark:border-white/10 dark:bg-[#15223a]"
        >
          {REACTIONS.map((emoji) => (
            <button
              key={emoji}
              role="menuitemradio"
              aria-checked={current === emoji}
              onClick={() => {
                onPick(emoji);
                setOpen(false);
              }}
              className={`h-9 w-9 rounded-full text-xl transition hover:scale-125 ${current === emoji ? "bg-sky-100 dark:bg-white/15" : "hover:bg-sky-50 dark:hover:bg-white/10"}`}
            >
              {emoji}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Chip({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="rounded-full border border-sky-200 bg-white/90 px-3 py-1.5 text-sm text-sky-800 shadow-sm transition hover:-translate-y-0.5 hover:bg-sky-50 dark:border-sky-800 dark:bg-white/5 dark:text-sky-200"
    >
      {children}
    </button>
  );
}

/** 마스코트 '개미' */
function Mascot({ size, round = false }: { size: number; round?: boolean }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- 작은 정적 이미지라 그대로 사용
    <img
      // 채팅 프로필(동그라미)은 눈·입만 크게 보이는 얼굴 클로즈업
      src={round ? "/mascot-face.png" : size <= 96 ? "/mascot-192.png" : "/mascot.png"}
      alt="개미"
      width={size}
      height={size}
      className={
        round
          ? "rounded-full border-2 border-white object-cover shadow-sm dark:border-white/20"
          : "object-contain drop-shadow-sm"
      }
      style={{ width: size, height: size }}
    />
  );
}

/** 답변 속 공지 이미지: 누르면 원본을 새 탭으로, 못 불러오면 조용히 숨김 */
const markdownComponents: Components = {
  img: ({ src, alt }) => {
    // 외부 공지 이미지(https) 또는 서버가 요점만 잘라 준 이미지(/api/img)만 표시
    if (typeof src !== "string" || !(src.startsWith("https://") || src.startsWith("/api/img?"))) return null;
    return (
      <a href={src} target="_blank" rel="noreferrer" className="notice-img" title="크게 보기">
        {/* eslint-disable-next-line @next/next/no-img-element -- 공식 홈페이지 외부 이미지라 next/image 최적화 대상이 아님 */}
        <img
          src={src}
          alt={alt || "공지 이미지"}
          loading="lazy"
          referrerPolicy="no-referrer"
          onLoad={(e) => {
            // 세로로 아주 긴 이미지는 윗부분만 보여 주고, 눌러서 전체 보기
            const img = e.currentTarget;
            if (img.naturalHeight > img.naturalWidth * 1.8) img.parentElement?.classList.add("tall");
          }}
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

function Thinking({ label = "현지 공지를 살펴보는 중" }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 text-sm font-medium text-[var(--accent)] transition-colors duration-700 dark:text-sky-300">
      {label}
      <span className="flex gap-0.5">
        <span className="dot h-1.5 w-1.5 rounded-full bg-[var(--accent)] dark:bg-sky-300" />
        <span className="dot h-1.5 w-1.5 rounded-full bg-[var(--accent)] dark:bg-sky-300" />
        <span className="dot h-1.5 w-1.5 rounded-full bg-[var(--accent)] dark:bg-sky-300" />
      </span>
    </div>
  );
}

/** 첫 진입 로딩 화면: 캐릭터가 '뿅!' 하고 커지며 나타난 뒤 둥둥, 아래에 서비스 소개 */
function Splash() {
  // 캐릭터가 나타나는 순간 '뽁!' (브라우저가 소리를 막으면 조용히 넘어감)
  useEffect(() => {
    const t = setTimeout(sfx.pop, 120);
    return () => clearTimeout(t);
  }, []);
  return (
    <main
      className="flex min-h-dvh flex-col items-center justify-center px-4 pb-[clamp(110px,22vh,220px)] text-center"
      aria-label="개미 로딩 중"
    >
      {/* 아래 뭉게구름 위에 흰 글자가 얹히지 않게, 내용을 살짝 위로 올려 하늘 위에 둠 (pb) */}
      <SkyScene />
      <div className="mascot-pop">
        <div className="mascot-float">
          <Mascot size={200} />
        </div>
      </div>
      {/* 영문 이름이 메인, 한글 이름은 작게 */}
      <h1 className="splash-text mt-4 text-5xl font-black tracking-tight text-[#2b3990] dark:text-sky-100">
        gamei <span className="align-middle text-2xl font-bold text-[#1f5fbf] dark:text-sky-300">개미</span>
      </h1>
      <p className="splash-text mt-3 text-lg font-medium text-white">
        게임 세계의 업데이트 소식을
        <br className="sm:hidden" /> 안내하는 여행 가이드
      </p>
      <div className="splash-text mt-8 h-1.5 w-40 overflow-hidden rounded-full bg-white/70 dark:bg-white/10">
        <div className="splash-bar h-full rounded-full bg-sky-400" />
      </div>
    </main>
  );
}

const inputClass =
  "min-w-0 flex-1 rounded-2xl border border-sky-200 bg-white/95 px-4 py-3 shadow-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200 dark:border-white/10 dark:bg-white/5 dark:focus:ring-sky-900";

function NameStep({ initial, onSubmit }: { initial: string; onSubmit: (name: string) => void }) {
  const [name, setName] = useState(initial);
  // 저장된 이름이 나중에 읽혀 오면 입력칸에도 반영
  const [seen, setSeen] = useState(initial);
  if (initial !== seen) {
    setSeen(initial);
    if (!name) setName(initial);
  }
  return (
    <>
      {/* 배경은 화면 밖에 둬야 등장 효과(transform) 때문에 가운데만 덮이는 일이 없어요 */}
      <SkyScene />
    {/* 로딩 화면과 같은 높이에 오도록 똑같이 아래 여백(pb)을 줘서 살짝 위로 올림 → 넘어갈 때 자연스럽게 이어짐 */}
    <main className="fade-in mx-auto flex min-h-dvh w-full max-w-xl flex-col items-center justify-center px-4 pt-10 pb-[calc(clamp(110px,22vh,220px)+32px)] text-center">
      <div className="w-full rounded-[2rem] border border-white/80 bg-white/80 px-6 py-8 shadow-xl shadow-sky-200/60 backdrop-blur dark:border-white/10 dark:bg-white/5 dark:shadow-none">
        <div className="mascot-float flex justify-center">
          <Mascot size={150} />
        </div>
        <h1 className="mt-3 text-2xl font-bold text-[#2b3990] dark:text-sky-100">여행자님의 이름을 알려주세요!</h1>
        <form
          className="mt-6 flex w-full gap-2"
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
            placeholder="여행자 이름(닉네임)"
            aria-label="이름"
            className={`font-reading ${inputClass}`}
          />
          <button className={`rounded-2xl px-5 font-semibold text-white shadow-sm transition ${NAVY}`}>출발! ✈️</button>
        </form>
        <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">서비스 개선을 위해 이름, 질문, 질문한 게임과 시간이 기록돼요.</p>
      </div>
    </main>
      {/* 관리자 버튼도 등장 효과(transform) 바깥에 둬야 화면 오른쪽 아래에 고정돼요 */}
      <a
        href="/admin"
        className="fixed bottom-4 right-4 z-10 flex items-center gap-1.5 rounded-full border border-sky-200 bg-white/90 px-3.5 py-2 text-sm font-medium text-sky-800 shadow-md backdrop-blur transition hover:-translate-y-0.5 hover:bg-sky-50 dark:border-white/10 dark:bg-[#15223a]/90 dark:text-sky-200"
      >
        🔐 관리자
      </a>
    </>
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

  /** 보내기 (버튼·엔터 공통): '톡' 소리 후 전송 */
  const send = () => {
    if (disabled || !value.trim()) return;
    sfx.click();
    onSend();
  };

  return (
    <form
      className="mb-3 mt-2 flex items-end gap-2 rounded-3xl border border-sky-200 bg-white/95 p-2 shadow-lg shadow-sky-200/50 dark:border-white/10 dark:bg-[#15223a]/95 dark:shadow-none"
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      {voiceSupported && (
        <button
          type="button"
          onClick={toggleVoice}
          className={`h-10 w-10 shrink-0 rounded-full text-lg transition ${
            listening ? "animate-pulse bg-rose-500 text-white" : "bg-sky-50 hover:bg-sky-100 dark:bg-white/10"
          }`}
          title={listening ? "듣는 중… (누르면 멈춤)" : "음성으로 입력하기"}
          aria-label="음성으로 입력하기"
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
            send();
          }
        }}
        placeholder={listening ? "듣고 있어요… 말씀해 주세요 🎧" : placeholder}
        className="font-reading max-h-32 min-h-10 flex-1 resize-none bg-transparent px-2 py-2 outline-none"
      />
      <button
        type="submit"
        disabled={disabled || !value.trim()}
        className={`h-10 shrink-0 rounded-full px-4 font-semibold text-white transition disabled:opacity-40 ${NAVY}`}
      >
        보내기
      </button>
    </form>
  );
}
