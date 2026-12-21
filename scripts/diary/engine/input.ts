import type { DiaryContent } from './content.ts';
import type { DayMap, Natal } from './common.ts';

/** 렌더러 입력 — 한 사람, 한 해. 이름 등은 content.person 에만 있다. */
export interface DiaryInput {
  year: number;
  content: DiaryContent;
  /** 날짜별 점수·등급 — 대상 연도 앞뒤 해까지(분기판이 전년 12월 마지막 주·다음 해 1월 첫 주를 쓴다) */
  days: DayMap;
  natal: Natal;
  /** 연간판 사주 쪽 "1990년 5월 1일(양력) 사시생" 같은 줄 */
  birth: { date: string; calendar: '양력' | '음력' | '음력(윤달)'; hourBranch: string | null };
  /** 그해에 대운이 바뀌면 — 연간판 대운 쪽·분기판 사주 이야기·4분기판 끝쪽 */
  daeunChange: DaeunChange | null;
  /** 지금 대운(연초 기준)과 다음 대운 — 연간판 대운 쪽 */
  daeun: { current: { start: string; ganji: string }; next: { start: string; ganji: string } | null };
}

export interface DaeunChange { date: string }
