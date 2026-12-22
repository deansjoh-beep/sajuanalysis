/**
 * 노트북 수집기·밤 배치가 쓰는 관리자 작업 — 운영 DB 주소를 노트북에 두지 않으려고 사이트가 대신 한다.
 * (POST /api/code/ss-issue · /api/code/mark-generated, x-admin-token)
 */
import { and, eq } from 'drizzle-orm';
import { codes, orders, type MyeongsikParams } from './schema.js';
import { isUniqueViolation, issueCode } from './code.js';

type Db = Parameters<typeof issueCode>[0];
export type FortuneDbProduct = 'diary2027' | 'calendar2027';
export const FORTUNE_DB_PRODUCTS: readonly FortuneDbProduct[] = ['diary2027', 'calendar2027'];

export interface SmartstoreIssue {
  productOrderId: string;
  product: FortuneDbProduct;
  amount: number;
  /** 정보가 빠진 주문은 null — 고객이 정보 입력 때 채운다 */
  myeongsik: MyeongsikParams | null;
}

/** 스마트스토어 주문의 사주 코드 발급. 같은 상품주문번호면 항상 같은 코드(orders.order_no = ss-{상품주문번호}). */
export async function issueSmartstoreCode(db: Db, req: SmartstoreIssue): Promise<{ code: string; created: boolean }> {
  const orderNo = `ss-${req.productOrderId}`;
  const find = async () => {
    const [row] = await db.select({ code: codes.code }).from(orders).innerJoin(codes, eq(orders.codeId, codes.id)).where(eq(orders.orderNo, orderNo));
    return row?.code;
  };
  const existing = await find();
  if (existing) return { code: existing, created: false };
  const issued = await issueCode(db, req.myeongsik);
  try {
    await db.insert(orders).values({ orderNo, paymentKey: 'smartstore', codeId: issued.id, product: req.product, status: 'paid', amount: req.amount });
  } catch (error) {
    // 주문 없이 남은 코드는 지운다. 동시에 들어온 같은 주문이면 먼저 만든 코드를 돌려준다.
    await db.delete(codes).where(eq(codes.id, issued.id));
    const first = isUniqueViolation(error) || isUniqueViolation((error as { cause?: unknown })?.cause) ? await find() : undefined;
    if (first) return { code: first, created: false };
    throw error;
  }
  return { code: issued.code, created: true };
}

/** 전달 완료 — 그 코드의 해당 상품 주문을 paid → generated */
export async function markFortuneGenerated(db: Db, code: string, product: FortuneDbProduct): Promise<void> {
  const [row] = await db.select({ id: codes.id }).from(codes).where(eq(codes.code, code));
  if (!row) return;
  await db.update(orders).set({ status: 'generated' }).where(and(eq(orders.codeId, row.id), eq(orders.product, product), eq(orders.status, 'paid')));
}
