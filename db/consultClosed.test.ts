/** 판매 전에는 누구에게도 상담을 열지 않는다. */
import { expect, it, vi } from 'vitest';
import type { Db } from './client.ts';
import { handleConsultStart } from './consult.ts';
import { handleConsultReply } from './consultReply.ts';
import { CONSULT_OPEN, CONSULT_SALE_START } from '../src/lib/consult/plan.ts';

it.skipIf(CONSULT_OPEN)('상담을 닫은 동안에는 DB와 AI를 쓰지 않고 거절한다', async () => {
  expect(CONSULT_SALE_START).toBeNull();
  const db = {} as Db; // 손대면 오류가 난다
  const generate = vi.fn();
  for (const out of [
    await handleConsultStart({ code: 'AB-CDEFGH' }, db),
    await handleConsultStart({ myeongsik: {} }, db),
    await handleConsultReply({ code: 'AB-CDEFGH', question: '올해 이직해도 될까요?' }, db, generate),
    await handleConsultReply({ code: 'AB-CDEFGH', topicId: 'any' }, db, generate),
  ]) {
    expect(out).toMatchObject({ status: 403, body: { error: 'CONSULT_CLOSED' } });
  }
  expect(generate).not.toHaveBeenCalled();
});
