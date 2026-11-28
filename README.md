# 🧚 업데이트 요정

내가 하는 게임의 **공식 홈페이지 업데이트 공지**를 대신 읽고, 궁금한 부분만 깔끔하게 요약해 주는 챗봇입니다.

- 게임 이름을 입력하면(별칭도 OK: "테런", "메플") 그 게임 전용 요정이 됩니다.
- "서리꽃 빙도 원정대 기간이 언제예요?"처럼 물으면 공지에서 해당 항목을 찾아 기간·진행 상태·핵심 내용을 정리합니다.
- 공지에 없는 내용이나 업데이트와 관계없는 질문에는 "정보를 찾지 못했어요. 조금 더 열심히 공부할게요."라고 답합니다.
- 대화 중 "메이플로 바꿔줘" 또는 🔄 버튼으로 게임을 바꿀 수 있습니다.
- 🎤 음성으로 질문하기 (Chrome·Edge 등 지원 브라우저), 💾 대화 정리본을 마크다운 파일로 저장할 수 있습니다.

## 동작 방식

```
질문 ─┬─ ① GPT: 업데이트 관련 질문인지 판단 + 검색어 확장 (겨울방학 → 겨울, 12월, 서리 …)
      └─ ② 공식 홈페이지에서 최근 업데이트 공지 수집 (10분~1시간 캐시)
             ↓
      ③ 공지를 ▶ 항목 단위로 잘라서 검색어와 관련된 항목만 고름
             ↓
      ④ GPT: 고른 항목만 근거로 존댓말 요약 답변 (스트리밍)
```

- 패치노트를 미리 학습시키지 않으므로 공지가 아무리 쌓여도 질문마다 필요한 부분만 GPT에 보냅니다.
- 게임별 설정 파일의 `officialHosts`에 적힌 공식 도메인 외에는 접속하지 않습니다.

## 게임 추가

`games/` 폴더에 JSON 파일 하나를 추가하면 됩니다. 자세한 방법은 [games/README.md](games/README.md)를 보세요.

## 로컬 실행

1. `.env.local` 파일에 `OPENAI_API_KEY=` 값을 넣습니다.
2. 실행:
   ```bash
   npm install
   npm run dev
   ```
3. http://localhost:3000 접속

## 배포 (GitHub + Vercel)

1. GitHub에 새 저장소를 만들고 이 폴더를 push 합니다. (`.env.local`은 자동으로 제외됩니다)
2. https://vercel.com/new 에서 해당 저장소를 Import 합니다.
3. **Environment Variables**에 `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_REASONING_EFFORT`를 추가하고 Deploy 합니다.
4. `vercel.json`에서 서버 지역을 서울(`icn1`)로 지정해 두었습니다. 국내 게임 홈페이지가 해외 접속을 막는 경우를 피하기 위해서입니다.

## 기술 스택

Next.js 16 (App Router) · TypeScript · Tailwind CSS · OpenAI Responses API (`gpt-6.1-terra`) · cheerio
