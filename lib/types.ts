/** games/*.json 한 파일 = 게임 하나. 파일을 추가하면 지원 게임이 늘어납니다. */
export type GameConfig = {
  id: string;
  name: string;
  aliases?: string[];
  emoji?: string;
  /** 이 호스트에서만 자료를 가져옵니다 (공식 홈페이지 외 수집 금지). */
  officialHosts: string[];
  /** 게임 선택 후 보여 줄 예시 질문 */
  examples?: string[];
  /** 읽어 올 게시판 목록 (업데이트, 이벤트 등 여러 개 가능) */
  sources?: Source[];
  /** 게시판이 하나뿐일 때 쓰던 예전 형식 (sources 와 같은 역할) */
  source?: Source;
};

export type Source = (JsonApiSource | HtmlSource | FilesSource) & {
  /** 게시판 이름. 글 제목 앞에 [이벤트] 처럼 붙어 GPT가 어느 게시판 글인지 알 수 있어요. */
  label?: string;
};

/** 공식 홈페이지가 내부적으로 쓰는 JSON API에서 목록/본문을 가져오는 방식 */
export type JsonApiSource = {
  type: "json-api";
  /** {page} 자리에 1, 2, 3... 이 들어갑니다 */
  listUrl: string;
  listItemsPath: string;
  idField: string;
  titleField: string;
  dateField: string;
  /** {id} 자리에 게시글 id가 들어갑니다 */
  detailUrl: string;
  detailContentPath: string;
  maxPosts?: number;
};

/** 서버에서 HTML로 그려 주는 게시판을 읽는 방식 */
export type HtmlSource = {
  type: "html";
  listUrl: string;
  /** 목록 페이지의 링크(href) 중 게시글 링크를 고르는 정규식 */
  linkPattern: string;
  titleSelector: string;
  dateSelector?: string;
  /** 이벤트 기간처럼 본문 밖에 있는 정보 (본문 앞에 '기간: …'으로 붙음) */
  periodSelector?: string;
  contentSelector: string;
  maxPosts?: number;
};

/** 홈페이지를 읽기 어려운 게임용: 폴더에 넣은 .md/.txt 파일을 자료로 씁니다 */
export type FilesSource = {
  type: "files";
  /** games 폴더 기준 경로, 예: data/mygame → games/data/mygame */
  dir: string;
};

export type Post = {
  id: string;
  title: string;
  /** YYYY-MM-DD */
  date: string;
  text: string;
};

export type Chunk = {
  postTitle: string;
  date: string;
  text: string;
  /** 최신 글일수록 작은 값 (0 = 가장 최근 글) */
  postRank: number;
};

/** 클라이언트에 내려 주는 게임 정보 (내부 URL 등은 숨김) */
export type GameSummary = {
  id: string;
  name: string;
  aliases: string[];
  emoji: string;
  examples: string[];
};

export type ChatMessage = { role: "user" | "assistant"; content: string };
