import { CAL_PRICE_SCHEDULE, DIARY_SOLO_PRICE_SCHEDULE, PDF_PRICE_SCHEDULE, type PriceTier } from './pricing.js';

/**
 * 주문 대장으로 처리하는 운세 PDF 상품 (HANDOFF_PHASE2 9절, 구성은 OWNER 2026-12-25 확정).
 * - PDF: '2027 신년운세 종합 묶음' = 신년운세 + 운세다이어리 5권 + 운세캘린더
 * - DRY: '2027 운세다이어리' 단품 = 다이어리 5권만
 * - CAL: '2027 운세캘린더' 단품(신년운세 묶음에 딸려 나가는 행도 CAL)
 * 같은 주문 대장·같은 밤 배치·같은 메일·환불 규정을 쓰고, 아래 값만 다르다.
 * 주문 대장 `상품` 열 값이 kind 다(`PDF` / `DRY` / `CAL`; `실물`은 5단계).
 */
export type FortuneKind = 'PDF' | 'DRY' | 'CAL';

export interface FortuneProduct {
  kind: FortuneKind;
  /** Postgres product enum 값 — DRY 는 PDF 와 같은 값을 쓴다(enum 추가 = 운영 DB 작업이라 피함). 구분은 대장 상품 열과 주문번호 접두어 */
  dbProduct: 'diary2027' | 'calendar2027';
  /** 상품 이름 — "2027 운세 다이어리" */
  name: string;
  /** 문장 속 이름 — 메일 6절 문구의 "다이어리" 자리 */
  noun: string;
  /** 상품 페이지 경로 */
  path: '/diary' | '/diary-only' | '/calendar';
  /** 토스 orderId 접두어(결제 의도 서명) */
  intentPrefix: 'dy' | 'do' | 'dc';
  schedule: readonly PriceTier[];
}

/** 받침에 맞는 조사 — josa('묶음', '을', '를') → '묶음을' */
export function josa(word: string, withFinal: string, withoutFinal: string): string {
  const c = word.charCodeAt(word.length - 1);
  return word + (c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 !== 0 ? withFinal : withoutFinal);
}

export const FORTUNE_PRODUCTS: Record<FortuneKind, FortuneProduct> = {
  PDF: {
    kind: 'PDF',
    dbProduct: 'diary2027',
    name: '2027 신년운세 종합 묶음',
    noun: '신년운세 종합 묶음',
    path: '/diary',
    intentPrefix: 'dy',
    schedule: PDF_PRICE_SCHEDULE,
  },
  DRY: {
    kind: 'DRY',
    dbProduct: 'diary2027',
    name: '2027 운세다이어리',
    noun: '운세다이어리',
    path: '/diary-only',
    intentPrefix: 'do',
    schedule: DIARY_SOLO_PRICE_SCHEDULE,
  },
  CAL: {
    kind: 'CAL',
    dbProduct: 'calendar2027',
    name: '2027 운세캘린더',
    noun: '운세캘린더',
    path: '/calendar',
    intentPrefix: 'dc',
    schedule: CAL_PRICE_SCHEDULE,
  },
};

/**
 * 신년운세 단품(운세캘린더 없음). DB 상품값은 묶음과 같은 yearly2027 이고 주문번호 접두어로 구분한다 —
 * 서버가 접두어를 보고 금액(4,900원)을 검증하므로 단품 값으로 묶음을 받을 수 없다.
 */
export const YEARLY_SOLO_SKU = 'yearly2027Solo' as const;
export const YEARLY_SOLO_PRICE = 4900;
export const YEARLY_SOLO_ORDER_PREFIX = 'ys-';
/** 운세다이어리 단품 — 대장 상품 DRY, 주문번호 접두어 do- */
export const DIARY_SOLO_SKU = 'diary2027Solo' as const;

/** DB 상품값 + 주문번호 → 판매 단위(SKU). 단품이 아니면 DB 상품값 그대로. */
export function skuOf(product: string, orderNo: string): string {
  if (product === 'yearly2027' && orderNo.startsWith(YEARLY_SOLO_ORDER_PREFIX)) return YEARLY_SOLO_SKU;
  if (product === 'diary2027' && orderNo.startsWith(`${FORTUNE_PRODUCTS.DRY.intentPrefix}-`)) return DIARY_SOLO_SKU;
  return product;
}

/**
 * 운세캘린더(CAL)가 함께 나가는 신년운세 묶음인가(SKU 기준) — 결제 승인 때 주문 대장에 캘린더 행을 같이 넣는다.
 */
export const includesFortuneCalendar = (sku: string | null | undefined): boolean => sku === 'yearly2027';

export const FORTUNE_KINDS = Object.keys(FORTUNE_PRODUCTS) as FortuneKind[];

export function isFortuneKind(v: unknown): v is FortuneKind {
  return v === 'PDF' || v === 'DRY' || v === 'CAL';
}

/** Postgres 상품값 → kind (다이어리·캘린더가 아니면 null) */
export function kindOfDbProduct(product: string): FortuneKind | null {
  return FORTUNE_KINDS.find((k) => FORTUNE_PRODUCTS[k].dbProduct === product) ?? null;
}
