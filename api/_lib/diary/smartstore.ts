import type { FortuneKind } from '../../../src/lib/diary/products.js';
import type { SheetTab } from './googleSheets.js';
import { DIARY_STATUS, Ledger, kstNowIso, type DiaryOrderInfo, type DiaryStatus } from './ledger.js';

/**
 * 스마트스토어 주문 → 주문 대장 (HANDOFF_PHASE3, 맨 아래 '운세 캘린더 상품' 추가분).
 *
 * 다이어리와 운세 캘린더는 스마트스토어에 별도 상품으로 올라가고, 상품 번호로 구분해 대장 `상품` 열에
 * `PDF` / `CAL`을 쓴다. 상품 번호는 환경변수로만 둔다:
 *   SS_PRODUCT_ID_DIARY=13967114144   SS_PRODUCT_ID_CAL=13967149507
 * 알 수 없는 상품 번호의 주문은 `예외`로 넣고 메모에 상품 번호를 적는다(듀엣이 본다).
 *
 * ⚠️ 이 파일은 대장 기록 부분만이다. 커머스 API 호출(토큰·변경 주문 조회·발주 확인·발송 처리)과
 * 옵션 글 해석, 문자 안내는 고정 IP 서버 작업(3단계 본문)으로 아직 만들지 않았다.
 */

export const SMARTSTORE_CHANNEL = '스마트스토어';

/** 상품 번호 → 대장 상품값. 환경변수에 없는 번호면 null. */
export function smartstoreKindOf(productId: string | number, env: Record<string, string | undefined> = process.env): FortuneKind | null {
  const id = String(productId).trim();
  if (!id) return null;
  if (id === (env.SS_PRODUCT_ID_DIARY || '').trim()) return 'PDF';
  if (id === (env.SS_PRODUCT_ID_CAL || '').trim()) return 'CAL';
  return null;
}

export interface SmartstoreOrderInput {
  /** 상품주문번호 — 대장 채널주문번호, 중복 확인 기준 */
  productOrderNo: string;
  productId: string | number;
  amount: number;
  paidAt: Date;
  /** 사주 코드(기존 코드 체계로 발급) */
  code: string;
  info: DiaryOrderInfo;
  /** 해석하지 못한 옵션 항목 — 있으면 정보 대기 */
  missing: string[];
  /** 옵션 해석 메모(예: "양력·음력 표기 없음 — 양력으로 봄") */
  notes?: string[];
}

export interface SmartstoreRecordResult {
  orderId: string;
  status: DiaryStatus;
  kind: FortuneKind | null;
  /** false 면 같은 상품주문번호가 이미 있었다 */
  created: boolean;
}

/** 스마트스토어 결제 완료 주문 1건을 대장에 넣는다. 같은 상품주문번호가 이미 있으면 넣지 않는다. */
export async function recordSmartstoreOrder(
  tab: SheetTab,
  input: SmartstoreOrderInput,
  env: Record<string, string | undefined> = process.env,
): Promise<SmartstoreRecordResult> {
  const ledger = await Ledger.load(tab);
  const kind = smartstoreKindOf(input.productId, env);
  const existing = ledger.find((r) => r.get('채널') === SMARTSTORE_CHANNEL && r.get('채널주문번호') === input.productOrderNo);
  if (existing) {
    return { orderId: existing.get('주문ID'), status: existing.get('상태') as DiaryStatus, kind, created: false };
  }
  const kst = kstNowIso(input.paidAt);
  const orderId = ledger.nextOrderId('SS', kst.slice(0, 10));
  const memo: string[] = [];
  let status: DiaryStatus;
  if (!kind) {
    status = DIARY_STATUS.exception;
    memo.push(`알 수 없는 상품 번호 ${String(input.productId)}`);
  } else {
    status = input.missing.length ? DIARY_STATUS.waitingInfo : DIARY_STATUS.received;
    if (input.missing.length) memo.push(`빠진 정보: ${input.missing.join(', ')}`);
  }
  memo.push(...(input.notes ?? []));
  const { info } = input;
  await ledger.append({
    주문ID: orderId,
    채널: SMARTSTORE_CHANNEL,
    채널주문번호: input.productOrderNo,
    결제일시: kst,
    상품: kind ?? '',
    금액: String(input.amount),
    이름: info.name,
    성별: info.gender,
    생년월일: info.birthDate,
    양력음력: info.calendar,
    태어난시각: info.birthTime,
    연락처: info.phone,
    이메일: info.email,
    사주코드: input.code,
    상태: status,
    상태변경일시: kstNowIso(),
    실패횟수: '0',
    메모: memo.join(' / '),
  });
  return { orderId, status, kind, created: true };
}
