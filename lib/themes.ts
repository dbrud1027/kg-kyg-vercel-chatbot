/**
 * 게임 세계별 배경 테마 (여행 가이드 '개미' 컨셉)
 * - 게임을 고르면 그 세계에 어울리는 색과 패턴으로 배경이 바뀝니다.
 * - 패턴은 테두리·그라데이션 없는 단색 픽토그램만 씁니다. (240px 타일에 6~7개)
 * - 아이콘은 모두 24x24 크기 기준으로 그리고, 위치·크기·회전만 바꿔 배치합니다.
 */

type Icon = { d: string; evenodd?: boolean };

// ---------- 단색 픽토그램 (24x24) ----------
const I = {
  cloud: { d: "M4 18 h16 a4 4 0 0 0 -1 -7.9 a5.5 5.5 0 0 0 -10.5 -2 a4.5 4.5 0 0 0 -4.5 9.9 z" },
  flag: { d: "M5 2 h2 v20 h-2 z M7 3 L19 8 L7 13 z" },
  heart: { d: "M12 21 C6 16.5 2 13 2 8.5 C2 5.4 4.4 3 7.3 3 C9.2 3 10.9 4 12 5.6 C13.1 4 14.8 3 16.7 3 C19.6 3 22 5.4 22 8.5 C22 13 18 16.5 12 21 z" },
  maple: {
    d: "M12 1 L13.6 5.6 L16.7 3.9 L16 8.3 L20.4 7.6 L18.3 11.1 L22.5 12.6 L18 14.3 L19.1 18.1 L13.7 16.7 L12.9 20.4 L12.9 23 L11.1 23 L11.1 20.4 L10.3 16.7 L4.9 18.1 L6 14.3 L1.5 12.6 L5.7 11.1 L3.6 7.6 L8 8.3 L7.3 3.9 L10.4 5.6 Z",
  },
  mushroom: { d: "M2 12 C2 6 6.5 3 12 3 C17.5 3 22 6 22 12 Z M8.5 13 h7 v6 c0 1.8 -1.6 3 -3.5 3 c-1.9 0 -3.5 -1.2 -3.5 -3 z" },
  star: { d: "M12 2 L14.9 8.3 L21.8 9.1 L16.7 13.8 L18.1 20.6 L12 17.2 L5.9 20.6 L7.3 13.8 L2.2 9.1 L9.1 8.3 Z" },
  book: { d: "M1 5 C5 3 9 3.5 11.2 5.5 V21 C9 19.4 5 19 1 20.5 Z M23 5 C19 3 15 3.5 12.8 5.5 V21 C15 19.4 19 19 23 20.5 Z" },
  crown: { d: "M2 19 L3.2 7 L8.5 11.5 L12 4 L15.5 11.5 L20.8 7 L22 19 Z" },
  shield: { d: "M12 1.5 L21 5 V11 C21 17 17.2 20.8 12 22.5 C6.8 20.8 3 17 3 11 V5 Z" },
  sword: { d: "M11 1 h2 l0.6 13 h-3.2 z M6 14.5 h12 v2.2 h-12 z M10.8 16.7 h2.4 v4.3 h-2.4 z M12 21 a1.6 1.6 0 1 1 0 3.2 a1.6 1.6 0 1 1 0 -3.2 z" },
  gem: { d: "M6 3 H18 L23 9.5 L12 22 L1 9.5 Z" },
  diamond: { d: "M12 1 L21 12 L12 23 L3 12 Z" },
  target: {
    d: "M2 12 a10 10 0 1 0 20 0 a10 10 0 1 0 -20 0 Z M6 12 a6 6 0 1 0 12 0 a6 6 0 1 0 -12 0 Z M9.5 12 a2.5 2.5 0 1 0 5 0 a2.5 2.5 0 1 0 -5 0 Z",
    evenodd: true,
  },
  triangle: { d: "M12 2.5 L22.5 21 H1.5 Z" },
  compass: { d: "M12 0.5 L14.6 9.4 L23.5 12 L14.6 14.6 L12 23.5 L9.4 14.6 L0.5 12 L9.4 9.4 Z" },
  sailboat: { d: "M11 1.5 V15 H3 Z M12.8 4.5 L20 15 H12.8 Z M1.5 16.8 H22.5 L19.5 21.5 H4.5 Z" },
  moon: { d: "M14 2 A10 10 0 1 0 22 17 A8 8 0 1 1 14 2 Z" },
  potion: { d: "M9 1.5 h6 v2.5 h-1.3 v4.2 l5.3 5.8 c2.2 3.8 0.2 8.5 -4.2 8.5 h-5.6 c-4.4 0 -6.4 -4.7 -4.2 -8.5 l5.3 -5.8 V4 H9 z" },
  ball: {
    d: "M2 12 a10 10 0 1 0 20 0 a10 10 0 1 0 -20 0 Z M12 7.6 L16.2 10.6 L14.6 15.5 H9.4 L7.8 10.6 Z",
    evenodd: true,
  },
  trophy: { d: "M6 2 h12 v5 c0 4.8 -2.6 7.6 -6 8 c-3.4 -0.4 -6 -3.2 -6 -8 z M2 3.5 h3 v2 h-1.2 c0.2 2.2 1.3 3.6 2.6 4.3 l-0.8 1.7 c-2.2 -1.1 -3.6 -3.4 -3.6 -6.5 z M22 3.5 h-3 v2 h1.2 c-0.2 2.2 -1.3 3.6 -2.6 4.3 l0.8 1.7 c2.2 -1.1 3.6 -3.4 3.6 -6.5 z M10.8 15 h2.4 v4 h3.3 v3 h-9 v-3 h3.3 z" },
  map: { d: "M2 4.5 L8 2.5 L16 5 L22 3 V19.5 L16 21.5 L8 19 L2 21 Z" },
  pin: { d: "M12 1 C7.6 1 4 4.4 4 8.8 C4 14.6 12 23 12 23 C12 23 20 14.6 20 8.8 C20 4.4 16.4 1 12 1 Z M12 5.5 a3.3 3.3 0 1 0 0.01 0 Z", evenodd: true },
} satisfies Record<string, Icon>;

