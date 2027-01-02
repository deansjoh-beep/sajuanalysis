import { describe, expect, it } from 'vitest';
import type { SheetTab } from '../../api/_lib/diary/googleSheets.ts';
import { LEDGER_COLUMNS, Ledger } from '../../api/_lib/diary/ledger.ts';
import type { DiaryMailParams } from '../../api/_lib/diary/email.ts';
import { DIARY_EDITIONS } from '../../api/_lib/diary/storage.ts';
import type { FortuneKind } from '../../src/lib/diary/products.ts';
import {
  countPdfPages,
  EngineNotReadyError,
  hasWork,
  qualityIssues,
  runBatch,
  summaryRows,
  type BatchDeps,
  type DiaryJob,
  type GeneratedFiles,
} from './batchCore.ts';
import { generateFortune, myeongsikFromJob } from './generate.ts';

type Row = Partial<Record<(typeof LEDGER_COLUMNS)[number], string>>;

function memoryLedger(rows: Row[]) {
  const data: string[][] = [[...LEDGER_COLUMNS], ...rows.map((r) => LEDGER_COLUMNS.map((c) => r[c] ?? ''))];
  const tab: SheetTab = {
    async readAll() {
      return data.map((r) => [...r]);
    },
    async append(row) {
      data.push([...row]);
    },
    async updateCells(rowNumber, cells) {
      for (const [i, v] of Object.entries(cells)) data[rowNumber - 1][Number(i)] = v;
    },
    async overwrite() {},
  };
  const get = (rowIdx: number, col: (typeof LEDGER_COLUMNS)[number]) => data[rowIdx + 1][LEDGER_COLUMNS.indexOf(col)];
  return { tab, get };
}

const base: Row = {
  주문ID: 'UI-20261221-0001',
  채널: '유아이',
  상품: 'PDF',
  사주코드: 'AB-CDEFGH',
  이름: '홍길동',
  성별: '여',
  생년월일: '1990-05-17',
  양력음력: '양력',
  태어난시각: '07:30',
  이메일: 'buyer@example.com',
  상태: '접수',
  상태변경일시: '2026-12-21T14:00:00+09:00',
  실패횟수: '0',
};
const calRow: Row = { ...base, 주문ID: 'SS-20261221-0001', 채널: '스마트스토어', 상품: 'CAL', 사주코드: 'CD-EFGHJK' };

/** 페이지 객체 n개짜리 가짜 PDF */
const fakePdf = (pages: number) => Buffer.from(`%PDF-1.4\n<< /Type /Pages /Count ${pages} >>\n${'<< /Type /Page >>\n'.repeat(pages)}%%EOF`);
/** 종합 묶음 — 신년운세 + 5권 + 운세 캘린더 */
const diaryOut = (pages = 32): GeneratedFiles => ({
  files: { yearly: fakePdf(11), ...Object.fromEntries(DIARY_EDITIONS.map((e) => [e, fakePdf(pages)])), calendar: fakePdf(14) },
  issues: [],
});
const calOut = (pages = 14): GeneratedFiles => ({ files: { calendar: fakePdf(pages) }, issues: [] });

function deps(tab: SheetTab, over: Partial<BatchDeps> = {}) {
  const mails: Array<{ kind: string; to: string; p: DiaryMailParams }> = [];
  const logs: string[] = [];
  const generateCalls: FortuneKind[][] = [];
  const d: BatchDeps = {
    tab,
    generate: async (_person, kinds) => {
      generateCalls.push(kinds);
      return Object.fromEntries(kinds.map((k) => [k, k === 'PDF' ? diaryOut() : calOut()]));
    },
    upload: async (_kind, code, orderId) => `gs://bucket/diary/${code}/${orderId}/`,
    sendMail: async (kind, to, p) => {
      mails.push({ kind, to, p });
      return true;
    },
    siteUrl: 'https://yuai.kr',
    now: () => new Date('2026-12-21T12:00:00Z'), // KST 21:00
    log: (l) => logs.push(l),
    ...over,
  };
  return { d, mails, logs, generateCalls };
}

