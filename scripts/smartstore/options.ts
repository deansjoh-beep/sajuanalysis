/**
 * 스마트스토어 직접입력형 옵션 글 해석 (HANDOFF_PHASE3 3-C).
 * 옵션 5칸: 다이어리(캘린더)에 넣을 이름 / 생년월일과 양력·음력 / 태어난 시각 / 성별 / 다이어리(캘린더) 받을 이메일.
 * 해석 못 한 칸은 missing 에 넣어 '정보 대기'로 돌린다(결제는 끝났으니 거부하지 않는다).
 */
import { normalizeDiaryInfo, type DiaryOrderInfo } from '../../api/_lib/diary/ledger.ts';
import { isValidBirthDate } from '../../src/utils/birthDate.ts';

export interface ParsedOptions {
  info: DiaryOrderInfo;
  /** 생성·전달에 필요한데 빠지거나 틀린 칸 (연락처는 없어도 된다) */
  missing: string[];
  /** 대장 메모에 남길 해석 메모 */
  notes: string[];
}

type Field = 'name' | 'birth' | 'time' | 'gender' | 'email';

/** "라벨: 값 / 라벨: 값" → 라벨별 값. 값 안의 '/'(예: 1985/3/15)는 다음 조각에 ':' 이 없으면 앞 값에 붙인다. */
export function splitOptionText(text: string): Array<[string, string]> {
  const parts = text.split('/');
  const merged: string[] = [];
  for (const p of parts) {
    if (merged.length && !/^[^:：]{1,40}[:：]/.test(p.trim())) merged[merged.length - 1] += `/${p}`;
    else merged.push(p);
  }
  return merged
    .map((p) => {
      const m = /^\s*([^:：]{1,40})[:：]\s*([\s\S]*?)\s*$/.exec(p);
      return m ? ([m[1].trim(), m[2].trim()] as [string, string]) : null;
    })
    .filter((x): x is [string, string] => x !== null);
}

function fieldOf(label: string): Field | null {
  const l = label.replace(/\s/g, '');
  if (l.includes('이메일') || /e-?mail/i.test(l)) return 'email';
  if (l.includes('생년월일') || l.includes('양력') || l.includes('음력') || l.includes('생일')) return 'birth';
  if (l.includes('시각') || l.includes('시간') || l.includes('태어난시')) return 'time';
  if (l.includes('성별')) return 'gender';
  if (l.includes('이름') || l.includes('성함')) return 'name';
  return null;
}

/** 날짜 + 양력/음력. "1985-03-15", "1985.3.15", "85년 3월 15일", "19850315", "850315", "음력 1985.3.15" … */
export function parseBirth(raw: string, now = new Date()): { date: string; calendar: string; note?: string } | null {
  const s = raw.trim();
  const calendar = /윤/.test(s) ? '음력(윤달)' : /음력|陰/.test(s) ? '음력' : /양력|陽/.test(s) ? '양력' : '';
  let y: number; let m: number; let d: number;
  const ymd = /(\d{2,4})\s*(?:년|[.\-/])\s*(\d{1,2})\s*(?:월|[.\-/])\s*(\d{1,2})\s*일?/.exec(s);
  const compact = /(?<!\d)(\d{4})(\d{2})(\d{2})(?!\d)/.exec(s);
  const short = /(?<!\d)(\d{2})(\d{2})(\d{2})(?!\d)/.exec(s);
  if (ymd) [y, m, d] = [Number(ymd[1]), Number(ymd[2]), Number(ymd[3])];
  else if (compact) [y, m, d] = [Number(compact[1]), Number(compact[2]), Number(compact[3])];
  else if (short) [y, m, d] = [Number(short[1]), Number(short[2]), Number(short[3])];
  else return null;
  if (y < 100) {
    const yy = now.getFullYear() % 100;
    y += y <= yy ? 2000 : 1900;
  }
  const type = calendar === '음력(윤달)' ? 'leap' : calendar === '음력' ? 'lunar' : 'solar';
  if (y < 1900 || y > now.getFullYear() || !isValidBirthDate(y, m, d, type)) return null;
  const date = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return calendar ? { date, calendar } : { date, calendar: '양력', note: '양력·음력 표기 없음 — 양력으로 봄' };
}

/** 시각 → "HH:MM" 또는 "모름". "09:30", "오전 9시 30분", "9시반", "밤 10시", "모름" … 해석 못 하면 null */
export function parseTime(raw: string): string | null {
  const s = raw.trim().replace(/\s+/g, ' ');
  if (!s) return null;
  if (/모름|몰라|모릅|미상|알 ?수 ?없/.test(s)) return '모름';
  let h: number; let mi = 0;
  const colon = /(\d{1,2})\s*[:시]\s*(\d{1,2})?\s*(분|반)?/.exec(s);
  const compact = /^(\d{2})(\d{2})$/.exec(s);
  if (compact) [h, mi] = [Number(compact[1]), Number(compact[2])];
  else if (colon) {
    h = Number(colon[1]);
    if (colon[2]) mi = Number(colon[2]);
    else if (/반/.test(s)) mi = 30;
  } else return null;
  const pm = /오후|저녁|밤|PM/i.test(s);
  const am = /오전|새벽|아침|AM/i.test(s);
  if (pm && h < 12) h += 12;
  if ((am || /자정/.test(s)) && h === 12) h = 0;
  if (/밤/.test(s) && h === 24) h = 0;
  if (h > 23 || mi > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}`;
}

export function parseGender(raw: string): string {
  const s = raw.trim();
  if (/^(남|남자|남성|M|male)$/i.test(s) || /남/.test(s) && !/여/.test(s)) return '남';
  if (/^(여|여자|여성|F|female)$/i.test(s) || /여/.test(s) && !/남/.test(s)) return '여';
  return '';
}

const REQUIRED = ['이름', '성별', '생년월일', '양력음력', '태어난시각', '이메일'];

/** 옵션 글 + 주문자 연락처 → 고객 정보 */
export function parseOptions(optionText: string, ordererTel: string, now = new Date()): ParsedOptions {
  const raw: Record<Field, string> = { name: '', birth: '', time: '', gender: '', email: '' };
  for (const [label, value] of splitOptionText(optionText)) {
    const f = fieldOf(label);
    if (f && !raw[f]) raw[f] = value;
  }
  const notes: string[] = [];
  const birth = raw.birth ? parseBirth(raw.birth, now) : null;
  if (birth?.note) notes.push(birth.note);
  if (raw.birth && !birth) notes.push('생년월일을 읽지 못함');
  const time = raw.time ? parseTime(raw.time) : null;
  if (raw.time && !time) notes.push('태어난 시각을 읽지 못함');
  const { info, missing } = normalizeDiaryInfo({
    name: raw.name,
    gender: parseGender(raw.gender),
    birthDate: birth?.date ?? '',
    calendar: birth?.calendar ?? '',
    birthTime: time ?? '',
    phone: ordererTel,
    email: raw.email.trim(),
  });
  if (raw.email && !info.email) notes.push('이메일 형식이 틀림');
  return { info, missing: missing.filter((x) => REQUIRED.includes(x)), notes };
}
