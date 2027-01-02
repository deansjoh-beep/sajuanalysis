/**
 * 운세 다이어리 주문 대장·승인 경로 테스트 — 메모리 시트 + 인메모리 PGlite + 가짜 토스.
 * HANDOFF_PHASE2 §5-2: 시각 모름 / 정보 누락 / 중복 요청 / 대장 실패(자동 취소).
 */
import { confirmPaymentAndPersist } from '../../../db/payment.ts';
import { PGlite } from '@electric-sql/pglite';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { TossClient, TossPaymentResult } from '../toss.ts';
import * as schema from '../../../db/schema.ts';
import { orders, type MyeongsikParams } from '../../../db/schema.ts';
import type { Db } from '../../../db/client.ts';
import type { SheetTab } from './googleSheets.ts';
import { DIARY_STATUS, LEDGER_COLUMNS, Ledger, kstNowIso, normalizeDiaryInfo, publicStage, recordUiOrder } from './ledger.ts';
import { buildDiaryMail, diaryCodeLink } from './email.ts';
import { handleDiaryConfirm, handleDiaryInfo, handleDiaryIntent, handleDiaryStatus, prepareIncludedCalendar } from './handlers.ts';
import { createDiaryIntent, verifyDiaryIntent, type DiaryIntent } from './intent.ts';
import { recordSmartstoreOrder, smartstoreKindOf } from './smartstore.ts';

process.env.DIARY_INTENT_SECRET = 'test-intent-secret';

function memoryTab(header: readonly string[] = LEDGER_COLUMNS, opts: { failAppend?: boolean } = {}) {
  const rows: string[][] = [[...header]];
  const tab: SheetTab = {
    async readAll() {
      return rows.map((r) => [...r]);
    },
    async append(row) {
      if (opts.failAppend) throw new Error('시트 쓰기 실패 (테스트)');
      rows.push([...row]);
    },
    async updateCells(rowNumber, cells) {
      const r = rows[rowNumber - 1];
      for (const [i, v] of Object.entries(cells)) r[Number(i)] = v;
    },
    async overwrite(next) {
      rows.splice(0, rows.length, ...next);
    },
  };
  const col = (name: string, rowIdx: number) => rows[rowIdx][header.indexOf(name)];
  return { tab, rows, col };
}

function fakeToss() {
  const calls = { confirm: 0, cancel: 0 };
  const toss: TossClient = {
    async confirmPayment(input) {
      calls.confirm++;
      return { paymentKey: input.paymentKey, orderId: input.orderId, status: 'DONE', totalAmount: input.amount } as TossPaymentResult;
    },
    async cancelPayment(paymentKey) {
      calls.cancel++;
      return { paymentKey, orderId: '', status: 'CANCELED', totalAmount: 0 } as TossPaymentResult;
    },
  };
  return { toss, calls };
}

const FULL = {
  name: '홍길동',
  gender: '여',
  birthDate: '1990-05-17',
  calendar: '양력',
  birthTime: '07:30',
  phone: '010-1234-5678',
  email: 'buyer@example.com',
};

const myeongsik: MyeongsikParams = {
  pillars: { year: '庚午', month: '辛巳', day: '甲子', hour: '戊辰' },
  gender: 'female',
  daeunsu: 5,
  daeunDirection: 'backward',
  birthYear: 1990,
  timeUnknown: false,
};

describe('normalizeDiaryInfo', () => {
  it('정상 입력 — 빠짐 없음, 휴대폰 하이픈 정규화', () => {
    const { info, missing } = normalizeDiaryInfo({ ...FULL, phone: '01012345678' });
    expect(missing).toEqual([]);
    expect(info.phone).toBe('010-1234-5678');
  });
  it('시각 모름은 빠진 정보가 아니다', () => {
    expect(normalizeDiaryInfo({ ...FULL, birthTime: '모름' }).missing).toEqual([]);
  });
  it('형식이 틀린 값은 빠진 정보로 본다', () => {
    const { missing } = normalizeDiaryInfo({ ...FULL, birthDate: '1990/5/17', gender: 'X', birthTime: '25:00' });
    expect(missing).toEqual(['성별', '생년월일', '태어난시각']);
  });
});

