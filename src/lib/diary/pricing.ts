/**
 * 운세 PDF 상품(다이어리·운세 캘린더) 가격 — 단일 소스 (HANDOFF_PHASE2 8·9절, 2026-12-21 확정).
 *
 * 화면 표시(DiaryTab·CheckoutTab), 결제 의도 발급 때 고정하는 금액(api/_lib/diary/intent.ts),
 * 결제 승인 금액 검증이 모두 이 표와 currentPrice()를 쓴다. 숫자를 다른 곳에 박지 않는다.
 * 기간이 끝나면(2027-04-01 00:00 KST) 배포 없이 날짜로 정가가 된다. 두 상품의 전환일은 같다.
 *
 * ⚠️ 표시 원칙: 정가에 취소선을 긋거나 할인율·"정가 대비" 문구를 쓰지 않는다
 * (정가로 판 적이 없으므로 할인 표시는 허위 종전가격 표시가 될 수 있다).
 */

export interface PriceTier {
  /** 이 시각(포함)까지 적용. null 이면 끝 없음 */
  until: string | null;
  amount: number;
  label: string | null;
}
/** @deprecated 이름 호환 — PriceTier */
export type PdfPriceTier = PriceTier;

const LAUNCH_UNTIL = '2027-03-31T23:59:59+09:00';

/** 2027 신년운세 종합 묶음(신년운세 + 운세다이어리 5권 + 운세캘린더) */
export const PDF_PRICE_SCHEDULE: readonly PriceTier[] = [
  { until: LAUNCH_UNTIL, amount: 9900, label: '출시 기념가' },
  { until: null, amount: 19900, label: null },
];

/** 운세다이어리 단품(5권) — 4,900원 고정(OWNER 2026-12-25). 기간 가격은 정해지지 않았다. */
export const DIARY_SOLO_PRICE_SCHEDULE: readonly PriceTier[] = [{ until: null, amount: 4900, label: null }];

/** 운세 캘린더(A4 가로 14쪽) — 8절과 같은 구조·같은 전환일 */
export const CAL_PRICE_SCHEDULE: readonly PriceTier[] = [
  { until: LAUNCH_UNTIL, amount: 4900, label: '출시 기념가' },
  { until: null, amount: 9900, label: null },
];

const last = (s: readonly PriceTier[]) => s[s.length - 1];

/** 기간 한정가가 끝난 뒤의 가격 */
export const REGULAR_PDF_PRICE = last(PDF_PRICE_SCHEDULE).amount;
export const REGULAR_CAL_PRICE = last(CAL_PRICE_SCHEDULE).amount;

/** 지금 적용되는 구간 — 첫 번째로 맞는 구간 */
export function currentTier(schedule: readonly PriceTier[], now: Date = new Date()): PriceTier {
  const t = now.getTime();
  for (const tier of schedule) {
    if (tier.until === null || t <= Date.parse(tier.until)) return tier;
  }
  return last(schedule);
}

export function currentPrice(schedule: readonly PriceTier[], now: Date = new Date()): number {
  return currentTier(schedule, now).amount;
}

export const currentPdfPrice = (now?: Date) => currentPrice(PDF_PRICE_SCHEDULE, now);
export const currentCalPrice = (now?: Date) => currentPrice(CAL_PRICE_SCHEDULE, now);

const won = (n: number) => `${n.toLocaleString('ko-KR')}원`;

/** "2027-03-31T23:59:59+09:00" → "2027년 3월 31일" (KST 기준 날짜) */
function kstDateLabel(iso: string): string {
  const d = new Date(Date.parse(iso) + 9 * 3600_000);
  return `${d.getUTCFullYear()}년 ${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`;
}

export interface PriceDisplay {
  amount: number;
  /** 큰 글씨 — "출시 기념가 9,900원" 또는 "19,900원" */
  headline: string;
  /** 기념가 기간에만 — "2027년 3월 31일까지 · 4월 1일부터는 19,900원으로 판매돼요." */
  note: string | null;
  /** 결제 버튼 — 실제 금액만 */
  payLabel: string;
}
/** @deprecated 이름 호환 — PriceDisplay */
export type PdfPriceDisplay = PriceDisplay;

/** 상품 페이지·결제 버튼 문구. 취소선·할인율 없이 실제 금액과 기간 안내만. */
export function priceDisplay(schedule: readonly PriceTier[], now: Date = new Date()): PriceDisplay {
  const tier = currentTier(schedule, now);
  const next = schedule[schedule.indexOf(tier) + 1];
  let note: string | null = null;
  if (tier.label && tier.until && next) {
    // 다음 구간 시작일(= until 다음 날)
    const start = new Date(Date.parse(tier.until) + 1000 + 9 * 3600_000);
    note = `${kstDateLabel(tier.until)}까지 · ${start.getUTCMonth() + 1}월 ${start.getUTCDate()}일부터는 ${won(next.amount)}으로 판매돼요.`;
  }
  return {
    amount: tier.amount,
    headline: tier.label ? `${tier.label} ${won(tier.amount)}` : won(tier.amount),
    note,
    payLabel: `${won(tier.amount)} 결제하기`,
  };
}

export const pdfPriceDisplay = (now?: Date) => priceDisplay(PDF_PRICE_SCHEDULE, now);
export const calPriceDisplay = (now?: Date) => priceDisplay(CAL_PRICE_SCHEDULE, now);
