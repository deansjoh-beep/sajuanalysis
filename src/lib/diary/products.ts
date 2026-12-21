import { CAL_PRICE_SCHEDULE, PDF_PRICE_SCHEDULE, type PriceTier } from './pricing.js';

/**
 * 주문 대장으로 처리하는 운세 PDF 상품 — 다이어리(PDF)·운세 캘린더(CAL) (HANDOFF_PHASE2 9절).
 * 같은 주문 대장·같은 밤 배치·같은 메일·환불 규정을 쓰고, 아래 값만 다르다.
 * 주문 대장 `상품` 열 값이 kind 다(`PDF` / `CAL`; `실물`은 5단계).
 */
export type FortuneKind = 'PDF' | 'CAL';

export interface FortuneProduct {
  kind: FortuneKind;
  /** Postgres product enum 값 */
  dbProduct: 'diary2027' | 'calendar2027';
  /** 상품 이름 — "2027 운세 다이어리" */
  name: string;
  /** 문장 속 이름 — 메일 6절 문구의 "다이어리" 자리 */
  noun: string;
  /** 상품 페이지 경로 */
  path: '/diary' | '/calendar';
  /** 토스 orderId 접두어(결제 의도 서명) */
  intentPrefix: 'dy' | 'dc';
  schedule: readonly PriceTier[];
}

export const FORTUNE_PRODUCTS: Record<FortuneKind, FortuneProduct> = {
  PDF: {
    kind: 'PDF',
    dbProduct: 'diary2027',
    name: '2027 운세 다이어리',
    noun: '다이어리',
    path: '/diary',
    intentPrefix: 'dy',
    schedule: PDF_PRICE_SCHEDULE,
  },
  CAL: {
    kind: 'CAL',
    dbProduct: 'calendar2027',
    name: '2027 운세 캘린더',
    noun: '운세 캘린더',
    path: '/calendar',
    intentPrefix: 'dc',
    schedule: CAL_PRICE_SCHEDULE,
  },
};

export const FORTUNE_KINDS = Object.keys(FORTUNE_PRODUCTS) as FortuneKind[];

export function isFortuneKind(v: unknown): v is FortuneKind {
  return v === 'PDF' || v === 'CAL';
}

/** Postgres 상품값 → kind (다이어리·캘린더가 아니면 null) */
export function kindOfDbProduct(product: string): FortuneKind | null {
  return FORTUNE_KINDS.find((k) => FORTUNE_PRODUCTS[k].dbProduct === product) ?? null;
}
