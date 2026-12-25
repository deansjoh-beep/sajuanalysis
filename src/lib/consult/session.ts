/**
 * 상담 세션 — 상담 화면이 쓰는 "지금 누구를 상담하는가"의 단일 소스.
 *
 * 생년월일 입력 또는 사주 코드로 시작하고, 서버가 만들어 저장한 기본정보(ConsultProfile)를 받는다.
 * 서버로 보내는 것은 명식 파라미터(간지·성별·출생 연도·대운수)뿐이다. 이름과 생년월일시 원문은 보내지 않는다.
 */
import { buildMyeongsikFromBirth, myeongsikMatches, type MyeongsikParams } from '../buildMyeongsik';
import type { ChatCodeInfo } from '../chatCodeClient';
import { normalizeCode, CODE_INPUT_PATTERN } from '../chatCodeClient';
import { getSeoulTodayParts } from '../seoulDateGanji';
import type { UserData } from '../../types/app';
import { userDataToBirthForm } from '../../components/BirthInputFields';
import { NO_ACCESS } from './plan';
import { buildConsultProfile, CONSULT_PROFILE_VERSION, type ConsultProfile } from './profile';

export interface ConsultSession {
  /** 저장에 실패해 코드 없이 상담하는 경우 null */
  codeInfo: ChatCodeInfo | null;
  /** 이번에 새로 발급된 코드인지 — 고객에게 보관을 안내한다 */
  issued: boolean;
  codeExpiresAt: string | null;
  name: string;
  myeongsik: MyeongsikParams;
  profile: ConsultProfile;
  /** 72시간 안에 만든 리포트가 있으면 본문 */
  report: { product: string; content: string } | null;
}

export type ConsultStartResult = { ok: true; session: ConsultSession } | { ok: false; message: string };

// ─── 이 브라우저에서 쓴 코드 기억 ───────────────────────────────────────────
// 같은 사주로 다시 오면 새 코드를 또 만들지 않고 이어 쓰기 위한 것. '상담 종료'가 함께 지운다.

const CODES_KEY = 'sj_consult_codes_v1';

const myeongsikKey = (m: MyeongsikParams) =>
  [m.pillars.year, m.pillars.month, m.pillars.day, m.pillars.hour ?? 'x', m.gender].join('|');

const readCodes = (): Record<string, string> => {
  try {
    const parsed = JSON.parse(localStorage.getItem(CODES_KEY) || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

export function rememberConsultCode(m: MyeongsikParams, code: string): void {
  try {
    localStorage.setItem(CODES_KEY, JSON.stringify({ ...readCodes(), [myeongsikKey(m)]: code }));
  } catch {
    // 저장 불가 환경 — 다음 방문 때 코드를 직접 입력하면 된다
  }
}

export function clearConsultCodes(): void {
  try {
    localStorage.removeItem(CODES_KEY);
  } catch {
    // 무시
  }
}

// ─── 시작 ──────────────────────────────────────────────────────────────────

type ApiResult = { ok: true; data: any } | { ok: false; error: string; message: string };

async function postConsult(body: { code: string } | { myeongsik: MyeongsikParams }): Promise<ApiResult> {
  try {
    const res = await fetch('/api/code/consult', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.ok) return { ok: true, data };
    return { ok: false, error: data?.error || `HTTP_${res.status}`, message: data?.message || '상담 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.' };
  } catch {
    return { ok: false, error: 'NETWORK', message: '네트워크 오류로 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.' };
  }
}

const toSession = (data: any, name: string): ConsultSession => ({
  codeInfo: { code: data.code, access: data.access ?? NO_ACCESS, newYearDiscountPercent: data.newYearDiscountPercent ?? null },
  issued: Boolean(data.issued),
  codeExpiresAt: data.codeExpiresAt ?? null,
  name,
  myeongsik: data.myeongsik,
  // 배포 직후 화면과 서버의 버전이 다르면 저장분의 모양이 다를 수 있다 — 같은 명식으로 화면에서 다시 계산한다
  profile:
    data.profile?.version === CONSULT_PROFILE_VERSION
      ? data.profile
      : buildConsultProfile(data.myeongsik, getSeoulTodayParts().year),
  report: data.report ?? null,
});

/** 사주 코드로 시작 — 생년월일을 다시 입력하지 않는다. */
export async function startConsultByCode(rawCode: string): Promise<ConsultStartResult> {
  const code = normalizeCode(rawCode);
  if (!CODE_INPUT_PATTERN.test(code)) return { ok: false, message: '코드 형식이 올바르지 않습니다. (예: HW-3F9K2A)' };
  const res = await postConsult({ code });
  if (!res.ok) return { ok: false, message: (res as { message: string }).message };
  rememberConsultCode(res.data.myeongsik, res.data.code);
  return { ok: true, session: toSession(res.data, '') };
}

/** 기억한 코드를 더 쓸 수 없는 경우 — 이때만 새 코드를 만든다(일시 오류에는 만들지 않는다). */
const CODE_GONE = new Set(['CODE_NOT_FOUND', 'CODE_EXPIRED', 'MYEONGSIK_INVALID', 'CODE_INVALID']);

/**
 * 생년월일시로 시작 — 이 브라우저에서 같은 사주로 쓰던 코드가 있으면 이어 쓰고, 없으면 새 코드를 받는다.
 * 서버 저장이 안 되는 상황이면 기기에서 계산한 기본정보로 코드 없이 상담한다(상담 자체는 막지 않는다).
 */
export async function startConsultByBirth(u: UserData): Promise<ConsultStartResult> {
  let myeongsik: MyeongsikParams;
  try {
    myeongsik = buildMyeongsikFromBirth(userDataToBirthForm(u));
  } catch {
    return { ok: false, message: '생년월일시를 확인해 주세요. 없는 날짜일 수 있습니다.' };
  }
  const name = u.name.trim();
  const local = (): ConsultStartResult => ({
    ok: true,
    session: {
      codeInfo: null,
      issued: false,
      codeExpiresAt: null,
      name,
      myeongsik,
      profile: buildConsultProfile(myeongsik, getSeoulTodayParts().year),
      report: null,
    },
  });

  const remembered = readCodes()[myeongsikKey(myeongsik)];
  if (remembered) {
    const res = await postConsult({ code: remembered });
    if (res.ok && myeongsikMatches(res.data.myeongsik, myeongsik)) return { ok: true, session: toSession(res.data, name) };
    if (!res.ok && !CODE_GONE.has((res as { error: string }).error)) return local();
  }

  const res = await postConsult({ myeongsik });
  if (!res.ok) return local();
  rememberConsultCode(myeongsik, res.data.code);
  return { ok: true, session: toSession(res.data, name) };
}
