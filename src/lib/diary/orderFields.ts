import type { UserData } from '../../types/app';

/** 주문 대장에 남기는 고객 정보 — 다이어리·운세 캘린더 주문 폼과 신년운세(캘린더 포함) 결제가 함께 쓴다. */
export interface DiaryFormFields {
  name: string;
  gender: '남' | '여';
  birthDate: string;
  calendar: '양력' | '음력' | '음력(윤달)';
  birthTime: string;
  phone: string;
  email: string;
}

export const PHONE_RE = /^01\d-?\d{3,4}-?\d{4}$/;

export function toDiaryFields(u: UserData, name: string, phone: string, email: string): DiaryFormFields {
  const p = (s: string) => s.padStart(2, '0');
  return {
    name: name.trim(),
    gender: u.gender === 'M' ? '남' : '여',
    birthDate: `${u.birthYear}-${p(u.birthMonth)}-${p(u.birthDay)}`,
    calendar: u.calendarType === 'solar' ? '양력' : u.calendarType === 'leap' ? '음력(윤달)' : '음력',
    birthTime: u.unknownTime ? '모름' : `${p(u.birthHour)}:${p(u.birthMinute)}`,
    phone: phone.trim(),
    email: email.trim(),
  };
}
