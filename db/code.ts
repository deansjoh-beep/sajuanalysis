/**
 * 사주 코드 체계 (IMPLEMENTATION_PLAN 2-3).
 *
 * - 발급기: XX-XXXXXX (접두 2자 + '-' + 6자). 혼동 문자 I·O·L·0·1 제외.
 *   충돌은 unique 제약 + 재시도로 처리한다.
 * - 조회/재열람(lookupCode): 코드 하나로 명식·주문·유효 리포트를 로드한다.
 *   만료 리포트는 본문을 내리지 않고(expires_at 읽기 경로 검사), 동일 상품
 *   무과금 재생성 대상(regenerable)으로 표시한다. 구매 이력이 있으면 새해
 *   리포트 30% 할인 플래그를 세운다.
 * - 선물 리딤(redeemGiftCode): myeongsik null인 미사용 코드에 수령자의 명식을 채운다.
 * - 후속 질문(consumeFollowup): 구매(주문)당 3회 — 원자적 차감으로 한도를 보장한다.
 */
import { REPURCHASE_DISCOUNT_PERCENT } from '../src/lib/repurchaseDiscount.js';
import { randomInt } from 'node:crypto';
import { and, eq, lt, sql } from 'drizzle-orm';
import type { Db } from './client.js';
import {
  assertNoPersonalKeys,
  codes,
  orders,
  reports,
  type MyeongsikParams,
} from './schema.js';
import { recordUsageEvent } from './usage.js';
import { kindOfDbProduct, skuOf } from '../src/lib/diary/products.js';
import { consultAccess, includedQuestions, NO_ACCESS, QUESTIONS_PER_ORDER, type ConsultAccess } from '../src/lib/consult/plan.js';

/** I, O, L, 0, 1 제외 — 육안 혼동 방지 */
export const CODE_CHARSET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export type CodeGenerator = () => string;

export function generateSajuCode(rand: (max: number) => number = randomInt): string {
  const pick = (n: number) =>
    Array.from({ length: n }, () => CODE_CHARSET[rand(CODE_CHARSET.length)]).join('');
  return `${pick(2)}-${pick(6)}`;
}

export interface IssueCodeOptions {
  /** 테스트용 생성기 주입 */
  generator?: CodeGenerator;
  maxAttempts?: number;
}

/**
 * 새 사주 코드 행을 발급한다. myeongsik=null이면 미사용 선물 코드.
 * 충돌(unique 위반) 시 새 코드로 재시도, maxAttempts 소진 시 throw.
 */
export async function issueCode(
  db: Db,
  myeongsik: MyeongsikParams | null,
  options: IssueCodeOptions = {},
): Promise<{ id: string; code: string }> {
  const { generator = generateSajuCode, maxAttempts = 5 } = options;

  if (myeongsik) {
    assertNoPersonalKeys(myeongsik as unknown as Record<string, unknown>);
  }

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const code = generator();
    // 사전 조회 + unique 제약 이중 방어 (경합은 unique 위반 catch가 흡수)
    const [existing] = await db.select({ id: codes.id }).from(codes).where(eq(codes.code, code));
    if (existing) continue;

    try {
      const [row] = await db.insert(codes).values({ code, myeongsik }).returning();
      return { id: row.id, code: row.code };
    } catch (error: unknown) {
      if (isUniqueViolation(error)) continue;
      throw error;
    }
  }
  throw new Error(`사주 코드 발급 실패 — ${maxAttempts}회 연속 충돌`);
}

export function isUniqueViolation(error: unknown): boolean {
  const e = error as { code?: string; message?: string };
  return e?.code === '23505' || /duplicate key|unique/i.test(String(e?.message || ''));
}

// ─── 조회 / 재열람 ──────────────────────────────────────────────────────────

/** 후속 질문 한도 — 리포트 구매(주문)당 3회 (OWNER 확정안) */
export const FOLLOWUP_LIMIT = QUESTIONS_PER_ORDER;

/** 재구매 할인율 — 값은 src/lib/repurchaseDiscount.ts 단일 소스 */
export const NEW_YEAR_DISCOUNT_PERCENT = REPURCHASE_DISCOUNT_PERCENT;

/** 재구매 할인 자격 — 환불되지 않은 주문이 하나라도 있으면 대상. 조회 안내와 결제 검증이 함께 쓴다. */
const repurchaseDiscount = (rows: ReadonlyArray<{ status: string }>): number | null =>
  rows.some((o) => o.status !== 'refunded') ? NEW_YEAR_DISCOUNT_PERCENT : null;

