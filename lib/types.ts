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
  /** 정기 업데이트 주기 ('다음 업데이트 언제예요?' 질문에 예상 날짜를 계산해 알려 줄 때 씀) */
  schedule?: UpdateSchedule;
};

/**
 * 정기 업데이트 주기 (공식 공지 날짜를 보고 정함)
 * 예) 매주 목요일 → { weekday: 4, everyWeeks: 1 }
 *     2주마다 수요일 → { weekday: 3, everyWeeks: 2, titlePattern: "패치 노트" }
 */
export type UpdateSchedule = {
  /** 실제로 업데이트가 적용되는 요일 (0=일, 1=월, … 6=토, 한국 시간) */
  weekday: number;
  /** 몇 주마다 하는지 (1=매주, 2=격주, 4=약 한 달) */
  everyWeeks: number;
  /** 사용자에게 보여 줄 이름 (예: '정기점검 업데이트', '새 패치') */
  label: string;
  /**
   * 격주·월간일 때 '가장 최근 업데이트'를 찾을 공지 제목 규칙(정규식).
   * 가장 최근 이 제목의 공지 날짜(→ 위 요일로 맞춤)를 기준으로 다음 날짜를 셉니다.
   */
  titlePattern?: string;
  /** 덧붙일 설명 (예: '약 한 달 간격이라 1주 정도 차이 날 수 있어요') */
  note?: string;
};

export type Source = (JsonApiSource | HtmlSource | FilesSource | AutoSource) & {
  /** 게시판 이름. 글 제목 앞에 [이벤트] 처럼 붙어 GPT가 어느 게시판 글인지 알 수 있어요. */
  label?: string;
  /**
   * 게시판 종류. 설명은 업데이트 공지를 우선 쓰고,
   * 업데이트 공지에 이미지가 없을 때 이벤트 게시판 글의 이미지로 보충합니다.
   * 생략하면 label에 '이벤트'가 있으면 event, 아니면 update로 봅니다.
   */
  kind?: BoardKind;
};

export type BoardKind = "update" | "event";

/**
 * 등록되지 않은 게임용: 게시판 구조를 모를 때 GPT가 목록 페이지에서 게시글 링크를 고르고,
 * 본문은 페이지에서 글이 가장 많은 영역을 자동으로 찾아 읽습니다.
 */
export type AutoSource = {
  type: "auto";
  /** 업데이트/이벤트 게시판 목록 페이지 주소 */
  listUrl: string;
  maxPosts?: number;
  /** 분석할 때 이미 골라 둔 게시글 주소 (있으면 목록을 다시 분석하지 않음) */
  links?: string[];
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
  linkPattern?: string;
  /**
   * 링크 대신 data-no="123" 처럼 글 번호만 주는 목록용:
   * 이 속성값을 detailUrl 의 {id} 자리에 넣어 게시글 주소를 만듭니다.
   */
  idAttribute?: string;
  detailUrl?: string;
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
  kind?: BoardKind;
};

export type Chunk = {
  postTitle: string;
  date: string;
  text: string;
  kind: BoardKind;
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
  /** 자동 분석으로 만든 게임이면 true */
  auto?: boolean;
};

/** 자동 분석한 게임: 서버가 서명한 설정을 브라우저가 들고 있다가 질문할 때 함께 보냅니다. */
export type SignedGame = { config: GameConfig; signature: string };

export type ChatMessage = { role: "user" | "assistant"; content: string };