describe('주문 대장', () => {
  it('열 이름이 하나라도 없으면 거부', async () => {
    const { tab } = memoryTab(LEDGER_COLUMNS.filter((c) => c !== '메모'));
    await expect(Ledger.load(tab)).rejects.toThrow('메모');
  });

  it('열 순서가 달라도 이름으로 찾아 쓴다', async () => {
    const shuffled = [...LEDGER_COLUMNS].reverse();
    const { tab, col } = memoryTab(shuffled);
    const { info } = normalizeDiaryInfo(FULL);
    await recordUiOrder(tab, { channelOrderNo: 'dy-1', amount: 19900, product: 'PDF', code: 'AB-CDEFGH', info, missing: [] });
    expect(col('사주코드', 1)).toBe('AB-CDEFGH');
    expect(col('상태', 1)).toBe('접수');
  });

  it('주문ID는 UI-YYYYMMDD-#### 일련번호, 같은 결제 두 번이면 행 하나', async () => {
    const { tab, rows } = memoryTab();
    const { info } = normalizeDiaryInfo(FULL);
    const paidAt = new Date('2026-12-21T05:00:00Z'); // KST 14:00
    const a = await recordUiOrder(tab, { channelOrderNo: 'dy-a', amount: 19900, product: 'PDF', code: 'AB-AAAAAA', info, missing: [], paidAt });
    const b = await recordUiOrder(tab, { channelOrderNo: 'dy-b', amount: 19900, product: 'PDF', code: 'AB-BBBBBB', info, missing: [], paidAt });
    const again = await recordUiOrder(tab, { channelOrderNo: 'dy-a', amount: 19900, product: 'PDF', code: 'AB-AAAAAA', info, missing: [], paidAt });
    expect(a.orderId).toBe('UI-20261221-0001');
    expect(b.orderId).toBe('UI-20261221-0002');
    expect(again).toEqual({ orderId: 'UI-20261221-0001', status: '접수', created: false });
    expect(rows).toHaveLength(3);
  });

  it('생성에 필요한 정보가 빠지면 정보 대기 + 메모', async () => {
    const { tab, col } = memoryTab();
    const { info, missing } = normalizeDiaryInfo({ ...FULL, birthDate: '' });
    const r = await recordUiOrder(tab, { channelOrderNo: 'dy-x', amount: 19900, product: 'PDF', code: 'AB-XXXXXX', info, missing });
    expect(r.status).toBe(DIARY_STATUS.waitingInfo);
    expect(col('메모', 1)).toContain('생년월일');
  });

  it('KST 시각 문자열', () => {
    expect(kstNowIso(new Date('2026-12-21T12:30:00Z'))).toBe('2026-12-21T21:30:00+09:00');
  });

  it('공개 진행 단계 매핑', () => {
    expect(publicStage('접수')).toBe('received');
    expect(publicStage('생성 중')).toBe('generating');
    expect(publicStage('전달 완료')).toBe('ready');
    expect(publicStage('예외')).toBe('problem');
  });
});

