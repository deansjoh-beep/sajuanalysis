/**
 * 주문 한 건 → 다이어리의 계산 부분(글 빼고 전부): 명식 · 대운 교체일 · profile · 날짜별 등급(대상 해 앞뒤 포함).
 * LLM 작가(4단계)는 이 결과의 등급·대운을 보고 content 를 쓰고, 렌더러는 content 와 이것을 합쳐 DiaryInput 을 만든다.
 */
import KoreanLunarCalendar from 'korean-lunar-calendar';
import { buildSajuAnalysis } from '../../../src/lib/analysis/schema.ts';
import { rateYear, type DiaryProfile } from '../../../src/lib/diary/sajucal.ts';
import type { DayMap } from './common.ts';
import type { DiaryInput } from './input.ts';
import { buildProfile, daeunTimeline, type Natal } from './profile.ts';

export interface BirthInput {
  /** 입력 그대로(양력 또는 음력) YYYY-MM-DD */
  birthDate: string;
  calendar: '양력' | '음력' | '음력(윤달)';
  /** HH:mm 또는 '모름' */
  birthTime: string;
  gender: '남' | '여';
}

export interface DiaryPlan {
  natal: Natal;
  profile: DiaryProfile;
  /** 판단 근거 한 줄 — 개인정보 없음 */
  memo: string;
  days: DayMap;
  birth: DiaryInput['birth'];
  daeunChange: DiaryInput['daeunChange'];
  daeun: DiaryInput['daeun'];
}

/** 음력 생일 → 양력(한국 음력). 양력이면 그대로. */
export function solarBirthDate(b: Pick<BirthInput, 'birthDate' | 'calendar'>): string {
  if (b.calendar === '양력') return b.birthDate;
  const [y, m, d] = b.birthDate.split('-').map(Number);
  const c = new KoreanLunarCalendar();
  if (!c.setLunarDate(y, m, d, b.calendar === '음력(윤달)')) throw new Error('음력 날짜 변환 실패');
  const s = c.getSolarCalendar();
  return `${s.year}-${String(s.month).padStart(2, '0')}-${String(s.day).padStart(2, '0')}`;
}

export function planDiary(b: BirthInput, year: number): DiaryPlan {
  const unknownTime = b.birthTime === '모름';
  const a = buildSajuAnalysis({
    dateStr: b.birthDate,
    timeStr: unknownTime ? '12:00' : b.birthTime,
    isLunar: b.calendar !== '양력',
    isLeap: b.calendar === '음력(윤달)',
    gender: b.gender === '남' ? 'M' : 'F',
    unknownTime,
    asOfDate: new Date(`${year}-01-01T00:00:00+09:00`),
  });
  const [yp, mp, dp, hp] = a.myeongsik.map((p) => p.ganzhi);
  const natal: Natal = { year: yp, month: mp, day: dp, hour: unknownTime || hp === '??' ? null : hp };
  const timeline = daeunTimeline(solarBirthDate(b), a.daeun);
  const { profile, memo, days: target } = buildProfile({ natal, daeun: timeline, year });

  const days: DayMap = {};
  for (const r of [...rateYear(profile, year - 1), ...target, ...rateYear(profile, year + 1)]) days[r.date] = r;

  const jan1 = `${year}-01-01`;
  const curIdx = Math.max(0, timeline.filter(([d]) => d <= jan1).length - 1);
  const nxt = timeline[curIdx + 1] ?? null;
  const change = timeline.find(([d]) => d.startsWith(`${year}-`) && d !== jan1);
  return {
    natal,
    profile,
    memo,
    days,
    birth: { date: b.birthDate, calendar: b.calendar, hourBranch: natal.hour?.[1] ?? null },
    daeunChange: change ? { date: change[0] } : null,
    daeun: {
      current: { start: timeline[curIdx][0], ganji: timeline[curIdx][1] },
      next: nxt ? { start: nxt[0], ganji: nxt[1] } : null,
    },
  };
}
