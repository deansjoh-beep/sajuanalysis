/**
 * diary-batch 핵심 로직 — 의존성(대장·생성기·저장소·메일·시계)을 주입받아 테스트할 수 있게 분리했다.
 * 순서(HANDOFF_PHASE2 3-E): ① 정보 대기 재발송 ② 접수 → 생성 중 잠금 ③ 생성 ④ 자동 검사 ⑤ 업로드
 * ⑥ PDF 도착 메일 ⑦ 전달 완료. 실패하면 실패횟수 +1·메모 한 줄·접수로 되돌리고 10분·1시간 뒤 다시, 3회째면 예외 + 운영자 메일.
 *
 * 2027-01-02 부터 주문이 들어오는 대로 만든다(diary-batch watch). 밤 실행은 놓친 주문·입력 요청 재발송·오래된 파일 정리용.
 * 대장을 바꾸는 실행은 잠금(runLock.ts)을 쥔 하나뿐이다.
 *
 * 상품(9절): 신년운세 종합 묶음(PDF — 신년운세 + A5 5권 + 운세 캘린더)·다이어리 단품(DRY — A5 5권)·운세 캘린더(CAL, A4 가로 정확히 14쪽). 채널(유아이·스마트스토어)과 상관없이
 * `접수` 주문을 처리한다. 같은 사람(이름·성별·생년월일·양력음력·시각·이메일)이 한 번에 두 상품을 기다리면
 * 생성기를 한 번만 부르고(profile·용신 판단 한 번) 도착 메일도 한 통으로 합친다.
 *
 * 로그·요약에는 주문ID만 쓴다(이름·생년월일·연락처는 남기지 않는다).
 */
import { MARK } from '../smartstore/syncCore.ts';
import type { SheetTab } from '../../api/_lib/diary/googleSheets.ts';
import { DIARY_STATUS, INCLUDED_WITH_YEARLY, Ledger, kstNowIso, type LedgerRow } from '../../api/_lib/diary/ledger.ts';
import type { DiaryMailKind, DiaryMailParams } from '../../api/_lib/diary/email.ts';
import { FILES_BY_KIND, type FortuneFile } from '../../api/_lib/diary/storage.ts';
import { isFortuneKind, type FortuneKind } from '../../src/lib/diary/products.ts';

/** 생성기에 넘기는 주문 정보 — 대장 행에서 읽는다. */
export interface DiaryJob {
  orderId: string;
  code: string;
  product: FortuneKind;
  name: string;
  gender: string;
  birthDate: string;
  calendar: string;
  birthTime: string;
}

export interface GeneratedFiles {
  files: Partial<Record<FortuneFile, Buffer>>;
  /** 생성기 자체 검사(넘침·금지어·render --check 누락) 결과 — 비어 있어야 통과 */
  issues: string[];
}
/** @deprecated 이름 호환 */
export type GeneratedDiary = GeneratedFiles;

/** 엔진(PDF 렌더)이 아직 준비되지 않음 — 실패로 세지 않고 접수 상태로 남긴다. */
export class EngineNotReadyError extends Error {
  constructor(detail = 'PDF 엔진 준비 전') {
    super(detail);
    this.name = 'EngineNotReadyError';
  }
}

export interface BatchDeps {
  tab: SheetTab;
  /** 한 사람의 상품들을 한 번에 — profile·용신 판단은 한 번만 */
  generate: (person: DiaryJob, kinds: FortuneKind[]) => Promise<Partial<Record<FortuneKind, GeneratedFiles>>>;
  upload: (
    kind: FortuneKind,
    code: string,
    orderId: string,
    files: Partial<Record<FortuneFile, Buffer>>,
    name: string,
  ) => Promise<string>;
  sendMail: (kind: DiaryMailKind, to: string, p: DiaryMailParams) => Promise<boolean>;
  /** 전달 완료 후 Postgres 주문을 generated 로(환불 정책 판단용). 없으면 생략. */
  markGenerated?: (code: string, kind: FortuneKind) => Promise<void>;
  /** 90일 지난 PDF 삭제. 없으면 생략. */
  purgeOld?: () => Promise<number>;
  /** 예외(더 시도하지 않음)가 된 주문을 운영자에게 알린다. 없으면 생략. */
  alertOwner?: (orderId: string, reason: string) => Promise<void>;
  /** 이번 실행에서 만들 사람 수 — 감시는 1명씩 하고 대장을 다시 읽는다. 없으면 모두. */
  maxPeople?: number;
  siteUrl: string;
  now?: () => Date;
  log: (line: string) => void;
}

