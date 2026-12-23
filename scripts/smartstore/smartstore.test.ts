/**
 * 스마트스토어 수집 — 가짜 커머스 API + 메모리 대장. 실제 API·시트·DB 를 부르지 않는다. 고객 정보는 모두 가짜.
 */
import bcrypt from 'bcryptjs';
import { describe, expect, it } from 'vitest';
import type { SheetTab } from '../../api/_lib/diary/googleSheets.ts';
import { LEDGER_COLUMNS } from '../../api/_lib/diary/ledger.ts';
import { CommerceApiError, QUOTA_LIMIT, clientSecretSign, createCommerceApi, toDetail, type ChangedStatus, type CommerceApi, type DispatchItem, type Fetch, type ProductOrderDetail } from './commerceApi.ts';
import { parseBirth, parseGender, parseOptions, parseTime, splitOptionText } from './options.ts';
import { MARK, mergeSummary, runSync, type IssueRequest, type SyncState } from './syncCore.ts';

const ENV = { SS_PRODUCT_ID_DIARY: '13967114144', SS_PRODUCT_ID_CAL: '13967149507' };
const NOW = new Date('2026-12-22T03:00:00Z'); // KST 12:00

function memoryTab() {
  const rows: string[][] = [[...LEDGER_COLUMNS]];
  const tab: SheetTab = {
    async readAll() { return rows.map((r) => [...r]); },
    async append(row) { rows.push([...row]); },
    async updateCells(rowNumber, cells) { const r = rows[rowNumber - 1]; for (const [i, v] of Object.entries(cells)) r[Number(i)] = v; },
    async overwrite(next) { rows.splice(0, rows.length, ...next); },
  };
  const col = (name: (typeof LEDGER_COLUMNS)[number]) => LEDGER_COLUMNS.indexOf(name);
  const get = (i: number, name: (typeof LEDGER_COLUMNS)[number]) => rows[i + 1]?.[col(name)] ?? '';
  return { tab, rows, get, count: () => rows.length - 1 };
}

const OPTION = '다이어리에 넣을 이름: 김하늘 / 생년월일과 양력·음력: 1990.5.17 양력 / 태어난 시각: 오전 7시 30분 / 성별: 여 / 다이어리 받을 이메일: sky@example.com';

function fakeApi(opts: { changes: ChangedStatus[]; details: Record<string, Partial<ProductOrderDetail>>; dispatchFail?: boolean; confirmFail?: string[] }) {
  const calls = { confirm: [] as string[][], dispatch: [] as DispatchItem[][], details: [] as string[][] };
  const api: CommerceApi = {
    async lastChanged() { return opts.changes; },
    async details(ids) {
      calls.details.push(ids);
      return ids.filter((id) => opts.details[id]).map((id) => ({
        productOrderId: id, productId: '13967114144', productOrderStatus: 'PAYED', productOption: OPTION, totalPaymentAmount: 9900,
        paymentDate: '2026-12-22T11:00:00.000+09:00', ordererTel: '010-1234-5678', claimType: '', confirmed: false, deliveryMethod: 'NOTHING', raw: {}, ...opts.details[id],
      }));
    },
    async confirm(ids) {
      calls.confirm.push(ids);
      const bad = opts.confirmFail ?? [];
      return { ok: ids.filter((i) => !bad.includes(i)), failed: ids.filter((i) => bad.includes(i)).map((id) => ({ id, reason: '테스트 실패' })) };
    },
    async dispatch(items) {
      calls.dispatch.push(items);
      return opts.dispatchFail
        ? { ok: [], failed: items.map((x) => ({ id: x.productOrderId, reason: '테스트 실패' })) }
        : { ok: items.map((x) => x.productOrderId), failed: [] };
    },
  };
  return { api, calls };
}

