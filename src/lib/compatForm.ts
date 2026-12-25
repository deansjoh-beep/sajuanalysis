import type { CompatPartnerForm } from '../components/CompatInputFields';
import { userDataToBirthForm, type BirthDraft } from '../components/BirthInputFields';
import type { UserData } from '../types/app';
import { isValidBirthDate } from '../utils/birthDate';
import type { ReportAskInput } from './runReportGeneration';

/** 상대 칸은 모두 빈칸으로 시작한다 — 미리 채워 두면 고르지 않은 값이 그대로 결제된다. */
export const EMPTY_PARTNER: CompatPartnerForm = {
  relationship: null,
  birth: { name: '', birthYear: '', birthMonth: '', birthDay: '', birthHour: '', birthMinute: '', calendarType: null, gender: null, unknownTime: false },
};

/** 아직 고르지 않은 칸의 이름(화면 순서). */
function missingParts(b: BirthDraft): string[] {
  return [
    !b.birthYear && '년도',
    !b.birthMonth && '월',
    !b.birthDay && '일',
    !b.unknownTime && b.birthHour === '' && '시',
    !b.unknownTime && b.birthMinute === '' && '분',
    !b.calendarType && '양력·음력',
    !b.gender && '성별',
  ].filter((x): x is string => Boolean(x));
}

/** 상대 입력의 문제 한 가지. 없으면 null. 고르지 않은 칸이 하나라도 있으면 막는다. */
export function partnerProblem(p: CompatPartnerForm): string | null {
  const b = p.birth;
  if (!p.relationship) return '두 분이 어떤 사이인지 골라 주세요.';
  const missing = missingParts(b);
  if (missing.length) return `상대의 생년월일시에서 아직 고르지 않은 칸이 있습니다: ${missing.join(', ')}`;
  if (!isValidBirthDate(Number(b.birthYear), Number(b.birthMonth), Number(b.birthDay), b.calendarType!)) {
    return '상대의 생년월일이 없는 날짜입니다. 다시 확인해 주세요.';
  }
  return null;
}

export const partnerToAsk = (p: CompatPartnerForm): Pick<ReportAskInput, 'partner' | 'relationship'> => ({
  partner: userDataToBirthForm(p.birth as UserData),
  relationship: p.relationship ?? undefined,
});

/** 확인 문구용 — "양력 1990년 3월 2일 7시 30분, 여자" */
export function birthSummary(p: CompatPartnerForm['birth']): string {
  const cal = p.calendarType === 'solar' ? '양력' : p.calendarType === 'lunar' ? '음력(평)' : '음력(윤)';
  return `${cal} ${p.birthYear}년 ${p.birthMonth}월 ${p.birthDay}일${p.unknownTime ? ' (생시 모름)' : ` ${p.birthHour}시 ${p.birthMinute}분`}, ${p.gender === 'M' ? '남자' : '여자'}`;
}