export interface BatchSummary {
  startedAt: string;
  delivered: number;
  /** 오늘(한국 날짜) 전달 완료한 주문 수 — 주문마다 따로 실행되므로 하루치는 대장에서 센다 */
  deliveredToday: number;
  failed: number;
  exceptions: number;
  waitingInfo: number;
  infoResent: number;
  skippedEngineNotReady: number;
  purgedFiles: number;
}

const RESEND_AFTER_MS = 48 * 3_600_000;
const RESEND_MARK = '[입력요청 재발송]';
const MAX_FAILURES = 3;
/** n번 실패한 주문을 다시 만들기까지 기다리는 시간 — 잠깐의 장애로 바로 예외가 되지 않게 */
const RETRY_DELAY_MS = [0, 10 * 60_000, 60 * 60_000];
/** 운세 캘린더는 정확히 14쪽(9절) */
export const CALENDAR_PAGES = 14;

/** 메모를 새로 쓸 때도 남기는 스마트스토어 표시(발주 확인·취소 요청·발송 처리) + 새 글 */
function withMarks(memo: string, text: string): string {
  const kept = memo.split(' / ').filter((p) => [MARK.confirmed, MARK.cancelRequested, MARK.dispatched, INCLUDED_WITH_YEARLY].some((m) => p.startsWith(m)));
  return [...kept, text].filter(Boolean).join(' / ');
}

const oneLine = (e: unknown) =>
  (e instanceof Error ? `${e.name}: ${e.message}` : String(e)).replace(/\s+/g, ' ').slice(0, 200);

const kindOfRow = (r: LedgerRow): FortuneKind | null => {
  const v = r.get('상품');
  return isFortuneKind(v) ? v : null;
};

/** 지금 만들 주문 — 접수 상태이고 실패 뒤 기다리는 시간이 지난 것 */
function isDue(r: LedgerRow, now: Date): boolean {
  if (r.get('상태') !== DIARY_STATUS.received) return false;
  const failures = Number(r.get('실패횟수')) || 0;
  const wait = RETRY_DELAY_MS[Math.min(failures, RETRY_DELAY_MS.length - 1)];
  const since = Date.parse(r.get('상태변경일시'));
  return !wait || !Number.isFinite(since) || now.getTime() - since >= wait;
}

/** 감시가 할 일이 있는가 — 만들 주문 또는 지난 실행이 중간에 끊겨 '생성 중'에 남은 주문 */
export function hasWork(ledger: Ledger, now = new Date()): boolean {
  return ledger.all().some((r) => kindOfRow(r) && (isDue(r, now) || r.get('상태') === DIARY_STATUS.generating));
}

function jobOf(r: LedgerRow, product: FortuneKind): DiaryJob {
  return {
    orderId: r.get('주문ID'),
    code: r.get('사주코드'),
    product,
    name: r.get('이름'),
    gender: r.get('성별'),
    birthDate: r.get('생년월일'),
    calendar: r.get('양력음력'),
    birthTime: r.get('태어난시각'),
  };
}

const personKey = (r: LedgerRow) =>
  (['이름', '성별', '생년월일', '양력음력', '태어난시각', '이메일'] as const).map((c) => r.get(c).trim()).join('|');

/** PDF 쪽수 — 페이지 객체(/Type /Page) 개수. 못 세면 0. */
export function countPdfPages(buf: Buffer): number {
  const text = buf.toString('latin1');
  return (text.match(/\/Type\s*\/Page(?![a-zA-Z])/g) || []).length;
}

/** 신년운세 리포트 최소 쪽수(표지 포함) — 이보다 짧으면 본문이 빠진 것 */
export const YEARLY_MIN_PAGES = 5;

/** 자동 검사(④) — 파일 빠짐, 쪽수(다이어리 4의 배수 / 캘린더 정확히 14쪽 / 신년운세 5쪽 이상) */
export function qualityIssues(kind: FortuneKind, out: GeneratedFiles): string[] {
  const issues = [...out.issues];
  for (const file of FILES_BY_KIND[kind]) {
    const buf = out.files[file];
    if (!buf) {
      issues.push(`${file} 파일 없음`);
      continue;
    }
    const pages = countPdfPages(buf);
    if (file === 'calendar') {
      if (pages !== CALENDAR_PAGES) issues.push(`${file} ${pages}쪽(정확히 ${CALENDAR_PAGES}쪽이어야 함)`);
    } else if (file === 'yearly') {
      if (pages < YEARLY_MIN_PAGES) issues.push(`${file} ${pages}쪽(${YEARLY_MIN_PAGES}쪽 이상이어야 함)`);
    } else if (pages === 0 || pages % 4 !== 0) issues.push(`${file} ${pages}쪽(4의 배수가 아님)`);
  }
  return issues;
}