/** 결제 승인 때 할인 코드를 다시 확인한다. 없는 코드·만료 코드·구매 이력 없는 코드는 null. */
export async function codeDiscountPercent(db: Db, rawCode: string, now: Date = new Date()): Promise<number | null> {
  const [codeRow] = await db.select().from(codes).where(eq(codes.code, rawCode.trim().toUpperCase()));
  if (!codeRow) return null;
  const rows = await db.select().from(orders).where(eq(orders.codeId, codeRow.id));
  const expiry = codeExpiresAt(codeRow.createdAt, rows.map((o) => o.amount));
  if (expiry !== null && expiry.getTime() <= now.getTime()) return null;
  return repurchaseDiscount(rows);
}

/** 무료 제공 시기 발급 코드 유효기간 — 발급일로부터 1년 (OWNER 확정 2026-07-31) */
export const FREE_CODE_VALIDITY_DAYS = 365;

/**
 * 코드 만료 시각. 유료 주문(amount>0) 이력이 하나라도 있으면 무기한(null),
 * ₩0 주문뿐이거나 주문이 없으면(무료 제공 시기 발급·미리딤 선물) 발급일 + 1년.
 * 컬럼 추가 없이 동적 계산 — 무료 코드로 나중에 유료 재구매하면 자동으로 무기한 전환된다.
 */
export function codeExpiresAt(createdAt: Date, orderAmounts: number[]): Date | null {
  if (orderAmounts.some((a) => a > 0)) return null;
  return new Date(createdAt.getTime() + FREE_CODE_VALIDITY_DAYS * 86_400_000);
}

export interface CodeLookupResult {
  found: boolean;
  /** true면 아직 명식이 채워지지 않은 미사용 선물 코드 */
  giftPending: boolean;
  myeongsik: MyeongsikParams | null;
  orders: Array<{
    orderId: string;
    product: string;
    /** 판매 단위 — 단품이면 yearly2027Solo·diary2027Solo, 아니면 product 와 같다 */
    sku: string;
    status: string;
    amount: number;
    followupRemaining: number;
    consultStartedAt: Date | null;
    createdAt: Date;
  }>;
  /** 유효(미만료) 리포트만 본문 포함 */
  reports: Array<{
    reportId: string;
    product: string;
    content: string;
    createdAt: Date;
    expiresAt: Date;
  }>;
  /** 리포트가 만료된 생성 완료 주문 — 동일 상품 무과금 재생성 대상 */
  regenerable: Array<{ orderId: string; product: string }>;
  /** 구매 이력 보유 → 리포트 재구매 30% 할인 */
  newYearDiscountPercent: number | null;
  /** 상담 이용 자격 */
  consultAccess: ConsultAccess;
  /** 무료 제공 시기 발급 코드의 유효기간 경과 여부 — true면 나머지 필드는 비운다 */
  codeExpired: boolean;
  /** 코드 만료 시각 — 유료 구매 이력 보유 코드는 null(무기한) */
  codeExpiresAt: Date | null;
}

const EMPTY_LOOKUP: CodeLookupResult = {
  found: false,
  giftPending: false,
  myeongsik: null,
  orders: [],
  reports: [],
  regenerable: [],
  newYearDiscountPercent: null,
  consultAccess: NO_ACCESS,
  codeExpired: false,
  codeExpiresAt: null,
};

export async function lookupCode(
  db: Db,
  rawCode: string,
  now: Date = new Date(),
  /** false면 이용현황의 '열람'으로 세지 않는다 (상담 시작 조회) */
  countLookup = true,
): Promise<CodeLookupResult> {
  const code = rawCode.trim().toUpperCase();
  const [codeRow] = await db.select().from(codes).where(eq(codes.code, code));
  if (!codeRow) return EMPTY_LOOKUP;

  // 이용현황 지표 — 실재 코드 조회만 열람 1건으로 집계(실패해도 조회 흐름은 계속).
  if (countLookup) await recordUsageEvent(db, 'lookup');

  const orderRows = await db.select().from(orders).where(eq(orders.codeId, codeRow.id));

  // 무료 제공 시기 코드(유료 주문 이력 없음)는 발급 1년 경과 시 만료 — 내용은 내려주지 않는다.
  const expiry = codeExpiresAt(codeRow.createdAt, orderRows.map((o) => o.amount));
  if (expiry !== null && expiry.getTime() <= now.getTime()) {
    return { ...EMPTY_LOOKUP, found: true, codeExpired: true, codeExpiresAt: expiry };
  }

  const reportRows = await db.select().from(reports).where(eq(reports.codeId, codeRow.id));

  const validReports = reportRows.filter((r) => r.expiresAt.getTime() > now.getTime());
  const validProducts = new Set(validReports.map((r) => r.product));

  // 생성 완료(generated)됐지만 유효 리포트가 없는 주문 → 무과금 재생성 대상.
  // 다이어리·캘린더는 본문이 reports 가 아니라 PDF 저장소에 있어 72시간 만료 대상이 아니다.
  const regenerable = orderRows
    .filter((o) => o.status === 'generated' && kindOfDbProduct(o.product) === null && !validProducts.has(o.product))
    .map((o) => ({ orderId: o.id, product: o.product }));

  const orderList = orderRows.map((o) => ({
    orderId: o.id,
    product: o.product,
    sku: skuOf(o.product, o.orderNo),
    status: o.status,
    amount: o.amount,
    followupRemaining: Math.max(0, includedQuestions(o.product, o.createdAt) - o.followupUsed),
    consultStartedAt: o.consultStartedAt,
    createdAt: o.createdAt,
  }));

  return {
    found: true,
    giftPending: codeRow.myeongsik === null,
    myeongsik: codeRow.myeongsik,
    orders: orderList,
    reports: validReports.map((r) => ({
      reportId: r.id,
      product: r.product,
      content: r.content,
      createdAt: r.createdAt,
      expiresAt: r.expiresAt,
    })),
    regenerable,
    newYearDiscountPercent: repurchaseDiscount(orderRows),
    consultAccess: consultAccess(orderList, now),
    codeExpired: false,
    codeExpiresAt: expiry,
  };
}

