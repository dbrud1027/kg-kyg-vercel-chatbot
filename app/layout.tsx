import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "업데이트 요정 🧚",
  description: "내가 하는 게임의 공식 업데이트 소식을 요약해 주는 챗봇",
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
