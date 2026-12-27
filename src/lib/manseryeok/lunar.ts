/**
 * 음력 생일 → 양력 날짜 (한국 음력 기준)
 *
 * lunar-javascript의 음력은 중국 기준이라 한국과 하루 다르거나 윤달이 다른 해가 있다
 * (예: 1997 설날 한국 2/8·중국 2/7, 2012 윤달 한국 3월·중국 4월). 한국 생일은 반드시 이 함수로 바꾼다.
 */
import KoreanLunarCalendar from 'korean-lunar-calendar';

export interface CalendarDate { year: number; month: number; day: number }

const toYmd = (dateStr: string): CalendarDate => {
  const [year, month, day] = dateStr.split('-').map(Number);
  return { year, month, day };
};

/** 생년월일 입력('YYYY-MM-DD')을 양력 날짜로 바꾼다. 양력 입력은 그대로 돌려준다. 없는 음력 날짜는 오류. */
export const toSolarBirthDate = (dateStr: string, isLunar: boolean, isLeap: boolean): CalendarDate => {
  const input = toYmd(dateStr);
  if (!isLunar) return input;
  const calendar = new KoreanLunarCalendar();
  if (!calendar.setLunarDate(input.year, input.month, input.day, isLeap)) {
    throw new Error(`없는 음력 날짜입니다: ${dateStr}${isLeap ? ' (윤달)' : ''}`);
  }
  const { year, month, day } = calendar.getSolarCalendar();
  return { year, month, day };
};