// ─── 선물 코드 리딤 ─────────────────────────────────────────────────────────

export type RedeemOutcome = 'redeemed' | 'not_found' | 'already_redeemed' | 'expired';

/**
 * 미사용 선물 코드에 수령자의 명식을 채운다.
 * UPDATE ... WHERE myeongsik IS NULL 원자 조건으로 이중 리딤을 차단한다.
 * 무료 제공 시기 발급 코드(유료 주문 이력 없음)는 발급 1년 경과 시 리딤 불가.
 */
export async function redeemGiftCode(
  db: Db,
  rawCode: string,
  myeongsik: MyeongsikParams,
): Promise<RedeemOutcome> {
  assertNoPersonalKeys(myeongsik as unknown as Record<string, unknown>);
  const code = rawCode.trim().toUpperCase();

  const [codeRow] = await db.select().from(codes).where(eq(codes.code, code));
  if (!codeRow) return 'not_found';
  const amounts = (
    await db.select({ amount: orders.amount }).from(orders).where(eq(orders.codeId, codeRow.id))
  ).map((o) => o.amount);
  const expiry = codeExpiresAt(codeRow.createdAt, amounts);
  if (expiry !== null && expiry.getTime() <= Date.now()) return 'expired';

  const updated = await db
    .update(codes)
    .set({ myeongsik })
    .where(and(eq(codes.code, code), sql`${codes.myeongsik} IS NULL`))
    .returning();
  // 코드 존재는 위에서 확인됐으므로, 원자 update 실패 = 이미 리딤된 코드.
  return updated.length > 0 ? 'redeemed' : 'already_redeemed';
}

// ─── 리포트 저장 (결제 후 생성 완료분) ──────────────────────────────────────

export interface SaveReportOutcome {
  ok: boolean;
  reason: 'saved' | 'order_not_found' | 'order_not_eligible' | 'already_active';
  reportId: string | null;
  expiresAt: Date | null;
}

/** 지금 리포트를 만들고 저장할 수 있는 주문인지 — saveReport 와 Claude 프록시 잠금이 같은 기준을 쓴다. */
async function findReportableOrder(db: Db, code: string, orderId: string, now: Date) {
  const no = (reason: 'order_not_found' | 'order_not_eligible' | 'already_active') => ({ ok: false as const, reason });
  const [codeRow] = await db.select().from(codes).where(eq(codes.code, code));
  if (!codeRow) return no('order_not_found');

  // 코드 만료(무료 제공 시기 발급 + 1년 경과) 시 저장 불가 — 조회와 동일 정책.
  const allOrders = await db.select().from(orders).where(eq(orders.codeId, codeRow.id));
  const expiry = codeExpiresAt(codeRow.createdAt, allOrders.map((o) => o.amount));
  if (expiry !== null && expiry.getTime() <= now.getTime()) return no('order_not_eligible');

  const order = allOrders.find((o) => o.id === orderId);
  if (!order) return no('order_not_found');
  if (order.status === 'refunded') return no('order_not_eligible');

  const existing = await db.select().from(reports).where(eq(reports.orderId, order.id));
  if (existing.some((r) => r.expiresAt.getTime() > now.getTime())) return no('already_active');
  return { ok: true as const, codeRow, order };
}

/** Claude 프록시 잠금용 — 이 코드·주문으로 지금 리포트를 만들 수 있으면 true */
export async function canGenerateReport(db: Db, rawCode: string, orderId: string): Promise<boolean> {
  return (await findReportableOrder(db, rawCode.trim().toUpperCase(), orderId, new Date())).ok;
}

