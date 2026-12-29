import { describe, expect, it, vi } from 'vitest';
import { guardClaudeRequest, OPEN_MAX_CHARS } from './claude-guard.ts';

const orderId = '11111111-2222-3333-4444-555555555555';
const report = { model: 'claude-sonnet-5', max_tokens: 32_000, system: 's', messages: [{ role: 'user', content: 'u' }] };
const run = (body: any, isAdmin = false, eligible = false) => {
  const canGenerate = vi.fn(async () => eligible);
  return guardClaudeRequest(body, { isAdmin, canGenerate }).then((r) => ({ r, canGenerate }));
};

describe('Claude 프록시 잠금', () => {
  it('유료 리포트 모델은 주문도 관리자 토큰도 없으면 거절한다', async () => {
    const { r, canGenerate } = await run(report);
    expect(r).toMatchObject({ ok: false, status: 401 });
    expect(canGenerate).not.toHaveBeenCalled();
  });
  it('만들 수 있는 주문이면 통과, 아니면 거절', async () => {
    const body = { ...report, order: { code: 'QQ-100005', orderId } };
    expect((await run(body, false, true)).r).toEqual({ ok: true });
    expect((await run(body, false, false)).r).toMatchObject({ ok: false, status: 403 });
  });
  it('관리자는 주문 없이 통과하지만 길이 한도는 같다', async () => {
    expect((await run(report, true)).r).toEqual({ ok: true });
    expect((await run({ ...report, max_tokens: 64_000 }, true)).r).toMatchObject({ ok: false, status: 400 });
  });
  it('무료 화면 예비 모델은 주문 없이 되지만 길이를 제한한다', async () => {
    const free = { model: 'claude-sonnet-4-6', max_tokens: 4096, messages: [{ role: 'user', content: 'u' }] };
    expect((await run(free)).r).toEqual({ ok: true });
    expect((await run({ ...free, max_tokens: 32_000 })).r).toMatchObject({ ok: false, status: 400 });
    expect((await run({ ...free, system: 'x'.repeat(OPEN_MAX_CHARS) })).r).toMatchObject({ ok: false, status: 413 });
  });
  it('글이 아닌 입력(문서·그림 주소)은 거절한다', async () => {
    const messages = [{ role: 'user', content: [{ type: 'document', source: { type: 'url', url: 'https://x' } }] }];
    expect((await run({ ...report, messages }, true)).r).toMatchObject({ ok: false, status: 400 });
  });
  it('목록에 없는 모델은 관리자라도 거절한다', async () => {
    expect((await run({ ...report, model: 'claude-opus-5-6' }, true)).r).toMatchObject({ ok: false, status: 400 });
  });
});
