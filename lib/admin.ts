/**
 * 관리자 로그인
 * - 비밀번호는 환경 변수 ADMIN_PASSWORD
 * - 로그인하면 서명된 쿠키(12시간)를 발급하고, /api/admin/* 는 이 쿠키를 확인합니다.
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

const COOKIE = "gamei_admin";
const TTL_SEC = 12 * 3600;

function secret(): string {
  const pw = process.env.ADMIN_PASSWORD;
  if (!pw) throw new Error("ADMIN_PASSWORD 환경 변수가 설정되지 않았어요.");
  return createHash("sha256").update(`gamei-admin:${pw}:${process.env.OPENAI_API_KEY ?? ""}`).digest("hex");
}

const sign = (exp: number) => createHmac("sha256", secret()).update(`admin:${exp}`).digest("hex");

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

export const adminConfigured = () => !!process.env.ADMIN_PASSWORD;

export function checkPassword(password: string): boolean {
  // 환경 변수나 입력값 앞뒤에 실수로 들어간 공백·줄바꿈은 무시
  const pw = process.env.ADMIN_PASSWORD?.trim();
  password = password.trim();
  if (!pw || !password) return false;
  // 길이 차이로 정보가 새지 않게 해시끼리 비교
  const h = (s: string) => createHash("sha256").update(s).digest("hex");
  return safeEqual(h(password), h(pw));
}

export function loginCookie(): string {
  const exp = Math.floor(Date.now() / 1000) + TTL_SEC;
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${COOKIE}=${exp}.${sign(exp)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${TTL_SEC}${secure}`;
}

export const logoutCookie = () => `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;

export function isAdmin(req: Request): boolean {
  try {
    const raw = req.headers
      .get("cookie")
      ?.split(/;\s*/)
      .find((c) => c.startsWith(`${COOKIE}=`))
      ?.slice(COOKIE.length + 1);
    if (!raw) return false;
    const [expStr, sig] = raw.split(".");
    const exp = Number(expStr);
    if (!exp || exp < Date.now() / 1000 || !sig) return false;
    return safeEqual(sig, sign(exp));
  } catch {
    return false;
  }
}

export const unauthorized = () => Response.json({ error: "관리자 로그인이 필요해요." }, { status: 401 });
