/**
 * Gemini 프록시 잠금 — claude-guard 와 같은 목적(server.ts 와 api/gemini/generate.ts 공용).
 *
 * - 무료 화면(채팅 추천·키워드·무료 리포트)의 flash 모델: 주문 없이 쓰되 길이를 제한한다.
 * - 그보다 긴 출력이나 pro 모델(유료 리포트 예비): 만들 수 있는 주문 또는 관리자 토큰이 있어야 한다.
 * - 구글로는 우리 화면이 쓰는 항목만 다시 만들어 보낸다(검색 도구·파일 주소 등 추가 과금 항목 차단).
 */
import { OPEN_MAX_CHARS, OPEN_MAX_TOKENS } from './claude-guard.js';
import { checkOrder, type ReportAccess } from './report-access.js';

const OPEN_MODELS = new Set([
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.0-flash',
  'gemini-1.5-flash',
]);
const ORDER_MODELS = new Set([...OPEN_MODELS, 'gemini-2.5-pro']);

export const GEMINI_ORDER_MAX_TOKENS = 32_768;
const CONFIG_KEYS = ['temperature', 'topP', 'topK', 'thinkingConfig'] as const;

export type GeminiGuardResult =
  | { ok: true; model: string; body: Record<string, unknown> }
  | { ok: false; status: number; message: string };

/** 글만 담은 parts 로 다시 만든다. 글이 아닌 항목이 있으면 null */
function textParts(raw: unknown): Array<{ text: string }> | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const out: Array<{ text: string }> = [];
  for (const p of raw) {
    if (typeof p?.text !== 'string') return null;
    out.push({ text: p.text });
  }
  return out;
}

export async function guardGeminiRequest(input: any, access: ReportAccess): Promise<GeminiGuardResult> {
  const deny = (status: number, message: string): GeminiGuardResult => ({ ok: false, status, message });

  const model = String(input?.model ?? '');
  if (!ORDER_MODELS.has(model)) return deny(400, '허용되지 않은 모델입니다.');

  const config = input?.generationConfig ?? {};
  const maxOutputTokens = Number(config.maxOutputTokens ?? 8192);
  if (!Number.isInteger(maxOutputTokens) || maxOutputTokens < 1 || maxOutputTokens > GEMINI_ORDER_MAX_TOKENS) {
    return deny(400, '출력 길이 한도를 넘었습니다.');
  }

  if (!Array.isArray(input?.contents) || input.contents.length === 0) return deny(400, '요청 형식이 올바르지 않습니다.');
  const contents: Array<{ role: string; parts: Array<{ text: string }> }> = [];
  for (const c of input.contents) {
    const parts = textParts(c?.parts);
    if (!parts) return deny(400, '글로 된 요청만 보낼 수 있습니다.');
    contents.push({ role: c.role === 'model' ? 'model' : 'user', parts });
  }
  const system = input.systemInstruction === undefined ? undefined : textParts(input.systemInstruction?.parts);
  if (system === null) return deny(400, '글로 된 요청만 보낼 수 있습니다.');

  const generationConfig: Record<string, unknown> = { maxOutputTokens };
  for (const key of CONFIG_KEYS) if (config[key] !== undefined) generationConfig[key] = config[key];
  const body = { contents, ...(system ? { systemInstruction: { parts: system } } : {}), generationConfig };

  if (!OPEN_MODELS.has(model) || maxOutputTokens > OPEN_MAX_TOKENS) {
    const denied = await checkOrder(input.order, access);
    if (denied) return { ok: false, ...denied };
  } else if (JSON.stringify([system ?? '', contents]).length > OPEN_MAX_CHARS) {
    return deny(413, '요청이 너무 깁니다.');
  }
  return { ok: true, model, body };
}
