/**
 * 긴 이벤트 포스터를 '요점 부분만' 잘라 보여 주기 위한 도구
 *
 * - 공지 본문을 읽을 때 포스터 속 각 항목(제목)이 이미지의 몇 % 위치에 있는지 알아내
 *   이미지 주소 뒤에 "#gamei-crop=시작%,끝%" 을 붙여 둡니다.
 * - 답변에 넣을 때는 /api/img?u=원본&t=시작&b=끝&s=서명 주소로 바꾸고,
 *   서버가 원본에서 그 부분만 잘라서 보내 줍니다. (서명이 맞는 주소만 처리 → 아무 이미지나 가져오는 데 악용 방지)
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

const CROP = "#gamei-crop=";

export function withCrop(url: string, top: number, bottom: number): string {
  return `${url}${CROP}${top.toFixed(2)},${bottom.toFixed(2)}`;
}

function secret(): string {
  const base = process.env.GAME_SIGNING_SECRET || process.env.OPENAI_API_KEY || "gamei-dev";
  return createHash("sha256").update(`gamei-img:${base}`).digest("hex");
}

const sign = (u: string, t: string, b: string) =>
  createHmac("sha256", secret()).update(`${u}|${t}|${b}`).digest("hex").slice(0, 32);

/** 답변에 넣을 실제 이미지 주소 (자를 부분이 있으면 자르기 주소로) */
export function toDisplayUrl(url: string): string {
  const i = url.indexOf(CROP);
  if (i === -1) return url;
  const base = url.slice(0, i);
  const [t, b] = url.slice(i + CROP.length).split(",");
  if (!t || !b) return base;
  const q = new URLSearchParams({ u: base, t, b, s: sign(base, t, b) });
  return `/api/img?${q.toString()}`;
}

export function verifyCrop(u: string, t: string, b: string, s: string): boolean {
  const expected = Buffer.from(sign(u, t, b));
  const given = Buffer.from(s);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