describe('안내 메일 문구', () => {
  it('사주 코드는 링크의 #fragment 로만 들어간다', () => {
    expect(diaryCodeLink('https://yuai.kr/', 'AB-CDEFGH')).toBe('https://yuai.kr/?tab=lookup#code=AB-CDEFGH');
  });
  it('세 종류 제목이 지시서 문구와 같다', () => {
    const p = { name: '홍길동', code: 'AB-CDEFGH', siteUrl: 'https://yuai.kr' };
    expect(buildDiaryMail('received', p).subject).toBe('[유아이] 2027 신년운세 종합 묶음 주문이 접수됐어요');
    expect(buildDiaryMail('infoRequest', p).subject).toBe('[유아이] 신년운세 종합 묶음을 만들려면 태어난 정보가 필요해요');
    expect(buildDiaryMail('delivered', p).subject).toBe('[유아이] 홍길동님의 2027 신년운세 종합 묶음이 도착했어요');
    const text = buildDiaryMail('delivered', p).lines.join('\n');
    expect(text).toContain('신년운세, 다이어리 다섯 권, 운세캘린더를');
    expect(text).toContain('파일은 90일 동안 보관돼요.');
    expect(buildDiaryMail('received', p).lines.join('\n')).toContain('신년운세');
  });
  it('운세다이어리 단품은 신년운세를 말하지 않는다', () => {
    const p = { name: '홍길동', code: 'CD-EFGHJK', siteUrl: 'https://yuai.kr', product: 'DRY' as const };
    expect(buildDiaryMail('received', p).subject).toBe('[유아이] 2027 운세다이어리 주문이 접수됐어요');
    expect(buildDiaryMail('infoRequest', p).link).toBe('https://yuai.kr/diary-only#info=CD-EFGHJK');
    expect(buildDiaryMail('delivered', p).lines[2]).toBe('다이어리는 A5 양면으로 인쇄하면 돼요. 파일은 90일 동안 보관돼요.');
    for (const k of ['received', 'delivered'] as const) expect(buildDiaryMail(k, p).lines.join(' ')).not.toContain('신년운세');
  });
  it('운세 캘린더는 "다이어리" 자리를 "운세 캘린더"로', () => {
    const p = { name: '홍길동', code: 'CD-EFGHJK', siteUrl: 'https://yuai.kr', product: 'CAL' as const };
    expect(buildDiaryMail('received', p).subject).toBe('[유아이] 2027 운세캘린더 주문이 접수됐어요');
    expect(buildDiaryMail('received', p).lines[1]).toMatch(/^지금 바로 운세캘린더를 만들기 시작해요\. 보통 10분 안에/);
    expect(buildDiaryMail('received', p).lines[2]).toContain('https://yuai.kr/?tab=lookup#code=CD-EFGHJK');
    expect(buildDiaryMail('infoRequest', p).subject).toBe('[유아이] 운세캘린더를 만들려면 태어난 정보가 필요해요');
    expect(buildDiaryMail('infoRequest', p).link).toBe('https://yuai.kr/calendar#info=CD-EFGHJK');
    expect(buildDiaryMail('delivered', p).subject).toBe('[유아이] 홍길동님의 2027 운세캘린더가 도착했어요');
  });
  it('두 상품을 같이 받으면 메일 한 통에 두 링크', () => {
    const m = buildDiaryMail('delivered', {
      name: '홍길동', code: 'AB-CDEFGH', siteUrl: 'https://yuai.kr',
      items: [{ product: 'PDF', code: 'AB-CDEFGH' }, { product: 'CAL', code: 'CD-EFGHJK' }],
    });
    expect(m.subject).toBe('[유아이] 홍길동님의 2027 신년운세 종합 묶음과 운세캘린더가 도착했어요');
    const text = m.lines.join('\n');
    expect(text).toContain('#code=AB-CDEFGH');
    expect(text).toContain('#code=CD-EFGHJK');
  });
});

