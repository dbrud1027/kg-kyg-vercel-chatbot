/**
 * 첫 화면·이름 입력 화면 전용 배경: 푸른 하늘 + 아래쪽 뭉게구름 + 떠다니는 구름
 * 전체 컨셉(무테·단색·플랫)에 맞춰 테두리·그라데이션·질감 없이 단색 도형만 씁니다.
 * - 아래 구름은 두 겹(뒤: 연한 하늘색, 앞: 흰색)으로 깊이감만 살짝
 * - 떠다니는 구름은 천천히 좌우로 흔들림 (움직임 줄이기 설정이면 멈춤), 표정 없는 단색 구름
 */

/** 동그라미 몇 개 + 납작한 바닥으로 만든 단색 구름 (가로 120 × 세로 60 기준) */
function Cloud() {
  return (
    <svg viewBox="0 0 120 60" className="h-auto w-full" aria-hidden>
      <g className="fill-[var(--sky-cloud)]">
        <circle cx="34" cy="36" r="20" />
        <circle cx="60" cy="26" r="24" />
        <circle cx="88" cy="36" r="18" />
        <rect x="14" y="34" width="92" height="22" rx="11" />
      </g>
    </svg>
  );
}

/** 작은 장식(별·하트·점) — 흰 단색 */
const STAR = "M12 2 L14.9 8.3 L21.8 9.1 L16.7 13.8 L18.1 20.6 L12 17.2 L5.9 20.6 L7.3 13.8 L2.2 9.1 L9.1 8.3 Z";
const HEART =
  "M12 21 C6 16.5 2 13 2 8.5 C2 5.4 4.4 3 7.3 3 C9.2 3 10.9 4 12 5.6 C13.1 4 14.8 3 16.7 3 C19.6 3 22 5.4 22 8.5 C22 13 18 16.5 12 21 z";

const sparkles: { d?: string; top: string; left: string; size: number }[] = [
  // 가운데 글자 영역을 피해 위쪽·좌우 가장자리에만
  { d: STAR, top: "8%", left: "62%", size: 18 },
  { d: HEART, top: "17%", left: "13%", size: 16 },
  { d: STAR, top: "61%", left: "77%", size: 14 },
  { d: HEART, top: "37%", left: "90%", size: 16 },
  { d: STAR, top: "53%", left: "10%", size: 16 },
  { d: HEART, top: "63%", left: "16%", size: 14 },
  { top: "9%", left: "36%", size: 5 },
  { top: "14%", left: "72%", size: 5 },
  { top: "32%", left: "5%", size: 5 },
  { top: "21%", left: "93%", size: 5 },
  { top: "50%", left: "94%", size: 5 },
  { top: "66%", left: "88%", size: 5 },
];

/**
 * 떠다니는 구름: 위치(%)·너비·흔들림 속도
 * 가운데(캐릭터·글자가 놓이는 곳)는 비워 두고, 화면 위쪽과 좌우 가장자리에만 띄워요.
 * 좁은 화면(휴대폰)에서는 글자가 화면 폭을 거의 다 쓰니까 옆 구름은 숨기고 위쪽 구름만 남겨요.
 */
const floating = [
  { top: "3%", left: "-7%", width: "clamp(140px, 24vw, 340px)", drift: "sky-drift-a", only: "" },
  { top: "2%", left: "76%", width: "clamp(110px, 17vw, 250px)", drift: "sky-drift-b", only: "" },
  { top: "26%", left: "85%", width: "clamp(110px, 16vw, 240px)", drift: "sky-drift-c", only: "hidden sm:block" },
  { top: "38%", left: "-9%", width: "clamp(120px, 19vw, 280px)", drift: "sky-drift-b", only: "hidden sm:block" },
  { top: "54%", left: "88%", width: "clamp(100px, 14vw, 220px)", drift: "sky-drift-a", only: "hidden sm:block" },
  // 넓은 화면에서만: 가운데와 양옆 구름 사이 빈 하늘을 채움 (좁은 화면에서는 글자와 겹치니 숨김)
  { top: "31%", left: "13%", width: "clamp(150px, 13vw, 270px)", drift: "sky-drift-c", only: "hidden xl:block" },
  { top: "45%", left: "73%", width: "clamp(120px, 10vw, 200px)", drift: "sky-drift-b", only: "hidden xl:block" },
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
        <div key={i} className={`absolute ${c.drift} ${c.only}`} style={{ top: c.top, left: c.left, width: c.width }}>
          <Cloud />
        </div>
      ))}

      {/*
        화면 아래 뭉게구름 (뒤: 연한 하늘색, 앞: 흰색)
        높이를 고정한 구름 띠를 옆으로 이어 붙여서, 화면이 아무리 넓어도 구름 윗부분이 잘려 직선이 생기지 않아요.
      */}
      <div className="absolute inset-x-0 bottom-0 h-[clamp(200px,34vh,320px)] dark:hidden" style={bankStyle(BANK_LIGHT)} />
      <div className="absolute inset-x-0 bottom-0 hidden h-[clamp(200px,34vh,320px)] dark:block" style={bankStyle(BANK_DARK)} />
    </div>
  );
}

/**
 * 이어 붙이는 구름 띠 한 칸 (가로 600 × 세로 300)
 * 왼쪽 끝과 오른쪽 끝의 동그라미를 똑같이 맞춰 두어서 옆으로 이어도 이음새가 보이지 않아요.
 */
function bankTile(back: string, front: string): string {
  const backCircles: [number, number, number][] = [
    [0, 150, 100],
    [150, 130, 120],
    [300, 150, 100],
    [450, 130, 120],
    [600, 150, 100],
  ];
  const frontCircles: [number, number, number][] = [
    [-75, 215, 110],
    [75, 222, 95],
    [225, 215, 110],
    [375, 222, 95],
    [525, 215, 110],
    [675, 222, 95],
  ];
  const c = ([x, y, r]: [number, number, number]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="300" viewBox="0 0 600 300">` +
    `<g fill="${back}">${backCircles.map(c).join("")}<rect x="0" y="150" width="600" height="150"/></g>` +
    `<g fill="${front}">${frontCircles.map(c).join("")}<rect x="0" y="222" width="600" height="78"/></g>` +
    `</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

const BANK_LIGHT = bankTile("#dcefff", "#ffffff");
const BANK_DARK = bankTile("#22385a", "#2f4870");

const bankStyle = (tile: string): React.CSSProperties => ({
  backgroundImage: tile,
  backgroundRepeat: "repeat-x",
  backgroundSize: "auto 100%",
  backgroundPosition: "center bottom",
});
