/** 상담 답변 — 이용 자격과 질문 횟수 테스트 (인메모리 PGlite, AI 호출은 대역). */
import { PGlite } from '@electric-sql/pglite';
import { drizzle, type PgliteDatabase } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { handleConsultReply, sanitizeHistory, type Generate } from './consultReply.ts';
import * as schema from './schema.ts';
import { codes, orders, type MyeongsikParams } from './schema.ts';

// 상담을 연 상태를 시험한다. 닫힌 상태는 consultClosed.test.ts
vi.mock('../src/lib/consult/plan.ts', async (original) => ({ ...(await original<object>()), CONSULT_OPEN: true }));

const myeongsik: MyeongsikParams = {
  pillars: { year: '戊辰', month: '甲子', day: '丙午', hour: '壬辰' },
  gender: 'male',
  daeunsu: 9,
  daeunDirection: 'forward',
  birthYear: 1988,
  timeUnknown: false,
};
const CODE = 'AB-CDEFGH';

describe('상담 답변', () => {
  let client: PGlite;
  let db: PgliteDatabase<typeof schema>;
  let codeId: string;
  beforeAll(async () => {
    client = new PGlite();
    db = drizzle(client, { schema });
    await migrate(db, { migrationsFolder: './drizzle' });
  });
  afterAll(() => client.close());
  beforeEach(async () => {
    await db.delete(codes);
    [{ id: codeId }] = await db.insert(codes).values({ code: CODE, myeongsik }).returning();
  });

  const pass = (consultStartedAt: Date | null = null) =>
    db.insert(orders).values({ orderNo: `c-${crypto.randomUUID()}`, paymentKey: 'pk', codeId, product: 'consult', status: 'paid', amount: 0, consultStartedAt }).returning();
  const order = (status: 'generated' | 'refunded' = 'generated') =>
    db.insert(orders).values({ orderNo: `o-${codeId}-${status}`, paymentKey: 'pk', codeId, product: 'premium', status, amount: 9900 }).returning();
  const used = async () => (await db.select().from(orders).where(eq(orders.codeId, codeId)))[0].followupUsed;
  const answer = (text: string | null) => vi.fn<Generate>(async () => (text === null ? null : { text }));

  it.each(['none', 'refunded'] as const)('구매 이력이 없거나 환불된 코드는 막고 AI를 부르지 않는다 (%s)', async (kind) => {
    if (kind === 'refunded') await order('refunded');
    const generate = answer('답');
    for (const body of [{ code: CODE, question: '이직?' }, { code: CODE, topicId: 'yearly' }]) {
      const out = await handleConsultReply(body, db, generate);
      expect([out.status, out.body.error]).toEqual([402, 'PREMIUM_REQUIRED']);
    }
    expect(generate).not.toHaveBeenCalled();
  });

  it('이용권은 첫 답변부터 7일 동안 횟수 없이 쓰고, 끝나면 막는다', async () => {
    await pass();
    const t0 = new Date('2026-12-26T00:00:00Z');
    const day = (n: number) => new Date(t0.getTime() + n * 86_400_000);
    const ask = (at: Date, text = '답') => handleConsultReply({ code: CODE, question: '이직?' }, db, answer(text), at);
    expect((await ask(t0, '[이용안내]\n안내')).body.access).toEqual({ kind: 'pass', endsAt: null });
    for (let i = 0; i < 5; i++) expect((await ask(day(i))).body).toMatchObject({ charged: false, access: { kind: 'pass', endsAt: day(7).toISOString() } });
    expect((await ask(day(7))).body.error).toBe('PASS_ENDED');
    await pass(null);
    expect((await ask(day(8))).body.access).toEqual({ kind: 'pass', endsAt: day(15).toISOString() });
  });

  it('답변에 실패하면 이용권 기간을 시작하지 않는다', async () => {
    await pass();
    await handleConsultReply({ code: CODE, question: '?' }, db, async () => {
      throw new Error('overloaded');
    });
    expect((await db.select().from(orders).where(eq(orders.codeId, codeId)))[0].consultStartedAt).toBeNull();
  });

  it('이용권이 있으면 리포트에 포함된 질문을 쓰지 않는다', async () => {
    await order();
    await pass();
    await handleConsultReply({ code: CODE, question: '?' }, db, answer('답'));
    expect((await db.select().from(orders).where(eq(orders.product, 'premium')))[0].followupUsed).toBe(0);
  });

  it('상담 노트를 이어서 넘기고 화면에 돌려준다', async () => {
    await pass();
    const generate = answer('<상담노트>\n핵심: 갈등\n</상담노트>\n[핵심확인]\n맞나요?');
    const out = await handleConsultReply({ code: CODE, question: '이직?', note: '고민: 이직' }, db, generate);
    expect(out.body).toMatchObject({ text: '맞나요?', stage: 'confirm', note: '핵심: 갈등' });
    expect(generate.mock.calls[0][0].messages.at(-1)?.content).toContain('고민: 이직');
  });

  it('질문 3회를 쓰면 막고, 주제 버튼은 계속 된다', async () => {
    await order();
    const generate = answer('답입니다');
    for (const left of [2, 1, 0]) {
      const out = await handleConsultReply({ code: CODE, question: '이직?' }, db, generate);
      expect(out.body).toMatchObject({ ok: true, text: '답입니다', charged: true, access: { kind: 'questions', remaining: left } });
    }
    expect((await handleConsultReply({ code: CODE, question: '이직?' }, db, generate)).body.error).toBe('QUESTIONS_EXHAUSTED');
    const topic = await handleConsultReply({ code: CODE, topicId: 'yearly' }, db, generate);
    expect(topic.body).toMatchObject({ ok: true, charged: false });
    expect(await used()).toBe(3);
  });

  it('동시에 보내도 포함된 횟수를 넘기지 않는다', async () => {
    await order();
    const out = await Promise.all(Array.from({ length: 5 }, () => handleConsultReply({ code: CODE, question: '?' }, db, answer('답'))));
    expect(out.filter((o) => o.status === 200)).toHaveLength(3);
    expect(await used()).toBe(3);
  });

  it('실패하거나 답하지 못하면 횟수를 돌려준다', async () => {
    await order();
    const failed = await handleConsultReply({ code: CODE, question: '?' }, db, async () => {
      throw new Error('overloaded');
    });
    expect(failed.body.error).toBe('AI_UNAVAILABLE');
    expect((await handleConsultReply({ code: CODE, question: '?' }, db, answer(null))).body).toMatchObject({ ok: true, charged: false });
    expect(await used()).toBe(0);
  });

  it('상황·핵심을 묻는 답변은 연속 6회까지 세지 않는다', async () => {
    await order();
    const ask = (clarifyStreak: number) => handleConsultReply({ code: CODE, question: '?', clarifyStreak }, db, answer('[상황파악]\n어느 쪽이세요?'));
    expect((await ask(0)).body).toMatchObject({ stage: 'ask', charged: false, text: '어느 쪽이세요?' });
    expect((await ask(5)).body.charged).toBe(false);
    expect((await ask(6)).body.charged).toBe(true);
    expect(await used()).toBe(1);
  });

  it('연도 간지가 틀리면 한 번 다시 쓰고 횟수는 한 번만 센다', async () => {
    await order();
    const generate = vi.fn<Generate>().mockResolvedValueOnce({ text: '2027년 갑자(甲子)년입니다' }).mockResolvedValueOnce({ text: '2027년 정미(丁未)년입니다' });
    const out = await handleConsultReply({ code: CODE, question: '내년?' }, db, generate);
    expect(out.body.text).toContain('정미');
    expect(generate).toHaveBeenCalledTimes(2);
    expect(await used()).toBe(1);
  });

  it('이용 안내만 한 답변은 세지 않는다', async () => {
    await order();
    const out = await handleConsultReply({ code: CODE, question: '환불?' }, db, answer('[이용안내]\n메일로 요청하세요.'));
    expect(out.body).toMatchObject({ text: '메일로 요청하세요.', charged: false });
    expect(await used()).toBe(0);
  });

  it('앞에서 계산한 다른 사람을 다음 질문에 이어 쓴다', async () => {
    await order();
    const wife = { birthDate: '1990-01-01', isLunar: false, gender: 'F', personName: '아내' };
    const first = await handleConsultReply({ code: CODE, question: '아내?' }, db, async () => ({ text: '답', people: [wife] }));
    expect(first.body.people).toEqual([wife]);
    const generate = answer('답');
    const next = await handleConsultReply({ code: CODE, question: '그럼?', people: [...(first.body.people as unknown[]), 'x'] }, db, generate);
    expect(generate.mock.calls[0][0].turn).toContain('[아내의 만세력 계산값]');
    expect(next.status).toBe(200);
  });

  it('빈 질문·없는 주제·너무 긴 질문은 거절한다', async () => {
    await order();
    for (const body of [{ code: CODE }, { code: CODE, topicId: 'none' }, { code: CODE, question: '가'.repeat(2001) }]) {
      expect((await handleConsultReply(body, db, answer('답'))).status).toBe(400);
    }
    expect(await used()).toBe(0);
  });

  it('앞 대화는 고객 말로 시작하고 역할이 번갈아 오게 정리한다', () => {
    expect(
      sanitizeHistory([{ role: 'model', text: '안내' }, { role: 'user', text: '이직?' }, { role: 'model', text: '답' }, { role: 'model', text: '더' }, null, { role: 'user', text: 3 }]),
    ).toEqual([{ role: 'user', content: '이직?' }, { role: 'assistant', content: '답\n\n더' }]);
    expect(sanitizeHistory('x')).toEqual([]);
  });
});