describe('diary-batch runBatch', () => {
  it('접수 → 생성 → 업로드 → 도착 메일 → 전달 완료', async () => {
    const { tab, get } = memoryLedger([base]);
    const { d, mails, logs } = deps(tab);
    const s = await runBatch(d);
    expect(s.delivered).toBe(1);
    expect(get(0, '상태')).toBe('전달 완료');
    expect(get(0, 'PDF링크')).toBe('gs://bucket/diary/AB-CDEFGH/UI-20261221-0001/');
    expect(mails.map((m) => [m.kind, m.to])).toEqual([['delivered', 'buyer@example.com']]);
    expect(logs.join('\n')).not.toContain('홍길동'); // 로그에 개인정보 없음
  });

  it('운세 캘린더(CAL) 주문도 같은 배치로 14쪽 → 전달 완료', async () => {
    const { tab, get } = memoryLedger([calRow]);
    const { d, mails } = deps(tab);
    await runBatch(d);
    expect(get(0, '상태')).toBe('전달 완료');
    expect(mails[0].p.items).toEqual([{ product: 'CAL', code: 'CD-EFGHJK' }]);
  });

  it('같은 사람이 PDF·CAL 을 같이 사면 생성 한 번, 메일 한 통에 두 상품', async () => {
    const { tab, get } = memoryLedger([base, calRow]);
    const { d, mails, generateCalls } = deps(tab);
    const s = await runBatch(d);
    expect(generateCalls).toEqual([['PDF', 'CAL']]);
    expect(mails).toHaveLength(1);
    expect(mails[0].p.items).toEqual([
      { product: 'PDF', code: 'AB-CDEFGH' },
      { product: 'CAL', code: 'CD-EFGHJK' },
    ]);
    expect(s.delivered).toBe(2);
    expect([get(0, '상태'), get(1, '상태')]).toEqual(['전달 완료', '전달 완료']);
  });

  it('전달 완료 때 스마트스토어 표시는 남기고 지난 오류 메모는 지운다', async () => {
    const { tab, get } = memoryLedger([{ ...calRow, 메모: '발주확인 완료 2026-12-22 / 렌더 오류 / 취소 요청 2026-12-22' }]);
    await runBatch(deps(tab).d);
    expect(get(0, '메모')).toBe('발주확인 완료 2026-12-22 / 취소 요청 2026-12-22');
  });

  it('다른 사람은 따로 만든다', async () => {
    const { tab } = memoryLedger([base, { ...calRow, 이름: '김철수', 이메일: 'other@example.com' }]);
    const { d, mails, generateCalls } = deps(tab);
    await runBatch(d);
    expect(generateCalls).toEqual([['PDF'], ['CAL']]);
    expect(mails).toHaveLength(2);
  });

  it('종합 묶음 주문은 신년운세·다이어리 5권·캘린더 7개를 올리고, 표지 코드는 다이어리 주문의 것', async () => {
    const { tab } = memoryLedger([calRow, base]); // 캘린더 행이 먼저 있어도
    const uploaded: string[][] = [];
    const leads: string[] = [];
    await runBatch(deps(tab, {
      generate: async (job) => { leads.push(job.code); return { PDF: diaryOut(), CAL: calOut() }; },
      upload: async (_k, code, _id, files) => { uploaded.push([code, ...Object.keys(files)]); return 'gs://b/diary/x/'; },
    }).d);
    expect(leads).toEqual(['AB-CDEFGH']);
    expect(uploaded).toEqual([['CD-EFGHJK', 'calendar'], ['AB-CDEFGH', 'yearly', 'annual', 'q1', 'q2', 'q3', 'q4', 'calendar']]);
  });

  it.each(['yearly', 'q3', 'calendar'] as const)('묶음에서 %s 가 빠지면 다이어리를 보내지 않는다', async (missing) => {
    const { tab, get } = memoryLedger([base]);
    const out = diaryOut();
    delete out.files[missing];
    const { d, mails } = deps(tab, { generate: async () => ({ PDF: out }) });
    await runBatch(d);
    expect(get(0, '상태')).toBe('접수');
    expect(get(0, '메모')).toContain(`${missing} 파일 없음`);
    expect(mails).toHaveLength(0);
  });

  it('캘린더가 14쪽이 아니면 그 주문만 실패, 다이어리는 전달', async () => {
    const { tab, get } = memoryLedger([base, calRow]);
    const { d, mails } = deps(tab, { generate: async () => ({ PDF: diaryOut(), CAL: calOut(13) }) });
    await runBatch(d);
    expect(get(0, '상태')).toBe('전달 완료');
    expect(get(1, '상태')).toBe('접수');
    expect(get(1, '메모')).toContain('13쪽');
    expect(mails[0].p.items).toEqual([{ product: 'PDF', code: 'AB-CDEFGH' }]);
  });

  it('생성 실패 → 접수로 되돌리고 10분·1시간 뒤 다시, 3회째 → 예외와 운영자 알림', async () => {
    const { tab, get } = memoryLedger([base]);
    let t = Date.parse('2026-12-21T12:00:00Z');
    let tries = 0;
    const alerts: string[][] = [];
    const failing = deps(tab, {
      generate: async () => { tries++; throw new Error('렌더 오류'); },
      now: () => new Date(t),
      alertOwner: async (...a) => { alerts.push(a); },
    }).d;
    const due = async () => hasWork(await Ledger.load(tab), new Date(t));
    await runBatch(failing);
    expect(get(0, '상태')).toBe('접수');
    expect(get(0, '실패횟수')).toBe('1');
    expect(get(0, '메모')).toContain('렌더 오류');
    t += 9 * 60_000;
    expect(await due()).toBe(false);
    await runBatch(failing);
    expect(tries).toBe(1);
    t += 60_000;
    expect(await due()).toBe(true);
    await runBatch(failing);
    expect([tries, get(0, '상태'), alerts.length]).toEqual([2, '접수', 0]);
    t += 59 * 60_000;
    expect(await due()).toBe(false);
    t += 60_000;
    const s = await runBatch(failing);
    expect(get(0, '상태')).toBe('예외');
    expect(get(0, '실패횟수')).toBe('3');
    expect(alerts).toEqual([['UI-20261221-0001', 'Error: 렌더 오류']]);
    expect(await due()).toBe(false);
    expect(s.exceptions).toBe(1);
  });

  it('자동 검사 실패도 생성 실패로 센다', async () => {
    const { tab, get } = memoryLedger([base]);
    await runBatch(deps(tab, { generate: async () => ({ PDF: { ...diaryOut(), issues: ['q2 37쪽 넘침'] } }) }).d);
    expect(get(0, '메모')).toContain('넘침');
    expect(get(0, '실패횟수')).toBe('1');
  });

  it('엔진 준비 전이면 실패로 세지 않고 접수로 남긴다', async () => {
    const { tab, get } = memoryLedger([base]);
    const s = await runBatch(deps(tab, { generate: async () => { throw new EngineNotReadyError(); } }).d);
    expect(get(0, '상태')).toBe('접수');
    expect(get(0, '실패횟수')).toBe('0');
    expect(s.skippedEngineNotReady).toBe(1);
  });

  it('정보 대기 48시간 경과 → 입력 요청 1회 재발송(상품 문구), 그 뒤로는 안 보냄', async () => {
    const { tab, get } = memoryLedger([
      { ...calRow, 상태: '정보 대기', 상태변경일시: '2026-12-19T10:00:00+09:00' }, // 59시간 전
      { ...base, 주문ID: 'UI-20261221-0002', 상태: '정보 대기', 상태변경일시: '2026-12-21T10:00:00+09:00' }, // 11시간 전
    ]);
    const { d, mails } = deps(tab);
    const s = await runBatch(d);
    expect(mails.map((m) => [m.kind, m.p.product])).toEqual([['infoRequest', 'CAL']]);
    expect(get(0, '메모')).toContain('[입력요청 재발송]');
    expect(s.waitingInfo).toBe(2);
    await runBatch(d);
    expect(mails).toHaveLength(1);
  });

  it('감시는 한 사람씩 만들고, 남은 주문이 있으면 할 일이 있다고 알린다', async () => {
    const { tab, get } = memoryLedger([base, { ...calRow, 이름: '김철수' }]);
    const { d, generateCalls } = deps(tab, { maxPeople: 1 });
    await runBatch(d);
    expect(generateCalls).toEqual([['PDF']]);
    expect([get(0, '상태'), get(1, '상태')]).toEqual(['전달 완료', '접수']);
    expect(hasWork(await Ledger.load(tab), d.now!())).toBe(true);
    const s = await runBatch(d);
    expect([s.delivered, s.deliveredToday]).toEqual([1, 2]);
    expect(hasWork(await Ledger.load(tab), d.now!())).toBe(false);
  });

  it("중간에 끊겨 '생성 중'에 남은 주문은 실패 1회로 세고 10분 뒤 다시 만든다", async () => {
    const { tab, get } = memoryLedger([{ ...base, 상태: '생성 중' }]);
    const { d, generateCalls } = deps(tab);
    expect(hasWork(await Ledger.load(tab), d.now!())).toBe(true);
    await runBatch(d);
    expect([get(0, '상태'), get(0, '실패횟수'), generateCalls.length]).toEqual(['접수', '1', 0]);
    await runBatch({ ...d, now: () => new Date('2026-12-21T12:10:00Z') });
    expect(get(0, '상태')).toBe('전달 완료');
  });

  it('실물·알 수 없는 상품은 이 배치에서 건드리지 않는다', async () => {
    const { tab, get } = memoryLedger([{ ...base, 상품: '실물' }]);
    const { d, generateCalls } = deps(tab);
    await runBatch(d);
    expect(generateCalls).toHaveLength(0);
    expect(get(0, '상태')).toBe('접수');
  });

  it('요약 탭 행', () => {
    const rows = summaryRows({ startedAt: 'x', delivered: 1, deliveredToday: 4, failed: 0, exceptions: 0, waitingInfo: 2, infoResent: 0, skippedEngineNotReady: 0, purgedFiles: 0 });
    expect(rows[0]).toEqual(['항목', '값']);
    expect(rows.find((r) => r[0] === '전달 완료')?.[1]).toBe('4');
    expect(rows.find((r) => r[0] === '정보 대기(전체)')?.[1]).toBe('2');
  });
});

