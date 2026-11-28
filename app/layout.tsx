import type { Metadata } from "next";
import { Jua } from "next/font/google";
import "./globals.css";

/** 화면 전체에 쓰는 귀여운 둥근 글씨체 '주아' (채팅 말풍선·입력창은 읽기 편한 프리텐다드 유지) */
const jua = Jua({ weight: "400", subsets: ["latin"], display: "swap", preload: false, variable: "--font-cute" });

export const metadata: Metadata = {
  // 링크 미리보기 이미지 주소의 기준 (Vercel이 배포 주소를 환경 변수로 넣어 줌)
  metadataBase: new URL(
    process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000",
  ),
  title: "개미 gamei · 게임 세계 여행 가이드",
  description: "여행 가이드 개미가 게임 세계의 공식 업데이트·이벤트 소식을 대신 읽고 안내해 주는 챗봇",
  openGraph: { images: ["/mascot.png"] },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className={`${jua.variable} h-full antialiased`}>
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