function deps(api: CommerceApi, tab: SheetTab, extra: Partial<Parameters<typeof runSync>[0]> = {}) {
  let state: SyncState = {};
  const issued: IssueRequest[] = [];
  const sms: Array<[string, string]> = [];
  return {
    issued, sms, getState: () => state,
    d: {
      api, tab, env: ENV, siteUrl: 'https://yuai.kr', now: () => NOW, log: () => {},
      issueCode: async (r: IssueRequest) => { issued.push(r); return 'AB-CDEFGH'; },
      loadState: async () => state, saveState: async (s: SyncState) => { state = s; },
      ...extra,
    },
  };
}

describe('토큰 서명 — 공식 사양', () => {
  it('base64(bcrypt(client_id_timestamp, secret)) — 풀면 bcrypt 해시이고 원문과 맞는다', () => {
    const secret = bcrypt.genSaltSync(10);
    const sign = clientSecretSign('client-a', secret, 1_700_000_000_000);
    const hashed = Buffer.from(sign, 'base64').toString('utf8');
    expect(hashed.startsWith(secret.slice(0, 29))).toBe(true);
    expect(bcrypt.compareSync('client-a_1700000000000', hashed)).toBe(true);
  });

  it('토큰 값은 주소가 아니라 본문(form, type=SELF, account_id 없음)으로 보내고, 만료 전엔 다시 받지 않는다', async () => {
    const urls: string[] = [];
    const inits: Array<Parameters<Fetch>[1]> = [];
    const fetchFn: Fetch = async (url, init) => {
      urls.push(url);
      inits.push(init);
      if (url.includes('/oauth2/token')) return { ok: true, status: 200, text: async () => JSON.stringify({ access_token: 't', expires_in: 10800 }) };
      return { ok: true, status: 200, text: async () => JSON.stringify({ data: { lastChangeStatuses: [{ productOrderId: '1', lastChangedType: 'PAYED' }] } }) };
    };
    const api = createCommerceApi({ clientId: 'id', clientSecret: bcrypt.genSaltSync(4), fetch: fetchFn, now: () => NOW.getTime() });
    await api.lastChanged(new Date(NOW.getTime() - 3_600_000), NOW);
    await api.lastChanged(new Date(NOW.getTime() - 3_600_000), NOW);
    const tokenCalls = urls.filter((u) => u.includes('/oauth2/token'));
    expect(tokenCalls).toHaveLength(1);
    expect(tokenCalls[0]).not.toContain('?'); // 주소에 넣으면 네이버가 시간당 1회로 제한한다
    expect(inits[0]?.headers?.['content-type']).toBe('application/x-www-form-urlencoded');
    const form = new URLSearchParams(inits[0]?.body);
    expect([...form.keys()].sort()).toEqual(['client_id', 'client_secret_sign', 'grant_type', 'timestamp', 'type']);
    expect([form.get('type'), form.get('grant_type')]).toEqual(['SELF', 'client_credentials']);
    expect(urls[1]).toContain('lastChangedFrom=2026-12-22T11%3A00%3A00.000%2B09%3A00');
  });

  it('요청량 초과(429)는 토큰·주문 호출 모두 쉬었다 다시 한다', async () => {
    const seen: Record<string, number> = {};
    const waits: number[] = [];
    const fetchFn: Fetch = async (url) => {
      const key = url.includes('/oauth2/token') ? 'token' : 'order';
      seen[key] = (seen[key] ?? 0) + 1;
      if (seen[key] <= 2) return { ok: false, status: 429, text: async () => JSON.stringify({ code: 'GW.RATE_LIMIT', message: '초과' }) };
      return { ok: true, status: 200, text: async () => JSON.stringify(key === 'token' ? { access_token: 't', expires_in: 10800 } : { data: [] }) };
    };
    const api = createCommerceApi({ clientId: 'id', clientSecret: bcrypt.genSaltSync(4), fetch: fetchFn, sleep: async (ms) => { waits.push(ms); } });
    await expect(api.details(['1'])).resolves.toEqual([]);
    expect(seen).toEqual({ token: 3, order: 3 });
    expect(waits).toEqual([1000, 2000, 1000, 2000]);
  });

  it('시간당 제한(QUOTA_LIMIT)은 다시 부르지 않는다', async () => {
    let orderCalls = 0;
    const fetchFn: Fetch = async (url) => {
      if (url.includes('/oauth2/token')) return { ok: true, status: 200, text: async () => JSON.stringify({ access_token: 't', expires_in: 10800 }) };
      orderCalls++;
      return { ok: false, status: 429, text: async () => JSON.stringify({ code: QUOTA_LIMIT, message: '초과' }) };
    };
    const api = createCommerceApi({ clientId: 'id', clientSecret: bcrypt.genSaltSync(4), fetch: fetchFn, sleep: async () => { throw new Error('쉬면 안 됨'); } });
    await expect(api.details(['1'])).rejects.toMatchObject({ code: QUOTA_LIMIT });
    expect(orderCalls).toBe(1);
  });

  it('오류 응답은 코드·메시지만 남긴다', async () => {
    const fetchFn: Fetch = async () => ({ ok: false, status: 401, text: async () => JSON.stringify({ code: 'GW.AUTHN', message: '인증 실패' }) });
    const api = createCommerceApi({ clientId: 'id', clientSecret: bcrypt.genSaltSync(4), fetch: fetchFn });
    await expect(api.details(['1'])).rejects.toThrow('인증 실패');
  });

  it('상세 응답 — { order, productOrder } 묶음에서 필요한 칸을 꺼낸다', () => {
    const d = toDetail({ order: { paymentDate: 'p', ordererTel: '010' }, productOrder: { productOrderId: 9, productId: 13967149507, productOrderStatus: 'PAYED', productOption: 'a: b', totalPaymentAmount: 4900 } });
    expect(d).toMatchObject({ productOrderId: '9', productId: '13967149507', productOption: 'a: b', totalPaymentAmount: 4900, ordererTel: '010', paymentDate: 'p' });
  });
});

