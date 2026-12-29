import { describe, expect, it, vi } from 'vitest';
import { OPEN_MAX_CHARS } from './claude-guard.ts';
import { guardGeminiRequest } from './gemini-guard.ts';

const order = { code: 'QQ-100005', orderId: '11111111-2222-3333-4444-555555555555' };
const free = {
  model: 'gemini-2.5-flash',
  contents: [{ role: 'user', parts: [{ text: 'u' }] }],
  systemInstruction: { parts: [{ text: 's' }] },
  generationConfig: { temperature: 0.7, maxOutputTokens: 16_384, thinkingConfig: { thinkingBudget: 0 } },
};
const paid = { ...free, model: 'gemini-2.5-pro', generationConfig: { maxOutputTokens: 32_768, temperature: 0.5, topP: 0.9 } };
const run = (body: any, isAdmin = false, eligible = false) =>
  guardGeminiRequest(body, { isAdmin, canGenerate: vi.fn(async () => eligible) });

describe('Gemini 프록시 잠금', () => {
  it('무료 화면 요청은 주문 없이 그대로 통과한다', async () => {
    const { model, ...body } = free;
    expect(await run(free)).toEqual({ ok: true, model, body });
  });
  it('pro 모델과 긴 출력은 주문이나 관리자 토큰이 있어야 한다', async () => {
    const longFlash = { ...paid, model: 'gemini-2.5-flash' };
    for (const body of [paid, longFlash]) {
      expect(await run(body)).toMatchObject({ ok: false, status: 401 });
      expect(await run({ ...body, order })).toMatchObject({ ok: false, status: 403 });
      expect(await run({ ...body, order }, false, true)).toMatchObject({ ok: true });
      expect(await run(body, true)).toMatchObject({ ok: true });
    }
  });
  it('주문 정보와 추가 과금 항목은 구글로 보내지 않는다', async () => {
    const r = await run({ ...paid, order, tools: [{ googleSearch: {} }], cachedContent: 'x', generationConfig: { ...paid.generationConfig, candidateCount: 8 } }, false, true);
    expect(JSON.stringify(r)).not.toMatch(/order|tools|cachedContent|candidateCount/);
  });
  it('출력 길이를 안 적으면 기본 한도를 붙이고, 한도를 넘으면 관리자도 거절한다', async () => {
    expect(await run({ ...free, generationConfig: undefined })).toMatchObject({ body: { generationConfig: { maxOutputTokens: 8192 } } });
    expect(await run({ ...paid, generationConfig: { maxOutputTokens: 65_536 } }, true)).toMatchObject({ ok: false, status: 400 });
  });
  it('목록 밖 모델, 글이 아닌 입력, 너무 긴 입력은 거절한다', async () => {
    expect(await run({ ...free, model: 'gemini-3-pro' }, true)).toMatchObject({ ok: false, status: 400 });
    expect(await run({ ...free, contents: [{ parts: [{ fileData: { fileUri: 'https://x' } }] }] })).toMatchObject({ ok: false, status: 400 });
    expect(await run({ ...free, contents: [{ parts: [{ text: 'x'.repeat(OPEN_MAX_CHARS) }] }] })).toMatchObject({ ok: false, status: 413 });
  });
});