describe('승인 경로 (handleDiaryConfirm)', () => {
  let client: PGlite;
  let db: Db;

  beforeAll(async () => {
    client = new PGlite();
    const d = drizzle(client, { schema });
    await migrate(d, { migrationsFolder: './drizzle' });
    db = d as unknown as Db;
  });
  afterAll(async () => {
    await client.close();
  });

  // 출시 기념가 기간 중의 한 시각(테스트 시계)
  const LAUNCH = new Date('2027-01-10T12:00:00+09:00');
  const body = (intent: DiaryIntent, diary: Record<string, unknown> = FULL, ms: MyeongsikParams | null = myeongsik) => ({
    paymentKey: `pk-${intent.orderId}`,
    orderId: intent.orderId,
    amount: intent.amount,
    diary,
    myeongsik: ms,
  });
  const deps = (tab: SheetTab, toss: TossClient, now: Date = LAUNCH) => ({ db, toss, siteUrl: null, tab, now: () => now });

  it('정상 결제 → 코드 발급 + 대장 접수(실제 결제 금액)', async () => {
    const { tab, col } = memoryTab();
    const { toss, calls } = fakeToss();
    const out = await handleDiaryConfirm(body(createDiaryIntent('PDF', LAUNCH)), deps(tab, toss));
    expect(out.status).toBe(200);
    expect(out.body.stage).toBe('received');
    expect(col('사주코드', 1)).toBe(out.body.code);
    expect(col('금액', 1)).toBe('9900');
    expect(col('상품', 1)).toBe('PDF');
    expect(calls).toEqual({ confirm: 1, cancel: 0 });
  });

  it('시각 모름 → 태어난시각 "모름"으로 접수', async () => {
    const { tab, col } = memoryTab();
    const { toss } = fakeToss();
    const out = await handleDiaryConfirm(
      body(createDiaryIntent('PDF', LAUNCH), { ...FULL, birthTime: '모름' }, { ...myeongsik, pillars: { ...myeongsik.pillars, hour: null }, timeUnknown: true }),
      deps(tab, toss),
    );
    expect(out.body.stage).toBe('received');
    expect(col('태어난시각', 1)).toBe('모름');
  });

  it('중복 요청 → 토스 재승인 없이 같은 코드, 대장 행 하나', async () => {
    const { tab, rows } = memoryTab();
    const { toss, calls } = fakeToss();
    const intent = createDiaryIntent('PDF', LAUNCH);
    const first = await handleDiaryConfirm(body(intent), deps(tab, toss));
    const second = await handleDiaryConfirm(body(intent), deps(tab, toss));
    expect(second.body.code).toBe(first.body.code);
    expect(second.body.alreadyProcessed).toBe(true);
    expect(calls.confirm).toBe(1);
    expect(rows).toHaveLength(2);
  });

  it('정보 누락 → 정보 대기, 정보 입력 후 접수로', async () => {
    const { tab, col } = memoryTab();
    const { toss } = fakeToss();
    const out = await handleDiaryConfirm(body(createDiaryIntent('PDF', LAUNCH), { ...FULL, birthDate: '', calendar: '' }, null), deps(tab, toss));
    expect(out.body.stage).toBe('waitingInfo');
    const code = String(out.body.code);

    const before = await handleDiaryStatus(code, tab);
    expect(before.body).toMatchObject({ found: true, stage: 'waitingInfo' });
    expect(JSON.stringify(before.body)).not.toContain('홍길동'); // 개인정보 미노출

    const filled = await handleDiaryInfo({ code, diary: { birthDate: '1990-05-17', calendar: '음력', gender: '여', birthTime: '모름' }, myeongsik }, db, tab);
    expect(filled.status).toBe(200);
    expect(col('상태', 1)).toBe('접수');
    expect(col('양력음력', 1)).toBe('음력');
    expect(col('이름', 1)).toBe('홍길동'); // 기존 값 유지

    const changed = Date.parse(col('상태변경일시', 1));
    const delayedAt = async (min: number) => (await handleDiaryStatus(code, tab, new Date(changed + min * 60_000))).body.delayed;
    expect([await delayedAt(5), await delayedAt(31)]).toEqual([false, true]); // 30분 넘으면 지연 안내

    const again = await handleDiaryInfo({ code, diary: FULL }, db, tab);
    expect(again.status).toBe(409);
  });

  it('대장 기록 실패 → 결제 자동 취소 + 주문 refunded', async () => {
    const { tab } = memoryTab(LEDGER_COLUMNS, { failAppend: true });
    const { toss, calls } = fakeToss();
    const intent = createDiaryIntent('PDF', LAUNCH);
    await expect(handleDiaryConfirm(body(intent), deps(tab, toss))).rejects.toThrow('시트 쓰기 실패');
    expect(calls).toEqual({ confirm: 1, cancel: 1 });
    const [row] = await (db as any).select().from(orders).where(eq(orders.orderNo, intent.orderId));
    expect(row.status).toBe('refunded');
  });

  it('주문 금액과 다른 금액 → 토스 호출 없이 거부', async () => {
    const { tab } = memoryTab();
    const { toss, calls } = fakeToss();
    const intent = createDiaryIntent('PDF', LAUNCH); // 9,900원 주문에
    await expect(handleDiaryConfirm({ ...body(intent), amount: 19900 }, deps(tab, toss))).rejects.toThrow('결제 금액');
    await expect(handleDiaryConfirm({ ...body(intent), amount: 100 }, deps(tab, toss))).rejects.toThrow('결제 금액');
    expect(calls.confirm).toBe(0);
  });

  it('3/31 23:59 주문 → 4/1 0시 넘어 결제해도 9,900원으로 승인', async () => {
    const { tab, col } = memoryTab();
    const { toss, calls } = fakeToss();
    const intent = createDiaryIntent('PDF', new Date('2027-03-31T23:59:00+09:00'));
    expect(intent.amount).toBe(9900);
    const out = await handleDiaryConfirm(body(intent), deps(tab, toss, new Date('2027-04-01T00:00:30+09:00')));
    expect(out.status).toBe(200);
    expect(col('금액', 1)).toBe('9900');
    expect(calls.confirm).toBe(1);
  });

  it('운세 캘린더 결제 → 대장 상품 CAL·금액 4,900, Postgres 상품 calendar2027', async () => {
    const { tab, col } = memoryTab();
    const { toss } = fakeToss();
    const intent = createDiaryIntent('CAL', LAUNCH);
    const out = await handleDiaryConfirm(body(intent), deps(tab, toss));
    expect(out.body).toMatchObject({ ok: true, kind: 'CAL', stage: 'received' });
    expect([col('상품', 1), col('금액', 1)]).toEqual(['CAL', '4900']);
    const [row] = await (db as any).select().from(orders).where(eq(orders.orderNo, intent.orderId));
    expect(row.product).toBe('calendar2027');
    const st = await handleDiaryStatus(String(out.body.code), tab);
    expect(st.body).toMatchObject({ found: true, kind: 'CAL', stage: 'received' });
  });

  it('신년운세 결제 → 대장에 운세 캘린더 행(0원)이 같이 들어가고 그 코드로 상태가 보인다', async () => {
    const { tab, col, rows } = memoryTab();
    const { toss, calls } = fakeToss();
    const pay = async () => {
      const cal = await prepareIncludedCalendar('yearly2027', FULL, 'sj-y1', tab);
      expect(cal.error).toBeUndefined();
      return confirmPaymentAndPersist(db, toss, { orderNo: 'sj-y1', paymentKey: 'pk-y1', amount: 6900, product: 'yearly2027', myeongsik, afterPersist: cal.afterPersist });
    };
    const out = await pay();
    expect([col('상품', 1), col('금액', 1), col('상태', 1), col('사주코드', 1)]).toEqual(['CAL', '0', '접수', out.code]);
    expect(col('메모', 1)).toBe('2027 신년운세 구매에 포함');
    expect((await handleDiaryStatus(out.code, tab)).body).toMatchObject({ found: true, kind: 'CAL', stage: 'received' });
    await pay(); // 새로고침 재승인
    expect(rows).toHaveLength(2);
    expect(calls).toEqual({ confirm: 1, cancel: 0 });
  });

  it('신년운세 — 캘린더 정보가 모자라면 승인 전에 거부, 대장 기록 실패면 자동 취소, 다른 리포트는 그대로', async () => {
    const { tab } = memoryTab(LEDGER_COLUMNS, { failAppend: true });
    const { toss, calls } = fakeToss();
    expect((await prepareIncludedCalendar('yearly2027', undefined, 'sj-y2', tab)).error?.status).toBe(400);
    expect((await prepareIncludedCalendar('yearly2027', { ...FULL, email: '' }, 'sj-y2', tab)).error?.status).toBe(400);
    expect(await prepareIncludedCalendar('premium', undefined, 'sj-y2', tab)).toEqual({});
    const cal = await prepareIncludedCalendar('yearly2027', FULL, 'sj-y2', tab);
    await expect(
      confirmPaymentAndPersist(db, toss, { orderNo: 'sj-y2', paymentKey: 'pk-y2', amount: 6900, product: 'yearly2027', myeongsik, afterPersist: cal.afterPersist }),
    ).rejects.toThrow('시트 쓰기 실패');
    expect(calls).toEqual({ confirm: 1, cancel: 1 });
  });

  it('4/1 0시 주문 → 19,900원', async () => {
    const { tab, col } = memoryTab();
    const { toss } = fakeToss();
    const at = new Date('2027-04-01T00:00:00+09:00');
    const intent = createDiaryIntent('PDF', at);
    expect(intent.amount).toBe(19900);
    await handleDiaryConfirm(body(intent), deps(tab, toss, at));
    expect(col('금액', 1)).toBe('19900');
  });

  it('주문번호의 금액을 고치거나 시간이 지나면 토스 호출 없이 거부', async () => {
    const { tab } = memoryTab();
    const { toss, calls } = fakeToss();
    const intent = createDiaryIntent('PDF', new Date('2027-04-01T09:00:00+09:00')); // 19,900원
    const forged = intent.orderId.replace('-19900-', '-9900-');
    const r1 = await handleDiaryConfirm({ ...body(intent), orderId: forged, amount: 9900 }, deps(tab, toss, new Date('2027-04-01T09:01:00+09:00')));
    expect(r1).toMatchObject({ status: 400, body: { error: 'INTENT_INVALID' } });
    const r2 = await handleDiaryConfirm(body(intent), deps(tab, toss, new Date('2027-04-01T12:30:00+09:00')));
    expect(r2).toMatchObject({ status: 400, body: { error: 'INTENT_EXPIRED' } });
    const r3 = await handleDiaryConfirm({ ...body(intent), orderId: 'dy-made-up' }, deps(tab, toss));
    expect(r3).toMatchObject({ status: 400, body: { error: 'INTENT_INVALID' } });
    expect(calls.confirm).toBe(0);
  });
});

