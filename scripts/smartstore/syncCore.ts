/**
 * 스마트스토어 주문 수집 한 회차 (HANDOFF_PHASE3 3-B·C·E·F) — 고정 IP 서버에서 10분마다.
 *
 *   ① 마지막 조회 이후 바뀐 주문(24시간 구간씩) → 결제 완료(PAYED)만 상세 조회
 *   ② 옵션 글 해석 → 사주 코드 발급 → 주문 대장 '접수' / '정보 대기' (+ 정보 대기면 문자 안내)
 *   ③ 발주 확인 — 성공하면 메모 "발주확인 완료". 실패분은 다음 회차에 다시
 *   ④ 취소 요청 → 상태는 그대로, 메모에 "취소 요청"(자동 승인 안 함 — 환불은 OWNER 결정)
 *   ⑤ '전달 완료' 스마트스토어 주문 → 발송 처리. 성공 메모 "발송처리 완료", 3회 실패면 '예외'
 *
 * 빠짐·중복 방지: 조회 끝 시각을 상태 파일에 저장하고 다음 회차는 그 5분 전부터 다시 본다(겹친 주문은
 * 대장 채널주문번호로 걸러진다). 회차가 실패하면 상태를 옮기지 않는다.
 * 로그에는 주문ID·상품주문번호만 남긴다(이름·연락처·생일 없음).
 */
import type { SheetTab } from '../../api/_lib/diary/googleSheets.ts';
import { DIARY_STATUS, Ledger, kstNowIso, type LedgerRow } from '../../api/_lib/diary/ledger.ts';
import { recordSmartstoreOrder, SMARTSTORE_CHANNEL, smartstoreKindOf } from '../../api/_lib/diary/smartstore.ts';
import { diaryInfoLink } from '../../api/_lib/diary/email.ts';
import { FORTUNE_PRODUCTS, type FortuneKind } from '../../src/lib/diary/products.ts';
import { CommerceApiError, QUOTA_LIMIT, MAX_WINDOW_MS, kstIsoMs, type CommerceApi } from './commerceApi.ts';
import { parseOptions } from './options.ts';
import type { DiaryOrderInfo } from '../../api/_lib/diary/ledger.ts';

export const MARK = {
  confirmed: '발주확인 완료',
  confirmFailed: '발주확인 실패',
  dispatched: '발송처리 완료',
  dispatchFailed: '발송처리 실패',
  cancelRequested: '취소 요청',
  smsSent: '문자 안내',
} as const;
export const MAX_DISPATCH_FAILURES = 3;
/** 다음 회차는 지난 끝 시각보다 이만큼 앞에서 시작(늦게 반영된 변경을 놓치지 않게) */
export const OVERLAP_MS = 5 * 60_000;
/** 상태 파일이 없을 때 처음 볼 구간 */
export const FIRST_RUN_LOOKBACK_MS = 24 * 3_600_000;

export interface SyncState {
  /** 지난 회차가 끝까지 조회한 시각(ISO) */
  lastChangedTo?: string;
}

export interface IssueRequest {
  productOrderId: string;
  kind: FortuneKind;
  amount: number;
  /** 생성에 필요한 정보가 다 있으면 명식까지 넣어 발급, 아니면 정보 입력 때 채울 빈 코드 */
  info: DiaryOrderInfo | null;
}

export interface SyncDeps {
  api: CommerceApi;
  tab: SheetTab;
  /** 사주 코드 발급(같은 상품주문번호면 같은 코드 — 멱등) */
  issueCode: (req: IssueRequest) => Promise<string>;
  /** 문자 발송 — 없으면 메모에 "문자 미발송"만 남긴다 */
  sms?: (to: string, text: string) => Promise<void>;
  siteUrl: string;
  env?: Record<string, string | undefined>;
  loadState: () => Promise<SyncState>;
  saveState: (s: SyncState) => Promise<void>;
  now?: () => Date;
  log: (line: string) => void;
  /** 대장·API 에 아무것도 쓰지 않고 할 일만 출력 */
  dry?: boolean;
}

