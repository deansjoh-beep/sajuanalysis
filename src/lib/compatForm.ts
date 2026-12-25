import type { CompatPartnerForm } from '../components/CompatInputFields';
import { userDataToBirthForm } from '../components/BirthInputFields';
import { DEFAULT_USER_DATA } from '../types/app';
import { isValidBirthDate } from '../utils/birthDate';
import type { ReportAskInput } from './runReportGeneration';

export const EMPTY_PARTNER: CompatPartnerForm = { relationship: null, birth: DEFAULT_USER_DATA };

/** 상대 입력의 문제 한 가지. 없으면 null. 고르지 않은 기본값 그대로 내면 엉뚱한 사람의 궁합이 나오므로 막는다. */
export function partnerProblem(p: CompatPartnerForm): string | null {
  const b = p.birth;
  if (!p.relationship) return '두 분이 어떤 사이인지 골라 주세요.';
  if (b === DEFAULT_USER_DATA) return '상대의 생년월일을 입력해 주세요.'; // 한 번도 건드리지 않음
  if (!isValidBirthDate(Number(b.birthYear), Number(b.birthMonth), Number(b.birthDay), b.calendarType)) {
    return '상대의 생년월일이 없는 날짜입니다. 다시 확인해 주세요.';
  }
  return null;
}

export const partnerToAsk = (p: CompatPartnerForm): Pick<ReportAskInput, 'partner' | 'relationship'> => ({
  partner: userDataToBirthForm(p.birth),
  relationship: p.relationship ?? undefined,
});

/** 확인 문구용 — "양력 1990년 3월 2일 7시 30분, 여자" */
export function birthSummary(p: CompatPartnerForm['birth']): string {
  const cal = p.calendarType === 'solar' ? '양력' : p.calendarType === 'lunar' ? '음력(평)' : '음력(윤)';
  return `${cal} ${p.birthYear}년 ${p.birthMonth}월 ${p.birthDay}일${p.unknownTime ? ' (생시 모름)' : ` ${p.birthHour}시 ${p.birthMinute}분`}, ${p.gender === 'M' ? '남자' : '여자'}`;
}