/** PDF 를 만들 수 있는 코드인지 — 환불되지 않은 주문이 하나라도 있으면 true (일진 캘린더와 같은 기준) */
export async function canMakePdf(db: Db, rawCode: unknown): Promise<boolean> {
  const code = typeof rawCode === 'string' ? rawCode.trim().toUpperCase() : '';
  if (!code) return false;
  const rows = await db
    .select({ status: orders.status })
    .from(orders)
    .innerJoin(codes, eq(orders.codeId, codes.id))
    .where(eq(codes.code, code));
  return rows.some((o) => o.status !== 'refunded');
}

/**
 * 생성 완료된 리포트 본문을 저장하고 주문을 generated로 전이한다 (2-4 생성 파이프 연결).
 * - 코드-주문 소속 검증 (코드 소지 = 자격)
 * - 환불된 주문은 저장 불가
 * - 같은 주문의 유효(미만료) 리포트가 있으면 already_active — 무과금 재생성은 만료 후에만
 */
export async function saveReport(
  db: Db,
  rawCode: string,
  orderId: string,
  content: string,
  meta: { generationCostKrw?: number | null; qualityScore?: number | null } = {},
): Promise<SaveReportOutcome> {
  const code = rawCode.trim().toUpperCase();
  const none = (reason: SaveReportOutcome['reason']): SaveReportOutcome =>
    ({ ok: false, reason, reportId: null, expiresAt: null });

  const now = new Date();
  const found = await findReportableOrder(db, code, orderId, now);
  if (found.ok === false) return none(found.reason);
  const { codeRow, order } = found;

  const [report] = await db
    .insert(reports)
    .values({
      codeId: codeRow.id,
      orderId: order.id,
      product: order.product,
      content,
      generationCostKrw: meta.generationCostKrw ?? null,
      qualityScore: meta.qualityScore ?? null,
    })
    .returning();
  if (order.status !== 'generated') {
    await db.update(orders).set({ status: 'generated' }).where(eq(orders.id, order.id));
  }
  return { ok: true, reason: 'saved', reportId: report.id, expiresAt: report.expiresAt };
}

// ─── 후속 질문 회수 차감 ────────────────────────────────────────────────────

export interface FollowupOutcome {
  ok: boolean;
  reason: 'consumed' | 'limit_exhausted' | 'order_not_found';
  remaining: number;
}

/**
 * 후속 질문 1회를 원자적으로 차감한다 (주문당 FOLLOWUP_LIMIT회).
 * orderId가 해당 code 소속인지 함께 검증한다 — 코드 소지가 곧 자격.
 */
export async function consumeFollowup(db: Db, rawCode: string, orderId: string): Promise<FollowupOutcome> {
  const code = rawCode.trim().toUpperCase();
  const [codeRow] = await db.select().from(codes).where(eq(codes.code, code));
  if (!codeRow) return { ok: false, reason: 'order_not_found', remaining: 0 };

  // 코드 만료(무료 제공 시기 발급 + 1년 경과) 시 후속 질문 불가 — 조회와 동일 정책.
  const amounts = (
    await db.select({ amount: orders.amount }).from(orders).where(eq(orders.codeId, codeRow.id))
  ).map((o) => o.amount);
  const codeExpiry = codeExpiresAt(codeRow.createdAt, amounts);
  if (codeExpiry !== null && codeExpiry.getTime() <= Date.now()) {
    return { ok: false, reason: 'order_not_found', remaining: 0 };
  }

  const updated = await db
    .update(orders)
    .set({ followupUsed: sql`${orders.followupUsed} + 1` })
    .where(
      and(
        eq(orders.id, orderId),
        eq(orders.codeId, codeRow.id),
        lt(orders.followupUsed, FOLLOWUP_LIMIT),
      ),
    )
    .returning();

  if (updated.length > 0) {
    return { ok: true, reason: 'consumed', remaining: Math.max(0, FOLLOWUP_LIMIT - updated[0].followupUsed) };
  }

  const [order] = await db
    .select({ followupUsed: orders.followupUsed })
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.codeId, codeRow.id)));
  if (!order) return { ok: false, reason: 'order_not_found', remaining: 0 };
  return { ok: false, reason: 'limit_exhausted', remaining: 0 };
}

/** 상담 이용권의 7일을 시작한다. 이미 시작했으면 그대로 둔다. */
export async function startConsultPass(db: Db, orderId: string, now: Date): Promise<void> {
  await db
    .update(orders)
    .set({ consultStartedAt: now })
    .where(and(eq(orders.id, orderId), sql`${orders.consultStartedAt} IS NULL`));
}

/** 잡아 둔 질문 1회를 돌려준다 — 답변을 만들지 못했거나 되묻기만 했을 때. */
export async function releaseFollowup(db: Db, orderId: string): Promise<void> {
  await db
    .update(orders)
    .set({ followupUsed: sql`greatest(${orders.followupUsed} - 1, 0)` })
    .where(eq(orders.id, orderId));
}