describe('결제 의도 발급 (handleDiaryIntent)', () => {
  it('운세 캘린더 — 4,900원 → 9,900원, 상품이 주문번호에 서명된다', () => {
    const a = handleDiaryIntent('CAL', new Date('2027-03-31T23:59:59+09:00'));
    const b = handleDiaryIntent('CAL', new Date('2027-04-01T00:00:00+09:00'));
    expect([a.body.amount, b.body.amount]).toEqual([4900, 9900]);
    expect(String(a.body.orderId)).toMatch(/^dc-/);
    const v = verifyDiaryIntent(String(a.body.orderId), new Date('2027-04-01T00:10:00+09:00'));
    expect([v.kind, v.amount]).toEqual(['CAL', 4900]);
    // 캘린더 주문번호를 다이어리로 바꾸면 서명이 깨진다
    expect(() => verifyDiaryIntent(String(a.body.orderId).replace(/^dc-/, 'dy-'))).toThrow();
    expect(handleDiaryIntent('NOPE').status).toBe(400);
  });

  it('지금 가격으로 금액을 고정한 주문번호', () => {
    const a = handleDiaryIntent('PDF', new Date('2027-03-31T23:59:59+09:00'));
    const b = handleDiaryIntent('PDF', new Date('2027-04-01T00:00:00+09:00'));
    expect(a.body.amount).toBe(9900);
    expect(b.body.amount).toBe(19900);
    expect(String(a.body.orderId)).toMatch(/^dy-[A-Za-z0-9_-]{6,64}$/); // 토스 orderId 규칙
    expect(String(a.body.orderId).length).toBeLessThanOrEqual(64);
    expect(verifyDiaryIntent(String(a.body.orderId), new Date('2027-04-01T00:30:00+09:00')).amount).toBe(9900);
  });
});

