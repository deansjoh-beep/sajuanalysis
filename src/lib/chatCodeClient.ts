/**
 * 사주 코드 형식 + 상담 답변 요청 클라이언트 헬퍼. 서버 API(api/code.ts · server.ts)와 통신.
 * 코드로 상담을 시작하는 일은 lib/consult/session.ts가 맡는다.
 */
import type { ConsultStage } from '../constants/guidelines/consulting-common';
import { NO_ACCESS, type ConsultAccess } from './consult/plan';

/** 코드 입력 검증 패턴(하이픈 선택): 예 HW-3F9K2A. */
export const CODE_INPUT_PATTERN = /^[A-Za-z0-9]{2}-?[A-Za-z0-9]{6}$/;

/** 대문자화 + 2-6 하이픈 정규화. */
export function normalizeCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/^([A-Z0-9]{2})([A-Z0-9]{6})$/, '$1-$2');
}

export interface ChatCodeInfo {
  code: string; // 정규화된 코드
  access: ConsultAccess;
  newYearDiscountPercent: number | null;
}

export interface LookupResponse {
  ok: boolean;
  info?: ChatCodeInfo;
  error?: string;
  message?: string;
}

/** 코드 조회. found=false이면 CODE_NOT_FOUND로 매핑. */
export async function lookupCodeClient(rawCode: string): Promise<LookupResponse> {
  const code = normalizeCode(rawCode);
  if (!CODE_INPUT_PATTERN.test(code)) {
    return { ok: false, error: 'CODE_INVALID', message: '코드 형식이 올바르지 않습니다. (예: HW-3F9K2A)' };
  }
  try {
    const res = await fetch(`/api/code?code=${encodeURIComponent(code)}`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data?.found === false) {
      return {
        ok: false,
        error: data?.error || 'CODE_NOT_FOUND',
        message: data?.message || '코드를 찾을 수 없습니다. 다시 확인해 주세요.',
      };
    }
    return {
      ok: true,
      info: { code, access: data.consultAccess ?? NO_ACCESS, newYearDiscountPercent: data.newYearDiscountPercent ?? null },
    };
  } catch {
    return { ok: false, error: 'NETWORK', message: '조회 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.' };
  }
}

export interface ConsultReplyRequest {
  code: string;
  name: string;
  mode: 'basic' | 'advanced';
  /** 앞 대화 (이번 질문 제외) */
  history: Array<{ role: 'user' | 'model'; text: string }>;
  /** 답을 주지 않고 상황·핵심을 물은 답변이 이어진 횟수 */
  clarifyStreak: number;
  /** 이 상담에서 이미 계산한 다른 사람 — 서버에 저장하지 않아 매번 함께 보낸다 */
  people: unknown[];
  /** 서버가 정리해 준 상담 노트 */
  note: string | null;
  question?: string;
  topicId?: string;
  cardSummary?: string;
}

export type ConsultReplyResponse =
  | { ok: true; text: string; stage: ConsultStage; note: string | null; charged: boolean; people: unknown[]; access: ConsultAccess }
  | { ok: false; error: string; message: string };

/** 상담 답변 요청. 자격 확인과 횟수 차감은 서버가 한다. */
export async function requestConsultReply(body: ConsultReplyRequest): Promise<ConsultReplyResponse> {
  try {
    const res = await fetch('/api/code/consult-reply', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.ok) return data;
    return { ok: false, error: data?.error || `HTTP_${res.status}`, message: data?.message || '답변을 받지 못했습니다. 잠시 후 다시 시도해 주세요.' };
  } catch {
    return { ok: false, error: 'NETWORK', message: '네트워크 오류로 답변을 받지 못했습니다. 연결을 확인한 뒤 다시 시도해 주세요.' };
  }
}

/** 지금 직접 질문할 수 있는지 */
export const canAsk = (a: ConsultAccess): boolean => a.kind === 'pass' || (a.kind === 'questions' && a.remaining > 0);
