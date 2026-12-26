import { buildMyeongsikFromBirth } from '../buildMyeongsik.js';
import { getSeoulTodayYmd } from '../seoulDateGanji.js';
import { buildConsultProfile, profileToPromptText } from './profile.js';

/** 고객이 말한 다른 사람(배우자·상대방·가족)의 사주를 계산하는 상담 도구. 결과는 저장하지 않는다. */
export const PERSON_TOOL = {
  name: 'calculateSajuForPerson',
  description:
    '고객 본인이 아닌 사람(배우자, 상대방, 가족, 친구)의 생년월일로 사주와 대운, 시기별 판정을 계산한다. 궁합이나 다른 사람에 대한 질문에서 고객이 생년월일을 알려 주면 반드시 이 도구로 계산한 값으로 답한다.',
  input_schema: {
    type: 'object' as const,
    properties: {
      birthDate: { type: 'string', description: '생년월일 (YYYY-MM-DD)' },
      birthTime: { type: 'string', description: '태어난 시각 (HH:mm). 모르면 넣지 않는다' },
      isLunar: { type: 'boolean', description: '음력이면 true, 양력이면 false' },
      isLeap: { type: 'boolean', description: '음력 윤달이면 true' },
      gender: { type: 'string', enum: ['M', 'F'], description: '남성 M, 여성 F' },
      personName: { type: 'string', description: "고객이 쓴 호칭 (예: '아내', '남자친구')" },
    },
    required: ['birthDate', 'isLunar', 'gender'],
  },
};

export function calculateSajuForPerson(input: unknown): { ok: boolean; text: string } {
  const a = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const birthDate = String(a.birthDate ?? '').trim();
  const birthTime = String(a.birthTime ?? '').trim();
  const year = Number(birthDate.slice(0, 4));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate) || year < 1900 || year > 2100 || (birthTime && !/^\d{1,2}:\d{2}$/.test(birthTime))) {
    return { ok: false, text: '날짜나 시각 형식이 맞지 않는다. 생년월일은 YYYY-MM-DD, 시각은 HH:mm로 넣는다.' };
  }
  if (a.gender !== 'M' && a.gender !== 'F') return { ok: false, text: '성별이 필요하다. 모르면 고객에게 묻는다.' };
  try {
    const myeongsik = buildMyeongsikFromBirth({
      dateStr: birthDate,
      timeStr: birthTime || '12:00',
      isLunar: a.isLunar === true,
      isLeap: a.isLeap === true,
      gender: a.gender,
      unknownTime: !birthTime,
    });
    const today = getSeoulTodayYmd();
    const who = String(a.personName ?? '').trim().slice(0, 20) || '상대방';
    return { ok: true, text: `[${who}의 만세력 계산값]\n${profileToPromptText(buildConsultProfile(myeongsik, Number(today.slice(0, 4))), today)}` };
  } catch {
    return { ok: false, text: '계산하지 못했다. 없는 날짜일 수 있으니 고객에게 생년월일을 다시 확인한다.' };
  }
}
