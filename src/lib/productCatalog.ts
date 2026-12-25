import { PRODUCT_ACCESS, type CommerceProduct } from '../../db/productAccess.js';
import { currentPrice } from './diary/pricing.js';
import { DIARY_SOLO_SKU, FORTUNE_PRODUCTS, YEARLY_SOLO_PRICE, YEARLY_SOLO_SKU, type FortuneKind } from './diary/products.js';

/**
 * 판매 상품 목록 — 랜딩(HeroMenu)과 리포트 구매(CheckoutTab)가 함께 쓰는 단일 소스 (OWNER 2026-12-25 구성).
 *
 * ⚠️ 리포트 가격은 서버 db/payment.ts PRODUCT_PRICES 와 같아야 한다(productCatalog.test.ts 가 검사).
 *    다이어리·캘린더 가격은 날짜별 가격표(lib/diary/pricing.ts)에서 바로 읽는다.
 */
export type CatalogId = 'diary2027' | 'yearly2027' | typeof YEARLY_SOLO_SKU | typeof DIARY_SOLO_SKU | 'calendar2027' | 'premium' | 'jobCareer' | 'loveMarriage' | 'compat';
export type CatalogGroup = 'bundle' | 'single' | 'report';

export interface CatalogItem {
  id: CatalogId;
  group: CatalogGroup;
  /** 카드 제목 */
  label: string;
  /** 결제창 주문 이름 — 이름이 같은 묶음과 단품을 구분한다 */
  orderName: string;
  desc: string;
  /** DB 상품값(PRODUCT_ACCESS·승인 요청에 쓰는 값) */
  dbProduct: Exclude<CommerceProduct, 'yearly2026'>;
  /** 주문 폼이 따로 있는 상품(밤 배치 제작) */
  kind?: FortuneKind;
  /** 바로 여는 주소 */
  href: string;
  readonly price: number;
}

const report = (id: CatalogId, dbProduct: CatalogItem['dbProduct'], group: CatalogGroup, label: string, desc: string, price: number, orderName = label): CatalogItem => ({
  id, group, label, orderName, desc, dbProduct, price, href: `/?tab=checkout&product=${id}`,
});
const fortune = (id: CatalogId, kind: FortuneKind, group: CatalogGroup, desc: string): CatalogItem => {
  const p = FORTUNE_PRODUCTS[kind];
  return { id, group, label: p.name, orderName: p.name, desc, dbProduct: p.dbProduct, kind, href: p.path, get price() { return currentPrice(p.schedule); } };
};

export const PRODUCT_CATALOG: readonly CatalogItem[] = [
  fortune('diary2027', 'PDF', 'bundle', '2027 신년운세 + 2027 운세다이어리 + 2027 운세캘린더'),
  report('yearly2027', 'yearly2027', 'bundle', '2027 신년운세', '2027 신년운세 + 2027 운세캘린더', 6900, '2027 신년운세 + 운세캘린더'),
  report(YEARLY_SOLO_SKU, 'yearly2027', 'single', '2027 신년운세', '한 해의 흐름과 열두 달 풀이를 담은 리포트만', YEARLY_SOLO_PRICE, '2027 신년운세 단품'),
  fortune(DIARY_SOLO_SKU, 'DRY', 'single', '날마다 좋은 날과 조심할 날을 표시한 A5 PDF 5권만'),
  fortune('calendar2027', 'CAL', 'single', '한 해 총정리와 열두 달 일진 달력, A4 가로 PDF 14쪽만'),
  report('premium', 'premium', 'report', '인생가이드북', '사주 원국과 대운 전체를 한 권으로 정리한 종합 리포트', 9900),
  report('jobCareer', 'jobCareer', 'report', '직업·재물운 리포트', '적성·이직·재물의 때를 짚는 진로 리포트', 4900),
  report('loveMarriage', 'loveMarriage', 'report', '연애·결혼운 가이드북', '인연의 시기와 앞으로 3년의 관계 흐름', 4900),
  report('compat', 'compat', 'report', '궁합 리포트', '두 사람의 사주를 견주어 보는 별점 5가지와 3년 흐름', 4900),
];

export const CATALOG_GROUPS: ReadonlyArray<{ id: CatalogGroup; title: string }> = [
  { id: 'bundle', title: '2027 묶음' },
  { id: 'single', title: '2027 단품' },
  { id: 'report', title: '사주 리포트' },
];

export const catalogItem = (id: string | null | undefined): CatalogItem | null => PRODUCT_CATALOG.find((p) => p.id === id) ?? null;
/** 판매 종료가 아닌 상품만 */
export const visibleCatalog = (group: CatalogGroup): CatalogItem[] => PRODUCT_CATALOG.filter((p) => p.group === group && PRODUCT_ACCESS[p.dbProduct] !== 'closed');
