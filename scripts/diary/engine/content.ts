/**
 * 다이어리 content.json — LLM 작가가 채우는 글 (spec/content.schema.json 확장).
 *
 * 날짜·등급·간지는 엔진(sajucal) 결과에서 오고 여기에는 문장만 담는다.
 * 원본(1인용 파이썬)에 손으로 박혀 있던 글은 `annual`·`daeun`·`months[].kw` 로 옮겼다.
 * 글 안의 `**굵게**` 는 <b> 로 바뀐다(그 밖의 HTML 은 모두 이스케이프).
 */

export type Pair = [string, string];
export type Triple = [string, string, string];

export interface MonthContent {
  /** 월건 한글, 예: 신축월 */
  gz: string;
  theme: string;
  stars: number;
  text: string;
  flow: string;
  info: string;
  adv: string;
  /** 연간판 흐름 그래프 아래 한 단어(4자 이내), 예: 기반 */
  kw: string;
}

export interface LifeContent {
  theme: string;
  why: string;
  areas: Triple[];
  lucky: Pair[];
  check: string[];
}

export interface DaeunContent {
  /** 지금 10년 설명 (연간판 대운 쪽) */
  current_text: string;
  /** 다음 10년 설명 */
  next_text: string;
  /** 분기판 사주 이야기 끝 "○○의 10년으로 넘어가요"의 ○○ — 그해에 대운이 바뀔 때만 쓴다 */
  next_short: string;
  /** "무엇이 달라질까요?" 2개 */
  changes: string[];
  /** "이렇게 준비해 보세요" 4개 */
  prepare: string[];
  /** 4분기판 마지막 쪽 — 그해에 대운이 바뀔 때 */
  closing: string;
}

export interface AnnualContent {
  /** 이런 점이 좋아요 4개 */
  good: string[];
  /** 이런 점은 조심하세요 4개 */
  bad: string[];
  /** 12개월 흐름 "한 줄로 보면" */
  flow_summary: string;
  /** 시기별 흐름 [기간, 한 줄] 5개 */
  periods: Pair[];
  /** 분야별 운 [일·사업|돈·재물|사람·관계|건강·몸, 글] */
  areas: Pair[];
  /** 올해 최고의 날 [YYYY-MM-DD, 글] 5개 — 날짜는 엔진의 ◎◎·◎ 날 중에서 */
  best: Pair[];
  /** 올해 가장 조심할 날 5개 — 엔진의 ▲▲ 날 중에서 */
  worst: Pair[];
  /** 목적별 좋은 날 하반기 쪽 안내 한 줄 */
  purpose_note: string;
  boost_intro: string;
  /** [음식|장소|피하면 좋은 것, 글] */
  boost_extra: Pair[];
  /** 좋은 날이 많은 동물 날 안내 */
  animal_days: string;
  /** 분기별 계획 쪽 분기 이름 4개 */
  quarter_themes: string[];
  /** 월별 요약 카드 글 — 없으면 months[m].text (원본은 몇 달을 따로 다듬었다) */
  month_text?: Record<string, string>;
}

export interface TipRules {
  KW: Record<string, string>;
  POS: Record<string, string>;
  NEG: Record<string, string>;
  TAGN: Record<string, string>;
  TAGP: Record<string, string>;
}

export interface DiaryContent {
  year: number;
  person: { name: string; hanja?: string; display_ilju: string };
  story: { who: string; year: string };
  year_summary: { oneliner: string; boost: Pair[] };
  quarters: Record<string, { oneliner: string; body: string }>;
  months: Record<string, MonthContent>;
  life: Record<string, LifeContent>;
  /** 키 MM/DD — 엔진이 뽑은 ◎◎·◎·▲▲ 날과 정확히 일치 */
  notes: Record<string, string>;
  tip_rules: TipRules;
  annual: AnnualContent;
  daeun: DaeunContent;
}

/** 공통값 — 원본 texts.py 의 KW_DESC (십성 키워드 설명). */
export const KW_DESC: Pair[] = [
  ['명예', '인정받고 공식적인 일이 생겨요'], ['도전', '부담이 오지만 실력을 보일 기회예요'],
  ['도움', '서류·후원·윗사람의 도움이 들어와요'], ['아이디어', '기획하고 구상하기 좋아요'],
  ['동료', '함께하는 사람의 힘이 커져요'], ['경쟁', '협력과 경쟁이 함께 와요'],
  ['실력', '일 처리와 표현이 잘돼요'], ['말·재능', '말과 재능이 드러나요, 말조심도요'],
  ['안정된 돈', '꾸준한 돈과 살림을 챙겨요'], ['큰돈', '큰돈과 기회가 오가요'],
];

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

/** 글 → HTML. `**굵게**` 만 허용한다. */
export function md(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ESC[c]).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
}