type Place = [icon: Icon, x: number, y: number, size: number, color: string, rotate?: number];

/** 아이콘 하나를 x,y(중심)에 size(px) 크기로 */
function place([icon, x, y, size, color, rotate = 0]: Place): string {
  const s = size / 24;
  return `<path transform="translate(${x - size / 2} ${y - size / 2}) rotate(${rotate} ${size / 2} ${size / 2}) scale(${s})" d="${icon.d}" fill="${color}"${icon.evenodd ? ' fill-rule="evenodd"' : ""}/>`;
}

function toPattern(places: Place[]): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 240 240">${places.map(place).join("")}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

export type Theme = {
  id: string;
  /** 바탕색 */
  base: string;
  /** 은은한 빛(그라데이션) 두 개 */
  glow: [string, string];
  pattern: string;
};

/** 같은 배치(구도)에 아이콘·색만 바꿔 끼워 테마마다 비슷한 밀도를 유지 */
function layout(big: Icon, mid: Icon, small: Icon, main: string, soft: string, extra?: Icon): Place[] {
  return [
    [big, 46, 46, 44, main, -12],
    [mid, 176, 62, 34, soft, 10],
    [small, 112, 128, 26, main, 0],
    [big, 190, 182, 36, soft, 14],
    [mid, 52, 186, 30, main, -8],
    [extra ?? small, 214, 120, 20, soft, 0],
    [small, 118, 222, 18, soft, 20],
  ];
}

export const THEMES: Record<string, Theme> = {
  // 기본: 하늘 여행 (게임을 고르기 전)
  default: {
    id: "default",
    base: "#eaf6ff",
    glow: ["rgb(186 230 253 / 0.7)", "rgb(191 219 254 / 0.6)"],
    pattern: toPattern(layout(I.cloud, I.flag, I.heart, "#ffffff", "#bfe3ff", I.heart)),
  },
  maplestory: {
    id: "maplestory",
    base: "#fff3e6",
    glow: ["rgb(253 186 116 / 0.55)", "rgb(254 215 170 / 0.6)"],
    pattern: toPattern(layout(I.maple, I.mushroom, I.maple, "#fbb46e", "#fdd3a5")),
  },
  talesrunner: {
    id: "talesrunner",
    base: "#fdf0fa",
    glow: ["rgb(244 168 216 / 0.5)", "rgb(221 190 255 / 0.5)"],
    pattern: toPattern(layout(I.book, I.crown, I.star, "#f1a9d8", "#e4c7f7")),
  },
  leagueoflegends: {
    id: "leagueoflegends",
    base: "#f3f1ea",
    glow: ["rgb(214 190 130 / 0.45)", "rgb(160 196 230 / 0.45)"],
    pattern: toPattern(layout(I.shield, I.sword, I.gem, "#d8c18c", "#a9c6e4")),
  },
  valorant: {
    id: "valorant",
    base: "#fff0f0",
    glow: ["rgb(255 140 140 / 0.45)", "rgb(255 190 190 / 0.5)"],
    pattern: toPattern(layout(I.diamond, I.target, I.triangle, "#ff9a9a", "#ffc6c6")),
  },
  lostark: {
    id: "lostark",
    base: "#eef0fa",
    glow: ["rgb(150 160 220 / 0.45)", "rgb(220 200 140 / 0.4)"],
    pattern: toPattern(layout(I.compass, I.sailboat, I.moon, "#a5afe0", "#e1cf96")),
  },
  dnf: {
    id: "dnf",
    base: "#fbeff0",
    glow: ["rgb(214 130 130 / 0.4)", "rgb(200 190 200 / 0.45)"],
    pattern: toPattern(layout(I.sword, I.shield, I.potion, "#dba2a2", "#cbc1cb")),
  },
  fconline: {
    id: "fconline",
    base: "#eef8ee",
    glow: ["rgb(134 205 140 / 0.45)", "rgb(190 230 180 / 0.5)"],
    pattern: toPattern(layout(I.ball, I.trophy, I.star, "#9fd5a6", "#c9e8b8")),
  },
  // 자동 분석·관리자가 추가한 게임: 지도와 나침반
  explorer: {
    id: "explorer",
    base: "#f2f5f0",
    glow: ["rgb(170 200 170 / 0.4)", "rgb(210 200 160 / 0.4)"],
    pattern: toPattern(layout(I.map, I.compass, I.pin, "#b9cbb5", "#dcd2ae")),
  },
};

/** 게임에 맞는 테마 (학습된 게임이 아니면 '탐험' 테마, 게임을 아직 안 골랐으면 기본) */
export function themeFor(gameId: string | null | undefined): Theme {
  if (!gameId || gameId === "pending") return THEMES.default;
  return THEMES[gameId] ?? THEMES.explorer;
}
