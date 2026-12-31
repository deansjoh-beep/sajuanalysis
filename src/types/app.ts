export interface Guidelines {
  saju: string;
  consulting: string;
  report: string;
}

export interface UserData {
  name: string;
  birthYear: string;
  birthMonth: string;
  birthDay: string;
  birthHour: string;
  birthMinute: string;
  calendarType: 'solar' | 'lunar' | 'leap';
  gender: 'M' | 'F';
  unknownTime: boolean;
}

/**
 * 입력 폼 기본값 — 생년월일과 태어난 시는 빈칸이다.
 * ⚠️ 날짜를 미리 채우지 말 것 — 고객이 고치지 않고 넘어가면 남의 사주로 결제된다.
 * 제출 검증은 utils/birthDate.ts 의 birthInputError 를 쓴다.
 */
export const DEFAULT_USER_DATA: UserData = {
  name: '',
  birthYear: '',
  birthMonth: '',
  birthDay: '',
  birthHour: '',
  birthMinute: '0',
  calendarType: 'solar',
  gender: 'M',
  unknownTime: false,
};

export interface TaekilTimeSlot {
  time: string;
  score: number;
  reason: string;
}

export interface TaekilScoreFactor {
  label: string;
  weight: number;
  type: 'plus' | 'minus' | 'info';
}

export interface TaekilResultItem {
  date: string;
  rating: number;
  reasons: string[];
  topTimeSlots: TaekilTimeSlot[];
  factors: TaekilScoreFactor[];
}

export type SuggestionSource = 'static' | 'dynamic' | 'fallback' | null;