export interface SyncSummary {
  startedAt: string;
  windowFrom: string;
  windowTo: string;
  changes: number;
  recorded: number;
  waitingInfo: number;
  exceptions: number;
  confirmed: number;
  confirmFailed: number;
  cancelRequests: number;
  dispatched: number;
  dispatchFailed: number;
}

const memoHas = (r: LedgerRow, mark: string) => r.get('메모').includes(mark);
const addMemo = (r: LedgerRow, text: string) => [r.get('메모'), text].filter(Boolean).join(' / ');
const countMark = (r: LedgerRow, mark: string) => r.get('메모').split(mark).length - 1;
const oneLine = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/\s+/g, ' ').slice(0, 120);

export function infoSmsText(kind: FortuneKind, link: string): string {
  return `[유아이] 주문하신 2027 ${FORTUNE_PRODUCTS[kind].noun} 제작에 필요한 정보가 비어 있거나 읽기 어려워요. 아래 링크에서 입력해 주시면 그날 밤 만들어 보내 드려요. ${link}`;
}

export async function runSync(deps: SyncDeps): Promise<SyncSummary> {
  const now = deps.now ?? (() => new Date());
  const env = deps.env ?? process.env;
  const forcedDelivery = (env.SS_DELIVERY_METHOD || '').trim();
  const end = now();
  const state = await deps.loadState();
  const last = state.lastChangedTo ? new Date(state.lastChangedTo) : null;
  const start = last ? new Date(last.getTime() - OVERLAP_MS) : new Date(end.getTime() - FIRST_RUN_LOOKBACK_MS);
  const s: SyncSummary = {
    startedAt: kstNowIso(end), windowFrom: kstIsoMs(start), windowTo: kstIsoMs(end), changes: 0, recorded: 0,
    waitingInfo: 0, exceptions: 0, confirmed: 0, confirmFailed: 0, cancelRequests: 0, dispatched: 0, dispatchFailed: 0,
  };

  // ① 바뀐 주문
  const changes = [];
  let covered = end; // 여기까지 조회했다 — 다음 회차는 여기서 이어 본다
  for (let from = start; from < end; from = new Date(from.getTime() + MAX_WINDOW_MS)) {
    const to = new Date(Math.min(end.getTime(), from.getTime() + MAX_WINDOW_MS));
    try {
      changes.push(...(await deps.api.lastChanged(from, to)));
    } catch (e) {
      // 24시간 넘게 밀렸는데 시간당 제한에 걸리면, 조회한 구간까지만 처리하고 나머지는 다음 회차에
      if (from === start || !(e instanceof CommerceApiError) || e.code !== QUOTA_LIMIT) throw e;
      covered = from;
      deps.log(`[주의] 시간당 호출 제한 — ${kstIsoMs(from).slice(0, 16)} 이후 주문은 다음 회차에 조회`);
      break;
    }
  }
  s.changes = changes.length;
  const paidIds = [...new Set(changes.filter((c) => c.lastChangedType === 'PAYED').map((c) => c.productOrderId))];
  const claimIds = [...new Set(changes.filter((c) => c.lastChangedType === 'CLAIM_REQUESTED').map((c) => c.productOrderId))];

  let ledger = await Ledger.load(deps.tab);
  const rowOf = (id: string) => ledger.find((r) => r.get('채널') === SMARTSTORE_CHANNEL && r.get('채널주문번호') === id);

  // ② 대장 기록
  const newIds = paidIds.filter((id) => !rowOf(id));
  const ssRows = () => ledger.all().filter((r) => r.get('채널') === SMARTSTORE_CHANNEL);
  const needsConfirm = (r: LedgerRow) => r.get('상태') !== DIARY_STATUS.exception && !memoHas(r, MARK.confirmed) && countMark(r, MARK.confirmFailed) < 3;
  const needsDispatch = (r: LedgerRow) => r.get('상태') === DIARY_STATUS.delivered && !memoHas(r, MARK.dispatched);
  // 상세 조회는 한 회차에 한 번 — 새 주문·발주 확인·발송 처리가 함께 쓴다(시간당 제한 때도 한 회차에 끝나게)
  const lookupIds = [...new Set([...newIds, ...ssRows().filter((r) => needsConfirm(r) || needsDispatch(r)).map((r) => r.get('채널주문번호'))])];
  const fetched = lookupIds.length ? await deps.api.details(lookupIds) : [];
  const detailOf = new Map(fetched.map((d) => [d.productOrderId, d]));
  const details = fetched.filter((d) => newIds.includes(d.productOrderId));
  // 상세가 안 온 주문은 놓치지 않게 이번 조회 위치를 저장하지 않고 다음 회차에 다시 본다
  const lost = newIds.filter((id) => !details.some((d) => d.productOrderId === id));
  if (lost.length) deps.log(`[주의] 상세 응답에 없는 주문 ${lost.length}건 — 다음 회차에 다시 조회: ${lost.join(', ')}`);
  for (const d of details) {
    if (d.productOrderStatus && d.productOrderStatus !== 'PAYED') {
      deps.log(`[건너뜀] ${d.productOrderId} 상태 ${d.productOrderStatus}`);
      continue;
    }
    const kind = smartstoreKindOf(d.productId, env);
    const parsed = parseOptions(d.productOption, d.ordererTel, end);
    if (deps.dry) {
      deps.log(`[dry] 기록 예정 ${d.productOrderId} 상품 ${kind ?? `알 수 없음(${d.productId})`} 빠진 칸 ${parsed.missing.join(',') || '없음'}`);
      continue;
    }
    const code = kind
      ? await deps.issueCode({ productOrderId: d.productOrderId, kind, amount: d.totalPaymentAmount, info: parsed.missing.length ? null : parsed.info })
      : '';
    const r = await recordSmartstoreOrder(deps.tab, {
      productOrderNo: d.productOrderId,
      productId: d.productId,
      amount: d.totalPaymentAmount,
      paidAt: d.paymentDate ? new Date(d.paymentDate) : end,
      code,
      info: parsed.info,
      missing: parsed.missing,
      notes: d.confirmed ? [...parsed.notes, `${MARK.confirmed}(네이버에서 이미 확인됨)`] : parsed.notes,
    }, env);
    if (!r.created) continue;
    s.recorded++;
    deps.log(`[기록] ${r.orderId} ← ${d.productOrderId} ${r.kind ?? '?'} ${r.status}`);
    if (r.status === DIARY_STATUS.exception) s.exceptions++;
    if (r.status === DIARY_STATUS.waitingInfo && r.kind) {
      s.waitingInfo++;
      ledger = await Ledger.load(deps.tab);
      const row = rowOf(d.productOrderId)!;
      const phone = parsed.info.phone;
      const link = diaryInfoLink(deps.siteUrl, code, r.kind);
      if (deps.sms && phone) {
        try {
          await deps.sms(phone, infoSmsText(r.kind, link));
          await ledger.update(row, { 메모: addMemo(row, `${MARK.smsSent} ${kstNowIso(now()).slice(0, 16)}`) });
        } catch (e) {
          await ledger.update(row, { 메모: addMemo(row, `문자 실패: ${oneLine(e)}`) });
        }
      } else {
        await ledger.update(row, { 메모: addMemo(row, phone ? '문자 미발송(문자 서비스 미설정)' : '문자 미발송(연락처 없음)') });
      }
    }
  }

  ledger = await Ledger.load(deps.tab);
  // ③ 발주 확인 — 대장에 있고 아직 확인 안 된 것(예외 제외)
  const toConfirm = ssRows().filter(needsConfirm);
  if (toConfirm.length) {
    if (deps.dry) deps.log(`[dry] 발주 확인 예정 ${toConfirm.length}건`);
    else {
      // 네이버에서 이미 확인된 주문은 다시 요청하지 않는다
      const done = new Set(fetched.filter((d) => d.confirmed).map((d) => d.productOrderId));
      for (const r of toConfirm.filter((x) => done.has(x.get('채널주문번호')))) await ledger.update(r, { 메모: addMemo(r, `${MARK.confirmed}(네이버에서 이미 확인됨)`) });
      const pending = toConfirm.filter((r) => !done.has(r.get('채널주문번호')));
      const res = pending.length ? await deps.api.confirm(pending.map((r) => r.get('채널주문번호'))) : { ok: [], failed: [] };
      for (const r of pending) {
        const id = r.get('채널주문번호');
        const fail = res.failed.find((f) => f.id === id);
        if (res.ok.includes(id)) {
          s.confirmed++;
          await ledger.update(r, { 메모: addMemo(r, `${MARK.confirmed} ${kstNowIso(now()).slice(0, 16)}`) });
        } else if (fail) {
          s.confirmFailed++;
          await ledger.update(r, { 메모: addMemo(r, `${MARK.confirmFailed}: ${fail.reason.slice(0, 80)}`) });
        }
      }
    }
  }

  // ④ 취소 요청 — 메모만
  for (const id of claimIds) {
    const r = rowOf(id);
    if (!r || memoHas(r, MARK.cancelRequested)) continue;
    s.cancelRequests++;
    deps.log(`[취소 요청] ${r.get('주문ID')} ← ${id}`);
    if (!deps.dry) await ledger.update(r, { 메모: addMemo(r, `${MARK.cancelRequested} ${kstNowIso(now()).slice(0, 16)} — 자동 승인 안 함`) });
  }

  // ⑤ 발송 처리
  const toDispatch = ssRows().filter(needsDispatch);
  if (toDispatch.length) {
    if (deps.dry) deps.log(`[dry] 발송 처리 예정 ${toDispatch.length}건`);
    else {
      const methodOf = (id: string) => forcedDelivery || detailOf.get(id)?.deliveryMethod || 'NOTHING';
      const res = await deps.api.dispatch(toDispatch.map((r) => ({ productOrderId: r.get('채널주문번호'), deliveryMethod: methodOf(r.get('채널주문번호')), dispatchDate: kstIsoMs(now()) })));
      for (const r of toDispatch) {
        const id = r.get('채널주문번호');
        if (res.ok.includes(id)) {
          s.dispatched++;
          await ledger.update(r, { 메모: addMemo(r, `${MARK.dispatched} ${kstNowIso(now()).slice(0, 16).replace('T', ' ')}`) });
          deps.log(`[발송 처리] ${r.get('주문ID')}`);
          continue;
        }
        const reason = res.failed.find((f) => f.id === id)?.reason ?? '응답에 결과 없음';
        s.dispatchFailed++;
        const memo = addMemo(r, `${MARK.dispatchFailed}: ${reason.slice(0, 80)}`);
        if (countMark(r, MARK.dispatchFailed) + 1 >= MAX_DISPATCH_FAILURES) await ledger.setStatus(r, DIARY_STATUS.exception, { 메모: memo }, now());
        else await ledger.update(r, { 메모: memo });
        deps.log(`[발송 처리 실패] ${r.get('주문ID')} ${reason.slice(0, 80)}`);
      }
    }
  }

  if (!deps.dry && !lost.length) await deps.saveState({ lastChangedTo: covered.toISOString() });
  return s;
}

/** '오늘' 탭에 붙일 서버 요약 줄 — 배치 요약 줄은 그대로 두고 이 줄들만 바꾼다 */
export const SUMMARY_PREFIX = '스마트스토어 ';
export function mergeSummary(existing: string[][], s: SyncSummary): string[][] {
  const mine: string[][] = [
    [`${SUMMARY_PREFIX}마지막 수집`, s.startedAt],
    [`${SUMMARY_PREFIX}새 주문(이번 회차)`, String(s.recorded)],
    [`${SUMMARY_PREFIX}정보 대기(이번 회차)`, String(s.waitingInfo)],
    [`${SUMMARY_PREFIX}발주 확인`, `${s.confirmed} (실패 ${s.confirmFailed})`],
    [`${SUMMARY_PREFIX}발송 처리`, `${s.dispatched} (실패 ${s.dispatchFailed})`],
    [`${SUMMARY_PREFIX}취소 요청(이번 회차)`, String(s.cancelRequests)],
  ];
  const keep = existing.filter((r) => !(r[0] ?? '').startsWith(SUMMARY_PREFIX));
  if (!keep.length) keep.push(['항목', '값']);
  return [...keep, ...mine];
}