describe('스마트스토어 주문 → 대장 (상품 번호로 PDF/CAL 구분)', () => {
  const env = { SS_PRODUCT_ID_DIARY: '13967114144', SS_PRODUCT_ID_CAL: '13967149507' };
  const info = normalizeDiaryInfo(FULL).info;
  const paidAt = new Date('2026-12-22T10:00:00+09:00');

  it('상품 번호 → PDF / CAL / 모름', () => {
    expect(smartstoreKindOf('13967114144', env)).toBe('PDF');
    expect(smartstoreKindOf(13967149507, env)).toBe('CAL');
    expect(smartstoreKindOf('1', env)).toBeNull();
  });

  it('SS- 주문ID·채널·상품 열, 같은 상품주문번호는 한 번만', async () => {
    const { tab, col, rows } = memoryTab();
    const a = await recordSmartstoreOrder(tab, { productOrderNo: '2026122211111', productId: '13967149507', amount: 4900, paidAt, code: 'CD-EFGHJK', info, missing: [] }, env);
    expect(a).toMatchObject({ orderId: 'SS-20261222-0001', kind: 'CAL', status: '접수', created: true });
    expect([col('채널', 1), col('상품', 1), col('채널주문번호', 1)]).toEqual(['스마트스토어', 'CAL', '2026122211111']);
    const again = await recordSmartstoreOrder(tab, { productOrderNo: '2026122211111', productId: '13967149507', amount: 4900, paidAt, code: 'CD-EFGHJK', info, missing: [] }, env);
    expect(again.created).toBe(false);
    expect(rows).toHaveLength(2);
  });

  it('알 수 없는 상품 번호 → 예외 + 메모에 상품 번호', async () => {
    const { tab, col } = memoryTab();
    const r = await recordSmartstoreOrder(tab, { productOrderNo: 'x1', productId: '999', amount: 1000, paidAt, code: 'AB-CDEFGH', info, missing: [] }, env);
    expect(r.status).toBe('예외');
    expect(col('메모', 1)).toContain('999');
  });

  it('옵션 해석 실패 → 정보 대기', async () => {
    const { tab, col } = memoryTab();
    const r = await recordSmartstoreOrder(tab, { productOrderNo: 'x2', productId: '13967114144', amount: 9900, paidAt, code: 'AB-CDEFGH', info, missing: ['태어난시각'], notes: ['양력·음력 표기 없음 — 양력으로 봄'] }, env);
    expect(r.status).toBe('정보 대기');
    expect(col('메모', 1)).toContain('양력으로 봄');
  });
});