export async function runBatch(deps: BatchDeps): Promise<BatchSummary> {
  const now = deps.now ?? (() => new Date());
  const summary: BatchSummary = {
    startedAt: kstNowIso(now()),
    delivered: 0,
    deliveredToday: 0,
    failed: 0,
    exceptions: 0,
    waitingInfo: 0,
    infoResent: 0,
    skippedEngineNotReady: 0,
    purgedFiles: 0,
  };
  const ledger = await Ledger.load(deps.tab);

  // ① 정보 대기 재발송 — 상태가 바뀐 지 48시간 지났고 아직 재발송하지 않은 주문(첫 메일 + 재발송 1회 = 최대 2회)
  for (const r of ledger.all().filter((x) => x.get('상태') === DIARY_STATUS.waitingInfo)) {
    const since = Date.parse(r.get('상태변경일시'));
    const memo = r.get('메모');
    if (memo.includes(RESEND_MARK) || !Number.isFinite(since) || now().getTime() - since < RESEND_AFTER_MS) continue;
    const to = r.get('이메일');
    const sent = to
      ? await deps.sendMail('infoRequest', to, {
          name: r.get('이름') || '고객',
          code: r.get('사주코드'),
          siteUrl: deps.siteUrl,
          product: kindOfRow(r) ?? 'PDF',
        })
      : false;
    await ledger.update(r, { 메모: `${memo ? `${memo} ` : ''}${RESEND_MARK} ${kstNowIso(now()).slice(0, 16)}${sent ? '' : ' 발송실패'}` });
    deps.log(`[정보대기] ${r.get('주문ID')} 입력 요청 재발송 ${sent ? '성공' : '실패'}`);
    if (sent) summary.infoResent++;
  }

  const fail = async (r: LedgerRow, error: unknown) => {
    const failures = (Number(r.get('실패횟수')) || 0) + 1;
    const next = failures >= MAX_FAILURES ? DIARY_STATUS.exception : DIARY_STATUS.received;
    await ledger.setStatus(r, next, { 실패횟수: String(failures), 메모: withMarks(r.get('메모'), oneLine(error)) }, now());
    summary.failed++;
    deps.log(`[실패] ${r.get('주문ID')} ${failures}회째 → ${next}: ${oneLine(error)}`);
    if (next === DIARY_STATUS.exception && deps.alertOwner) {
      await deps.alertOwner(r.get('주문ID'), oneLine(error)).catch((e) => deps.log(`[경고] ${r.get('주문ID')} 운영자 알림 실패: ${oneLine(e)}`));
    }
  };

  // 잠금을 쥔 실행은 하나뿐이므로, 시작할 때 '생성 중'인 주문은 지난 실행이 중간에 끊긴 것이다.
  for (const r of ledger.all().filter((x) => kindOfRow(x) && x.get('상태') === DIARY_STATUS.generating)) await fail(r, new Error('제작이 중간에 끊김'));

  // ②~⑦ 접수 주문 처리 — 사람 단위로 묶어 잠그고(접수 → 생성 중) 작업한다.
  const queue = ledger.all().filter((x) => isDue(x, now()));
  const groups = new Map<string, LedgerRow[]>();
  for (const r of queue) {
    if (!kindOfRow(r)) {
      // 실물·알 수 없는 상품은 이 배치가 만들지 않는다(5단계·듀엣 처리)
      deps.log(`[건너뜀] ${r.get('주문ID')} 상품 '${r.get('상품')}'은 PDF 배치 대상 아님`);
      continue;
    }
    const key = personKey(r);
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }

  for (const rows of [...groups.values()].slice(0, deps.maxPeople)) {
    for (const r of rows) await ledger.setStatus(r, DIARY_STATUS.generating, {}, now());
    const ids = rows.map((r) => r.get('주문ID')).join(', ');
    const kinds = [...new Set(rows.map((r) => kindOfRow(r)!))];
    deps.log(`[생성] ${ids} 시작 (${kinds.join('+')})`);

    let generated: Partial<Record<FortuneKind, GeneratedFiles>>;
    try {
      // 신년운세 표지에 다이어리 주문의 사주 코드가 찍히도록 다이어리 행을 앞세운다
      const lead = rows.find((r) => kindOfRow(r) === 'PDF') ?? rows[0];
      generated = await deps.generate(jobOf(lead, kindOfRow(lead)!), kinds);
    } catch (error) {
      if (error instanceof EngineNotReadyError) {
        for (const r of rows) await ledger.setStatus(r, DIARY_STATUS.received, { 메모: withMarks(r.get('메모'), `${error.message} — 대기 중`) }, now());
        summary.skippedEngineNotReady += rows.length;
        deps.log(`[대기] ${ids} ${error.message} — 접수 상태로 되돌림(실패로 세지 않음)`);
        continue;
      }
      for (const r of rows) await fail(r, error);
      continue;
    }

    // 상품별 검사·업로드 — 한 상품이 실패해도 다른 상품은 보낸다
    const done: Array<{ row: LedgerRow; kind: FortuneKind; link: string }> = [];
    for (const r of rows) {
      const kind = kindOfRow(r)!;
      try {
        const out = generated[kind];
        if (!out) throw new Error(`생성 결과 없음(${kind})`);
        const issues = qualityIssues(kind, out);
        if (issues.length) throw new Error(`자동 검사 실패 — ${issues.slice(0, 3).join(' / ')}`);
        const link = await deps.upload(kind, r.get('사주코드'), r.get('주문ID'), out.files, r.get('이름'));
        done.push({ row: r, kind, link });
      } catch (error) {
        await fail(r, error);
      }
    }
    if (!done.length) continue;

    // ⑥ 도착 메일 한 통 → ⑦ 전달 완료
    const first = done[0].row;
    const to = first.get('이메일');
    const mailed = to
      ? await deps.sendMail('delivered', to, {
          name: first.get('이름') || '고객',
          code: first.get('사주코드'),
          siteUrl: deps.siteUrl,
          product: done[0].kind,
          items: done.map((d) => ({ product: d.kind, code: d.row.get('사주코드') })),
        })
      : false;
    for (const d of done) {
      await ledger.setStatus(d.row, DIARY_STATUS.delivered, { PDF링크: d.link, 메모: withMarks(d.row.get('메모'), mailed ? '' : '도착 메일 발송 실패 — 확인 필요') }, now());
      if (deps.markGenerated) {
        await deps.markGenerated(d.row.get('사주코드'), d.kind).catch((e) => deps.log(`[경고] ${d.row.get('주문ID')} 주문 상태 갱신 실패: ${oneLine(e)}`));
      }
      summary.delivered++;
    }
    deps.log(`[생성] ${done.map((d) => d.row.get('주문ID')).join(', ')} 전달 완료${mailed ? '' : ' (메일 실패)'}${done.length > 1 ? ' — 메일 한 통' : ''}`);
  }

  // 90일 지난 파일 삭제
  if (deps.purgeOld) {
    try {
      summary.purgedFiles = await deps.purgeOld();
      if (summary.purgedFiles) deps.log(`[정리] 90일 지난 PDF ${summary.purgedFiles}개 삭제`);
    } catch (e) {
      deps.log(`[경고] 오래된 PDF 정리 실패: ${oneLine(e)}`);
    }
  }

  const today = kstNowIso(now()).slice(0, 10);
  summary.deliveredToday = ledger.all().filter((x) => x.get('상태') === DIARY_STATUS.delivered && x.get('상태변경일시').startsWith(today)).length;
  summary.waitingInfo = ledger.all().filter((x) => x.get('상태') === DIARY_STATUS.waitingInfo).length;
  summary.exceptions = ledger.all().filter((x) => x.get('상태') === DIARY_STATUS.exception).length;
  return summary;
}

/** '오늘' 요약 탭 내용(F) — 듀엣이 하루 보고를 만들 때 읽는다. */
export function summaryRows(s: BatchSummary): string[][] {
  return [
    ['항목', '값'],
    ['마지막 실행', s.startedAt],
    ['전달 완료', String(s.deliveredToday)],
    ['생성 실패(이번 실행)', String(s.failed)],
    ['엔진 준비 전 대기', String(s.skippedEngineNotReady)],
    ['정보 대기(전체)', String(s.waitingInfo)],
    ['입력 요청 재발송', String(s.infoResent)],
    ['예외(전체)', String(s.exceptions)],
    ['삭제한 오래된 PDF', String(s.purgedFiles)],
  ];
}