describe('옵션 글 해석', () => {
  it('라벨: 값 / 라벨: 값 — 날짜 속 / 는 값에 붙인다', () => {
    expect(splitOptionText('이름: 가 / 생년월일: 1990/5/17 / 성별: 남')).toEqual([['이름', '가'], ['생년월일', '1990/5/17'], ['성별', '남']]);
  });

  it('날짜 여러 형태와 양력·음력', () => {
    expect(parseBirth('1985-03-15 양력', NOW)).toEqual({ date: '1985-03-15', calendar: '양력' });
    expect(parseBirth('1985.3.15', NOW)).toMatchObject({ date: '1985-03-15', calendar: '양력', note: expect.stringContaining('양력으로 봄') });
    expect(parseBirth('85년 3월 15일 음력', NOW)).toEqual({ date: '1985-03-15', calendar: '음력' });
    expect(parseBirth('19850315', NOW)?.date).toBe('1985-03-15');
    expect(parseBirth('850315 양력', NOW)).toEqual({ date: '1985-03-15', calendar: '양력' });
    expect(parseBirth('851315 양력', NOW)).toBeNull();
    expect(parseBirth('05.1.2', NOW)?.date).toBe('2005-01-02');
    expect(parseBirth('1985.2.30', NOW)).toBeNull();
    expect(parseBirth('삼월 십오일', NOW)).toBeNull();
  });

  it('시각 여러 형태', () => {
    expect(parseTime('09:30')).toBe('09:30');
    expect(parseTime('오전 9시 30분')).toBe('09:30');
    expect(parseTime('9시반')).toBe('09:30');
    expect(parseTime('오후 2시')).toBe('14:00');
    expect(parseTime('밤 10시')).toBe('22:00');
    expect(parseTime('오전 12시')).toBe('00:00');
    expect(parseTime('모름')).toBe('모름');
    expect(parseTime('잘 기억 안 나요 아침쯤')).toBeNull();
  });

  it('성별', () => {
    expect(parseGender('여자')).toBe('여');
    expect(parseGender('남성')).toBe('남');
    expect(parseGender('?')).toBe('');
  });

  it('다 맞으면 빠진 칸 없음, 이메일이 틀리면 정보 대기', () => {
    const ok = parseOptions(OPTION, '01012345678', NOW);
    expect(ok.missing).toEqual([]);
    expect(ok.info).toMatchObject({ name: '김하늘', birthDate: '1990-05-17', calendar: '양력', birthTime: '07:30', gender: '여', email: 'sky@example.com', phone: '010-1234-5678' });
    const bad = parseOptions(OPTION.replace('sky@example.com', 'sky@'), '', NOW);
    expect(bad.missing).toEqual(['이메일']);
    expect(bad.notes).toContain('이메일 형식이 틀림');
  });
});

