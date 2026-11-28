import sharp from "sharp";
import { verifyCrop } from "@/lib/imageCrop";
import { isPublicWebUrl } from "@/lib/sources";

export const maxDuration = 30;

const MAX_BYTES = 20 * 1024 * 1024; // 원본 최대 20MB
const MAX_WIDTH = 900;

/**
 * 긴 포스터 이미지에서 요점 부분만 잘라 돌려줍니다.
 * GET /api/img?u=원본주소&t=시작%&b=끝%&s=서명
 */
export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const u = p.get("u") ?? "";
  const t = p.get("t") ?? "";
  const b = p.get("b") ?? "";
  const s = p.get("s") ?? "";
  const top = Number(t);
  const bottom = Number(b);

  if (!verifyCrop(u, t, b, s) || !isPublicWebUrl(u) || !u.startsWith("https://")) {
    return new Response("잘못된 이미지 요청이에요.", { status: 400 });
  }
  if (!(top >= 0 && bottom <= 100 && bottom > top)) return new Response("잘못된 범위예요.", { status: 400 });

  try {
    const res = await fetch(u, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; gamei-image/1.0)" },
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) return new Response("원본 이미지를 가져오지 못했어요.", { status: 502 });
    const length = Number(res.headers.get("content-length") ?? 0);
    if (length > MAX_BYTES) return new Response("원본 이미지가 너무 커요.", { status: 413 });
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_BYTES) return new Response("원본 이미지가 너무 커요.", { status: 413 });

    const image = sharp(buf, { limitInputPixels: 300_000_000 });
    const { width = 0, height = 0 } = await image.metadata();
    if (!width || !height) return new Response("이미지를 읽지 못했어요.", { status: 422 });

    const y0 = Math.max(0, Math.floor((top / 100) * height));
    const y1 = Math.min(height, Math.ceil((bottom / 100) * height));
    const out = await image
      .extract({ left: 0, top: y0, width, height: Math.max(1, y1 - y0) })
      .resize({ width: Math.min(width, MAX_WIDTH), withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();

    return new Response(new Uint8Array(out), {
      headers: {
        "Content-Type": "image/webp",
        // 같은 조각은 Vercel CDN과 브라우저에 일주일 동안 저장
        "Cache-Control": "public, max-age=604800, s-maxage=604800, immutable",
      },
    });
  } catch (err) {
    console.error("[img] 자르기 실패:", err);
    return new Response("이미지를 자르지 못했어요.", { status: 500 });
  }
}
