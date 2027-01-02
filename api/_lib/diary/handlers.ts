import type { Db } from '../../../db/client.js';
import type { TossClient } from '../toss.js';
import { confirmPaymentAndPersist } from '../../../db/payment.js';
import { couponPercent, COUPON_EXPIRED_MESSAGE, COUPON_INVALID_MESSAGE, isPartnerCoupon } from '../../../src/lib/partnerCoupon.js';
import { createDiaryIntent, DiaryIntentError, verifyDiaryIntent, type DiaryIntent } from './intent.js';
import { isClosedProduct } from '../../../db/productAccess.js';
import { redeemGiftCode } from '../../../db/code.js';
import { assertNoPersonalKeys, type MyeongsikParams } from '../../../db/schema.js';
import { isDiarySheetConfigured, orderTab, type SheetTab } from './googleSheets.js';
import {
  DIARY_STATUS,
  INCLUDED_WITH_YEARLY,
  Ledger,
  latestByCode,
  normalizeDiaryInfo,
  publicStage,
  recordUiOrder,
  type DiaryPublicStage,
  type RecordUiOrderResult,
} from './ledger.js';
import { sendDiaryMail } from './email.js';
import { signDiaryLinks } from './storage.js';
import { FORTUNE_PRODUCTS, includesFortuneCalendar, isFortuneKind, kindOfDbProduct, type FortuneKind } from '../../../src/lib/diary/products.js';

/**
 * 운세 다이어리·운세 캘린더 서버 로직 — server.ts(Express)와 api/payment.ts·api/code.ts(Vercel)가 같은 함수를 부른다.
 * 응답은 { status, body } 로 돌려주고 각 런타임이 그대로 내보낸다.
 */

/** @deprecated 다이어리 상품값 — 캘린더까지 보려면 isLedgerDbProduct */
export const DIARY_PRODUCT = 'diary2027' as const;

/** 주문 대장으로 처리하는 상품(다이어리·운세 캘린더)인가 — 일반 /confirm 경로에서 거부한다 */
export const isLedgerDbProduct = (product: string) => kindOfDbProduct(product) !== null;

export interface HandlerResult {
  status: number;
  body: Record<string, unknown>;
}

const INTERNAL = '주문 처리 중 서버 오류가 발생했어요. 승인된 결제는 자동으로 취소되며, 문제가 계속되면 문의해 주세요.';

export interface DiaryDeps {
  db: Db;
  toss: TossClient;
  siteUrl: string | null;
  /** 테스트용 주입 — 없으면 실제 주문 대장 */
  tab?: SheetTab;
  /** 테스트용 시계 */
  now?: () => Date;
}

/**
 * POST /api/payment/diary-intent — 결제창을 열기 전 주문 생성. 지금 가격으로 금액을 고정한 orderId 를 준다.
 * 클라이언트는 받은 amount 그대로 결제를 요청한다(표시 가격과 같은 함수).
 * 쿠폰을 보냈는데 쓸 수 없으면 정가로 넘기지 않고 거부한다(화면 금액과 달라지는 것 방지).
 */
export function handleDiaryIntent(rawKind: unknown = 'PDF', now?: Date, rawCoupon?: unknown): HandlerResult {
  const kind: FortuneKind | null = rawKind === undefined || rawKind === null || rawKind === '' ? 'PDF' : isFortuneKind(rawKind) ? rawKind : null;
  if (!kind) return { status: 400, body: { error: 'INVALID_PRODUCT', message: '알 수 없는 상품입니다.' } };
  if (isClosedProduct(FORTUNE_PRODUCTS[kind].dbProduct)) {
    return { status: 410, body: { error: 'PRODUCT_CLOSED', message: '판매가 종료된 상품입니다.' } };
  }
  const coupon = String(rawCoupon || '').trim();
  if (coupon && couponPercent(coupon, now) === null) {
    return { status: 400, body: { error: 'COUPON_INVALID', message: isPartnerCoupon(coupon) ? COUPON_EXPIRED_MESSAGE : COUPON_INVALID_MESSAGE } };
  }
  try {
    const intent = createDiaryIntent(kind, now, Boolean(coupon));
    return { status: 200, body: { kind, orderId: intent.orderId, amount: intent.amount } };
  } catch (error) {
    if (error instanceof DiaryIntentError) return { status: 503, body: { error: error.code, message: error.message } };
    throw error;
  }
}

/**
 * POST /api/payment/diary-confirm — 결제창 복귀 후 서버 최종 승인 + 주문 대장 기록.
 * 같은 결제가 두 번 와도(새로고침·중복 요청) 대장 행은 하나만 생긴다(채널주문번호 중복 확인).
 * 대장 기록이 실패하면 결제를 자동 취소한다(대장에 없는 주문은 배치가 만들 수 없으므로).
 */