describe('수집 한 회차', () => {
  it('결제 완료 → 대장 접수 + 코드 발급(명식 포함) + 발주 확인, 다음 회차엔 다시 넣지 않는다', async () => {
    const m = memoryTab();
    const { api, calls } = fakeApi({ changes: [{ productOrderId: 'P1', lastChangedType: 'PAYED' }], details: { P1: {} } });
    const t = deps(api, m.tab);
    const s = await runSync(t.d);
    expect(s.recorded).toBe(1);
    expect(m.count()).toBe(1);
    expect(m.get(0, '주문ID')).toBe('SS-20261222-0001');
    expect(m.get(0, '상태')).toBe('접수');
    expect(m.get(0, '상품')).toBe('PDF');
    expect(m.get(0, '사주코드')).toBe('AB-CDEFGH');
    expect(m.get(0, '메모')).toContain(MARK.confirmed);
    expect(t.issued[0]).toMatchObject({ productOrderId: 'P1', kind: 'PDF', amount: 9900 });
    expect(t.issued[0].info).not.toBeNull();
    expect(calls.confirm).toEqual([['P1']]);
    expect(t.getState().lastChangedTo).toBe(NOW.toISOString());

    const again = await runSync(t.d);
    expect(again.recorded).toBe(0);
    expect(m.count()).toBe(1);
    expect(calls.details).toHaveLength(1); // 이미 대장에 있으면 상세도 다시 보지 않는다
    expect(calls.confirm).toHaveLength(1); // 이미 확인한 주문은 다시 확인하지 않는다
  });

  it('옵션이 틀리면 정보 대기 + 빈 코드 + 문자 안내(링크 포함)', async () => {
    const m = memoryTab();
    const { api } = fakeApi({ changes: [{ productOrderId: 'P2', lastChangedType: 'PAYED' }], details: { P2: { productOption: OPTION.replace('오전 7시 30분', '아침쯤') } } });
    const sms: Array<[string, string]> = [];
    const t = deps(api, m.tab, { sms: async (to, text) => { sms.push([to, text]); } });
    await runSync(t.d);
    expect(m.get(0, '상태')).toBe('정보 대기');
    expect(t.issued[0].info).toBeNull();
    expect(sms).toHaveLength(1);
    expect(sms[0][0]).toBe('010-1234-5678');
    expect(sms[0][1]).toContain('https://yuai.kr/diary#info=AB-CDEFGH');
    expect(m.get(0, '메모')).toContain(MARK.smsSent);
  });

  it('문자 서비스가 없으면 메모에 "문자 미발송"', async () => {
    const m = memoryTab();
    const { api } = fakeApi({ changes: [{ productOrderId: 'P3', lastChangedType: 'PAYED' }], details: { P3: { productOption: '이름: 가' } } });
    await runSync(deps(api, m.tab).d);
    expect(m.get(0, '메모')).toContain('문자 미발송(문자 서비스 미설정)');
  });

  it('모르는 상품 번호는 예외 — 코드 발급·발주 확인 안 함', async () => {
    const m = memoryTab();
    const { api, calls } = fakeApi({ changes: [{ productOrderId: 'P4', lastChangedType: 'PAYED' }], details: { P4: { productId: '111' } } });
    const t = deps(api, m.tab);
    await runSync(t.d);
    expect(m.get(0, '상태')).toBe('예외');
    expect(m.get(0, '메모')).toContain('알 수 없는 상품 번호 111');
    expect(t.issued).toHaveLength(0);
    expect(calls.confirm).toHaveLength(0);
  });

  it('캘린더 상품 번호 → CAL', async () => {
    const m = memoryTab();
    const { api } = fakeApi({ changes: [{ productOrderId: 'P5', lastChangedType: 'PAYED' }], details: { P5: { productId: '13967149507', totalPaymentAmount: 4900 } } });
    await runSync(deps(api, m.tab).d);
    expect(m.get(0, '상품')).toBe('CAL');
  });

  it('결제 뒤 이미 취소된 주문은 넣지 않는다', async () => {
    const m = memoryTab();
    const { api } = fakeApi({ changes: [{ productOrderId: 'P6', lastChangedType: 'PAYED' }], details: { P6: { productOrderStatus: 'CANCELED' } } });
    await runSync(deps(api, m.tab).d);
    expect(m.count()).toBe(0);
  });

  it('상세 응답에 빠진 주문이 있으면 조회 위치를 옮기지 않는다', async () => {
    const m = memoryTab();
    const { api } = fakeApi({ changes: [{ productOrderId: 'P1', lastChangedType: 'PAYED' }, { productOrderId: 'P2', lastChangedType: 'PAYED' }], details: { P1: {} } });
    const t = deps(api, m.tab);
    await runSync(t.d);
    expect(m.count()).toBe(1);
    expect(t.getState()).toEqual({});
  });

  it('네이버에서 이미 발주 확인된 주문은 다시 확인하지 않는다', async () => {
    const m = memoryTab();
    const { api, calls } = fakeApi({ changes: [{ productOrderId: 'P1', lastChangedType: 'PAYED' }], details: { P1: { confirmed: true } } });
    await runSync(deps(api, m.tab).d);
    expect(m.get(0, '상태')).toBe('접수');
    expect(m.get(0, '메모')).toContain(MARK.confirmed);
    expect(calls.confirm).toHaveLength(0);
  });

  it('24시간 넘게 밀린 채 시간당 제한에 걸리면 조회한 구간까지만 처리하고 이어서 본다', async () => {
    const m = memoryTab();
    const f = fakeApi({ changes: [{ productOrderId: 'P1', lastChangedType: 'PAYED' }], details: { P1: {} } });
    let n = 0;
    const lastChanged: CommerceApi['lastChanged'] = async (from, to) => {
      if (n++) throw new CommerceApiError(429, QUOTA_LIMIT, '초과');
      return f.api.lastChanged(from, to);
    };
    const saved: SyncState[] = [];
    const last = new Date(NOW.getTime() - 30 * 3_600_000);
    const t = deps({ ...f.api, lastChanged }, m.tab, { loadState: async () => ({ lastChangedTo: last.toISOString() }), saveState: async (s) => { saved.push(s); } });
    expect((await runSync(t.d)).recorded).toBe(1);
    const at = new Date(saved[0].lastChangedTo!).getTime();
    expect(at).toBeGreaterThan(last.getTime());
    expect(at).toBeLessThan(NOW.getTime());
    expect(f.calls.details).toHaveLength(1); // 기록과 발주 확인이 상세 조회 한 번을 나눠 쓴다
  });

  it('메모에 표시가 없어도 네이버에서 확인된 주문이면 요청하지 않고 표시만 채운다', async () => {
    const m = memoryTab();
    const t = deps(fakeApi({ changes: [{ productOrderId: 'P1', lastChangedType: 'PAYED' }], details: { P1: {} } }).api, m.tab);
    await runSync(t.d);
    m.rows[1][LEDGER_COLUMNS.indexOf('메모')] = '';
    const next = fakeApi({ changes: [], details: { P1: { confirmed: true } } });
    await runSync({ ...t.d, api: next.api });
    expect(next.calls.confirm).toHaveLength(0);
    expect(m.get(0, '메모')).toContain(MARK.confirmed);
  });

  it('취소 요청은 상태를 그대로 두고 메모만', async () => {
    const m = memoryTab();
    const first = fakeApi({ changes: [{ productOrderId: 'P7', lastChangedType: 'PAYED' }], details: { P7: {} } });
    const t = deps(first.api, m.tab);
    await runSync(t.d);
    const second = fakeApi({ changes: [{ productOrderId: 'P7', lastChangedType: 'CLAIM_REQUESTED' }], details: {} });
    const s = await runSync({ ...t.d, api: second.api });
    expect(s.cancelRequests).toBe(1);
    expect(m.get(0, '상태')).toBe('접수');
    expect(m.get(0, '메모')).toContain(MARK.cancelRequested);
  });

  it('전달 완료 → 발송 처리 1번, 3번 실패하면 예외', async () => {
    const m = memoryTab();
    const a = fakeApi({ changes: [{ productOrderId: 'P8', lastChangedType: 'PAYED' }], details: { P8: {} } });
    const t = deps(a.api, m.tab);
    await runSync(t.d);
    m.rows[1][LEDGER_COLUMNS.indexOf('상태')] = '전달 완료';
    const ok = fakeApi({ changes: [], details: {} });
    await runSync({ ...t.d, api: ok.api });
    expect(ok.calls.dispatch[0][0]).toMatchObject({ productOrderId: 'P8', deliveryMethod: 'NOTHING' });
    expect(m.get(0, '메모')).toContain(MARK.dispatched);
    await runSync({ ...t.d, api: ok.api });
    expect(ok.calls.dispatch).toHaveLength(1); // 이미 처리한 주문은 다시 하지 않는다

    const m2 = memoryTab();
    const b = fakeApi({ changes: [{ productOrderId: 'P9', lastChangedType: 'PAYED' }], details: { P9: {} } });
    const t2 = deps(b.api, m2.tab);
    await runSync(t2.d);
    m2.rows[1][LEDGER_COLUMNS.indexOf('상태')] = '전달 완료';
    const bad = fakeApi({ changes: [], details: {}, dispatchFail: true });
    for (let i = 0; i < 3; i++) await runSync({ ...t2.d, api: bad.api });
    expect(m2.get(0, '상태')).toBe('예외');
    expect(m2.get(0, '메모').split(MARK.dispatchFailed).length - 1).toBe(3);
  });

  it('dry — 대장·API·조회 위치를 바꾸지 않는다', async () => {
    const m = memoryTab();
    const { api, calls } = fakeApi({ changes: [{ productOrderId: 'P10', lastChangedType: 'PAYED' }], details: { P10: {} } });
    const t = deps(api, m.tab, { dry: true });
    await runSync(t.d);
    expect(m.count()).toBe(0);
    expect(calls.confirm).toHaveLength(0);
    expect(t.getState()).toEqual({});
  });

  it("'오늘' 탭 — 배치 요약 줄은 두고 서버 줄만 바꾼다", () => {
    const merged = mergeSummary([['항목', '값'], ['전달 완료', '3'], ['스마트스토어 마지막 수집', 'old']], {
      startedAt: 'now', windowFrom: '', windowTo: '', changes: 0, recorded: 1, waitingInfo: 0, exceptions: 0, confirmed: 1, confirmFailed: 0, cancelRequests: 0, dispatched: 0, dispatchFailed: 0,
    });
    expect(merged.slice(0, 2)).toEqual([['항목', '값'], ['전달 완료', '3']]);
    expect(merged.filter((r) => r[0] === '스마트스토어 마지막 수집')).toEqual([['스마트스토어 마지막 수집', 'now']]);
  });
});