describe('자동 검사(쪽수)', () => {
  it('쪽수를 센다', () => {
    expect(countPdfPages(fakePdf(14))).toBe(14);
  });
  it('다이어리 4의 배수 / 캘린더 정확히 14쪽', () => {
    expect(qualityIssues('PDF', diaryOut(32))).toEqual([]);
    expect(qualityIssues('PDF', diaryOut(30))[0]).toContain('4의 배수');
    expect(qualityIssues('PDF', { files: { ...diaryOut().files, yearly: fakePdf(2) }, issues: [] })[0]).toContain('yearly 2쪽');
    expect(qualityIssues('CAL', calOut(14))).toEqual([]);
    expect(qualityIssues('CAL', calOut(16))[0]).toContain('16쪽');
    expect(qualityIssues('CAL', { files: {}, issues: [] })[0]).toContain('파일 없음');
  });
});

describe('generate — 입력 검증', () => {
  const job: DiaryJob = { orderId: 'UI-1', code: 'AB-CDEFGH', product: 'PDF', name: 'x', gender: '여', birthDate: '1990-05-17', calendar: '양력', birthTime: '07:30' };

  it('정상 입력은 명식까지 계산하고, 두 상품 모두 엔진이 준비돼 작가 단계까지 간다', async () => {
    expect(myeongsikFromJob(job).pillars.day).toBe('壬午');
    // 실제 API 를 부르지 않도록 작가 자리에 멈춤 표시를 넣는다 — 여기까지 오면 엔진 준비 검사를 통과한 것
    const stop = async () => { throw new Error('작가 호출됨'); };
    const err = await generateFortune(job, ['PDF', 'CAL'], { llm: stop, reportLlm: stop }).catch((e) => e);
    expect(err).not.toBeInstanceOf(EngineNotReadyError);
    expect(String(err)).toContain('작가 호출됨');
  });

  it('시각 모름이면 시주 없이', () => {
    expect(myeongsikFromJob({ ...job, birthTime: '모름' }).pillars.hour).toBeNull();
  });

  it('깨진 입력은 일반 오류(실패로 셈)', async () => {
    await expect(generateFortune({ ...job, birthDate: '1990-02-30' }, ['CAL'])).rejects.toThrow('존재하지 않는 날짜');
    await expect(generateFortune({ ...job, birthTime: '' }, ['PDF'])).rejects.toThrow('태어난시각');
  });
});