export async function handleDiaryConfirm(rawBody: unknown, deps: DiaryDeps): Promise<HandlerResult> {
  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as Record<string, unknown>;
  const paymentKey = String(body.paymentKey || '').trim();
  const orderNo = String(body.orderId || '').trim();
  const amount = Number(body.amount);
  if (!paymentKey || !orderNo || !Number.isInteger(amount)) {
    return { status: 400, body: { error: 'INVALID_REQUEST', message: 'paymentKey, orderId, amount는 필수입니다.' } };
  }
  // 주문 생성 때 고정한 상품·금액 — 서명이 깨졌거나 시간이 지났으면 토스 호출 없이 거부
  let intent: DiaryIntent;
  try {
    intent = verifyDiaryIntent(orderNo, deps.now?.());
  } catch (error) {
    if (error instanceof DiaryIntentError) return { status: 400, body: { error: error.code, message: error.message } };
    throw error;
  }
  const product = FORTUNE_PRODUCTS[intent.kind];
  const intentAmount = intent.amount;
  if (isClosedProduct(product.dbProduct)) {
    return { status: 410, body: { error: 'PRODUCT_CLOSED', message: '판매가 종료된 상품입니다.' } };
  }
  if (!deps.tab && !isDiarySheetConfigured()) {
    // 토스 승인 전에 막는다 — 돈이 빠져나가지 않는다.
    return { status: 503, body: { error: 'DIARY_LEDGER_NOT_CONFIGURED', message: '주문 접수 준비가 아직 끝나지 않았어요. 잠시 후 다시 시도해 주세요.' } };
  }

  const { info, missing } = normalizeDiaryInfo(body.diary);
  const myeongsik = (body.myeongsik as MyeongsikParams | undefined) ?? null;
  if (myeongsik) assertNoPersonalKeys(myeongsik as unknown as Record<string, unknown>);

  let ledgerResult: RecordUiOrderResult | null = null;
  const tab = deps.tab ?? (await orderTab());
  const record = (code: string) =>
    recordUiOrder(tab, { channelOrderNo: orderNo, amount: intentAmount, product: intent.kind, code, info, missing });

  const result = await confirmPaymentAndPersist(deps.db, deps.toss, {
    orderNo,
    paymentKey,
    amount,
    product: product.dbProduct,
    expectedAmount: intentAmount,
    myeongsik,
    afterPersist: async ({ code }) => {
      ledgerResult = await record(code);
    },
  });
  // 이미 처리된 결제 — 대장 행이 이미 있으면 그대로 돌려준다(새 행·메일 없음).
  if (result.alreadyProcessed) ledgerResult = await record(result.code);
  const ledger = ledgerResult as RecordUiOrderResult | null;
  if (!ledger) return { status: 500, body: { error: 'DIARY_LEDGER_FAILED', message: INTERNAL } };

  let emailSent = false;
  if (ledger.created && info.email && deps.siteUrl) {
    const kind = ledger.status === DIARY_STATUS.waitingInfo ? 'infoRequest' : 'received';
    emailSent = await sendDiaryMail(kind, info.email, { name: info.name || '고객', code: result.code, siteUrl: deps.siteUrl, product: intent.kind });
  }
  return {
    status: 200,
    body: {
      ok: true,
      alreadyProcessed: result.alreadyProcessed || !ledger.created,
      code: result.code,
      diaryOrderId: ledger.orderId,
      stage: publicStage(ledger.status),
      kind: intent.kind,
      emailSent,
    },
  };
}

/**
 * 신년운세 묶음(6,900원, /api/payment/confirm)에 포함되는 운세 캘린더 — 토스 승인 **전에** 부른다.
 * 정보가 모자라거나 대장을 쓸 수 없으면 error 를 돌려주고(돈이 빠져나가지 않는다), 괜찮으면 승인 직후 대장에
 * 캘린더 행을 넣는 afterPersist 를 준다. 기록이 실패하면 confirmPaymentAndPersist 가 결제를 자동 취소한다.
 */
export async function prepareIncludedCalendar(
  sku: string,
  rawInfo: unknown,
  orderNo: string,
  tab?: SheetTab,
): Promise<{ error?: HandlerResult; afterPersist?: (issued: { code: string }) => Promise<void> }> {
  if (!includesFortuneCalendar(sku)) return {};
  const { info, missing } = normalizeDiaryInfo(rawInfo);
  if (missing.length) {
    return { error: { status: 400, body: { error: 'CALENDAR_INFO_REQUIRED', message: `운세 캘린더를 만들 정보가 부족해 결제를 진행하지 않았습니다(${missing.join(', ')}). 화면을 새로고침한 뒤 다시 시도해 주세요.` } } };
  }
  if (!tab && !isDiarySheetConfigured()) {
    return { error: { status: 503, body: { error: 'DIARY_LEDGER_NOT_CONFIGURED', message: '주문 접수 준비가 아직 끝나지 않아 결제를 진행하지 않았습니다. 잠시 후 다시 시도해 주세요.' } } };
  }
  const sheet = tab ?? (await orderTab());
  return {
    afterPersist: async ({ code }) => {
      await recordUiOrder(sheet, { channelOrderNo: orderNo, amount: 0, product: 'CAL', code, info, missing, memo: INCLUDED_WITH_YEARLY });
    },
  };
}

