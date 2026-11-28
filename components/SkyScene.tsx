/**
 * 첫 화면·이름 입력 화면 전용 배경: 푸른 하늘 + 아래쪽 뭉게구름 + 떠다니는 구름
 * 전체 컨셉(무테·단색·플랫)에 맞춰 테두리·그라데이션·질감 없이 단색 도형만 씁니다.
 * - 아래 구름은 두 겹(뒤: 연한 하늘색, 앞: 흰색)으로 깊이감만 살짝
 * - 떠다니는 구름은 천천히 좌우로 흔들림 (움직임 줄이기 설정이면 멈춤)
 */

/** 동그라미 몇 개 + 납작한 바닥으로 만든 단색 구름 (가로 120 × 세로 60 기준) */
function Cloud({ face = false }: { face?: boolean }) {
  return (
    <svg viewBox="0 0 120 60" className="h-auto w-full" aria-hidden>
      <g className="fill-[var(--sky-cloud)]">
        <circle cx="34" cy="36" r="20" />
        <circle cx="60" cy="26" r="24" />
        <circle cx="88" cy="36" r="18" />
        <rect x="14" y="34" width="92" height="22" rx="11" />
      </g>
      {face && (
        // 개미처럼 콩눈 + 작은 웃는 입, 연분홍 볼
        <g>
          <circle cx="47" cy="38" r="3.2" fill="#ffc9d6" opacity="0.9" />
          <circle cx="75" cy="38" r="3.2" fill="#ffc9d6" opacity="0.9" />
          <circle cx="52" cy="33" r="2.2" fill="#2b3a55" />
          <circle cx="70" cy="33" r="2.2" fill="#2b3a55" />
          <path d="M57 37.5 Q61 41 65 37.5" stroke="#2b3a55" strokeWidth="1.8" strokeLinecap="round" fill="none" />
        </g>
      )}
    </svg>
  );
}

/** 작은 장식(별·하트·점) — 흰 단색 */
const STAR = "M12 2 L14.9 8.3 L21.8 9.1 L16.7 13.8 L18.1 20.6 L12 17.2 L5.9 20.6 L7.3 13.8 L2.2 9.1 L9.1 8.3 Z";
const HEART =
  "M12 21 C6 16.5 2 13 2 8.5 C2 5.4 4.4 3 7.3 3 C9.2 3 10.9 4 12 5.6 C13.1 4 14.8 3 16.7 3 C19.6 3 22 5.4 22 8.5 C22 13 18 16.5 12 21 z";

const sparkles: { d?: string; top: string; left: string; size: number }[] = [
  { d: STAR, top: "9%", left: "62%", size: 18 },
  { d: HEART, top: "16%", left: "30%", size: 16 },
  { d: STAR, top: "41%", left: "70%", size: 14 },
  { d: HEART, top: "37%", left: "84%", size: 16 },
  { d: STAR, top: "52%", left: "12%", size: 16 },
  { d: HEART, top: "57%", left: "33%", size: 14 },
  { top: "11%", left: "31%", size: 5 },
  { top: "12%", left: "76%", size: 5 },
  { top: "34%", left: "6%", size: 5 },
  { top: "35%", left: "57%", size: 5 },
  { top: "48%", left: "92%", size: 5 },
  { top: "62%", left: "60%", size: 5 },
];

/** 떠다니는 구름: 위치(%)·너비·흔들림 속도 */
const floating = [
  { top: "4%", left: "-6%", width: "clamp(140px, 26vw, 360px)", drift: "sky-drift-a", face: false },
  { top: "3%", left: "72%", width: "clamp(110px, 18vw, 260px)", drift: "sky-drift-b", face: false },
  { top: "19%", left: "54%", width: "clamp(120px, 20vw, 280px)", drift: "sky-drift-c", face: true },
  { top: "30%", left: "6%", width: "clamp(120px, 21vw, 300px)", drift: "sky-drift-b", face: false },
  { top: "46%", left: "48%", width: "clamp(130px, 23vw, 320px)", drift: "sky-drift-a", face: false },
  { top: "42%", left: "82%", width: "clamp(110px, 17vw, 240px)", drift: "sky-drift-c", face: false },
];

export default function SkyScene() {
  return (
    <div aria-hidden className="sky-scene pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-[var(--sky-bg)]">
      {/* 반짝이는 작은 장식 */}
      {sparkles.map((s, i) => (
        <svg
          key={i}
          viewBox="0 0 24 24"
          className="absolute fill-white opacity-80 dark:opacity-40"
          style={{ top: s.top, left: s.left, width: s.size, height: s.size }}
        >
          {s.d ? <path d={s.d} /> : <circle cx="12" cy="12" r="12" />}
        </svg>
      ))}

      {/* 떠다니는 구름 */}
      {floating.map((c, i) => (
        <div key={i} className={`absolute ${c.drift}`} style={{ top: c.top, left: c.left, width: c.width }}>
          <Cloud face={c.face} />
        </div>
      ))}

      {/* 화면 아래 뭉게구름 (뒤: 연한 하늘색, 앞: 흰색) */}
      <svg
        viewBox="0 0 1200 360"
        preserveAspectRatio="xMidYMax slice"
        className="absolute inset-x-0 bottom-0 h-[38vh] min-h-[220px] w-full"
      >
        <g className="fill-[var(--sky-back)]">
          <circle cx="40" cy="200" r="120" />
          <circle cx="230" cy="160" r="130" />
          <circle cx="430" cy="210" r="115" />
          <circle cx="620" cy="150" r="140" />
          <circle cx="830" cy="200" r="120" />
          <circle cx="1010" cy="150" r="135" />
          <circle cx="1190" cy="200" r="120" />
          <rect x="0" y="200" width="1200" height="160" />
        </g>
        <g className="fill-[var(--sky-cloud)]">
          <circle cx="-10" cy="290" r="110" />
          <circle cx="150" cy="260" r="100" />
          <circle cx="330" cy="290" r="120" />
          <circle cx="520" cy="250" r="105" />
          <circle cx="700" cy="295" r="115" />
          <circle cx="880" cy="255" r="110" />
          <circle cx="1060" cy="290" r="115" />
          <circle cx="1220" cy="260" r="100" />
          <rect x="0" y="290" width="1200" height="70" />
        </g>
      </svg>
    </div>
  );
}
