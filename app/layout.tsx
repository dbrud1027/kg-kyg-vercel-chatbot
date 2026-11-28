import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  // 링크 미리보기 이미지 주소의 기준 (Vercel이 배포 주소를 환경 변수로 넣어 줌)
  metadataBase: new URL(
    process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000",
  ),
  title: "개미 gamei · 게임 소식 배달냥",
  description: "우체부 고양이 '개미'가 내가 하는 게임의 공식 업데이트·이벤트 소식을 대신 읽고 정리해 주는 챗봇",
  openGraph: { images: ["/mascot.png"] },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className="h-full antialiased">
      <head>
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
      </head>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