export interface DiaryStatusBody {
  found: boolean;
  /** 상품 — PDF(다이어리 묶음) / DRY(다이어리 단품) / CAL(운세 캘린더) */
  kind?: FortuneKind;
  stage?: DiaryPublicStage;
  /** 결제일(YYYY-MM-DD) */
  paidDate?: string;
  /** 평소보다 늦어지는 중 — 30분 넘게 완성되지 않았거나 다시 만드는 중 */
  delayed?: boolean;
  files?: Array<{ edition: string; label: string; url: string }>;
}

/**
 * GET /api/code/diary-status?code= — 사주 코드 페이지의 다이어리 진행 상태.
 * 개인정보(이름·생년월일·연락처)는 돌려주지 않는다. 완료면 권별 15분 서명 URL.
 */
const DELAYED_AFTER_MS = 30 * 60_000;

export async function handleDiaryStatus(code: string, tab?: SheetTab, now = new Date()): Promise<HandlerResult> {
  if (!tab && !isDiarySheetConfigured()) {
    return { status: 503, body: { error: 'DIARY_LEDGER_NOT_CONFIGURED', message: '다이어리 주문 정보를 불러올 수 없어요.' } };
  }
  const ledger = await Ledger.load(tab ?? (await orderTab()));
  const row = latestByCode(ledger, code);
  if (!row) return { status: 200, body: { found: false } satisfies DiaryStatusBody };
  const stage = publicStage(row.get('상태'));
  const rawKind = row.get('상품');
  const kind: FortuneKind = isFortuneKind(rawKind) ? rawKind : 'PDF';
  const out: DiaryStatusBody = { found: true, kind, stage, paidDate: row.get('결제일시').slice(0, 10) };
  if (stage === 'received' || stage === 'generating') {
    out.delayed = Number(row.get('실패횟수')) > 0 || now.getTime() - Date.parse(row.get('상태변경일시')) > DELAYED_AFTER_MS;
  }
  if (stage === 'ready') {
    try {
      out.files = await signDiaryLinks(row.get('PDF링크'));
    } catch (error) {
      console.error('[diary-status] 서명 URL 생성 실패:', error instanceof Error ? error.message : error);
      out.stage = 'problem';
    }
  }
  return { status: 200, body: out as unknown as Record<string, unknown> };
}

/**
 * POST /api/code/diary-info — '정보 대기' 주문의 태어난 정보 입력(입력 요청 메일 링크).
 * body: { code, diary: {name?, gender, birthDate, calendar, birthTime, ...}, myeongsik }
 * 성공하면 대장 행을 채우고 '접수'로 돌린다. 사주 코드에 명식이 비어 있으면 함께 채운다.
 */
export async function handleDiaryInfo(rawBody: unknown, db: Db, tab?: SheetTab): Promise<HandlerResult> {
  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as Record<string, unknown>;
  const code = String(body.code || '').trim().toUpperCase();
  if (!tab && !isDiarySheetConfigured()) {
    return { status: 503, body: { error: 'DIARY_LEDGER_NOT_CONFIGURED', message: '지금은 정보를 받을 수 없어요. 잠시 후 다시 시도해 주세요.' } };
  }
  const ledger = await Ledger.load(tab ?? (await orderTab()));
  const row = latestByCode(ledger, code);
  if (!row) return { status: 404, body: { error: 'ORDER_NOT_FOUND', message: '해당 코드의 다이어리 주문을 찾을 수 없어요.' } };
  if (row.get('상태') !== DIARY_STATUS.waitingInfo) {
    return { status: 409, body: { error: 'NOT_WAITING_INFO', message: '이미 정보가 접수된 주문이에요.' } };
  }
  const { info, missing } = normalizeDiaryInfo({
    name: row.get('이름'),
    phone: row.get('연락처'),
    email: row.get('이메일'),
    ...(body.diary && typeof body.diary === 'object' ? (body.diary as Record<string, unknown>) : {}),
  });
  const buildMissing = missing.filter((m) => ['이름', '성별', '생년월일', '양력음력', '태어난시각'].includes(m));
  if (buildMissing.length) {
    return { status: 400, body: { error: 'INFO_INCOMPLETE', message: `${buildMissing.join(', ')}을(를) 확인해 주세요.` } };
  }
  const myeongsik = body.myeongsik as MyeongsikParams | undefined;
  if (myeongsik) {
    // 결제 때 명식이 비어 있던 코드만 채워진다(이미 있으면 already_redeemed — 무시).
    await redeemGiftCode(db, code, myeongsik);
  }
  await ledger.setStatus(row, DIARY_STATUS.received, {
    이름: info.name,
    성별: info.gender,
    생년월일: info.birthDate,
    양력음력: info.calendar,
    태어난시각: info.birthTime,
    연락처: info.phone,
    이메일: info.email,
    메모: '',
  });
  return { status: 200, body: { ok: true, stage: 'received' } };
}
