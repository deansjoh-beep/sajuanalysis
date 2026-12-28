import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { couponPrice } from '../../../src/lib/partnerCoupon.js';
import { currentPrice } from '../../../src/lib/diary/pricing.js';
import { FORTUNE_KINDS, FORTUNE_PRODUCTS, type FortuneKind } from '../../../src/lib/diary/products.js';

/**
 * 다이어리·운세 캘린더 결제 의도(주문 생성) — HANDOFF_PHASE2 8·9절.
 *
 * 결제창을 열기 전에 서버가 그 순간의 가격으로 금액을 정하고, 그 금액을 토스 orderId 안에
 * 서명해 넣는다: `{dy|do|dc}-{난수}{생성시각36}-{금액}-{서명}` (dy = 다이어리 묶음, do = 다이어리 단품, dc = 운세 캘린더).
 * 승인 때는 이 서명을 검증해 "주문 생성 때 정해 둔 금액"과 요청 금액을 비교한다.
 * → 3월 31일 23:59에 주문을 만들고 4월 1일 0시 넘어 결제해도 기념가 그대로 승인된다.
 * → 클라이언트가 금액·상품·생성 시각을 바꾸면 서명이 깨져 거부된다.
 * 별도 DB 테이블 없이(마이그레이션·개인정보 없음) 주문 번호 자체가 금액 기록 역할을 한다.
 */

/** 주문 생성 뒤 결제 승인까지 허용 시간 */
export const DIARY_INTENT_TTL_MS = 3 * 3600_000;

export class DiaryIntentError extends Error {
  constructor(
    public readonly code: 'INTENT_INVALID' | 'INTENT_EXPIRED' | 'INTENT_NOT_CONFIGURED',
    message: string,
  ) {
    super(message);
    this.name = 'DiaryIntentError';
  }
}

function secret(): string {
  const s = process.env.DIARY_INTENT_SECRET || process.env.TOSS_SECRET_KEY || '';
  if (!s) throw new DiaryIntentError('INTENT_NOT_CONFIGURED', '결제 준비가 아직 끝나지 않았어요.');
  return s;
}

function sign(prefix: string, payload: string): string {
  return createHmac('sha256', secret()).update(`diary-intent|${prefix}|${payload}`).digest('base64url').slice(0, 22);
}

export interface DiaryIntent {
  kind: FortuneKind;
  orderId: string;
  amount: number;
  createdAt: Date;
}

/** 주문 생성 — 지금 가격(쿠폰이면 할인된 금액)으로 금액을 고정한 orderId 발급 */
export function createDiaryIntent(kind: FortuneKind = 'PDF', now: Date = new Date(), withCoupon = false): DiaryIntent {
  const product = FORTUNE_PRODUCTS[kind];
  const price = currentPrice(product.schedule, now);
  const amount = withCoupon ? couponPrice(price) : price;
  const nonce = randomBytes(6).toString('hex'); // 12자
  const created = now.getTime().toString(36);
  const payload = `${nonce}${created}-${amount}`;
  return { kind, orderId: `${product.intentPrefix}-${payload}-${sign(product.intentPrefix, payload)}`, amount, createdAt: now };
}

const INVALID = '주문 정보가 올바르지 않아요. 처음부터 다시 주문해 주세요.';

/** 승인 때 — 서명·유효 시간 검증 후 상품과 주문 생성 때 고정된 금액을 돌려준다 */
export function verifyDiaryIntent(orderId: string, now: Date = new Date()): DiaryIntent {
  const m = /^(dy|do|dc)-([0-9a-f]{12})([0-9a-z]+)-(\d+)-([A-Za-z0-9_-]{22})$/.exec(orderId);
  if (!m) throw new DiaryIntentError('INTENT_INVALID', INVALID);
  const [, prefix, nonce, created36, amountStr, sig] = m;
  const kind = FORTUNE_KINDS.find((k) => FORTUNE_PRODUCTS[k].intentPrefix === prefix);
  if (!kind) throw new DiaryIntentError('INTENT_INVALID', INVALID);
  const a = Buffer.from(sig);
  const b = Buffer.from(sign(prefix, `${nonce}${created36}-${amountStr}`));
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw new DiaryIntentError('INTENT_INVALID', INVALID);
  const createdAt = new Date(parseInt(created36, 36));
  if (now.getTime() - createdAt.getTime() > DIARY_INTENT_TTL_MS) {
    throw new DiaryIntentError('INTENT_EXPIRED', '주문 시간이 지났어요. 처음부터 다시 주문해 주세요.');
  }
  return { kind, orderId, amount: Number(amountStr), createdAt };
}
