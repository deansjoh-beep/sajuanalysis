import { describe, expect, it } from 'vitest';
import { PRODUCT_PRICES } from '../../db/payment';
import { FORTUNE_PRODUCTS, includesFortuneCalendar, skuOf } from './diary/products';
import { PRODUCT_CATALOG } from './productCatalog';

describe('상품 목록(OWNER 2026-12-25)', () => {
  it('묶음 2 · 단품 3 · 리포트 4 — 이름과 구성', () => {
    expect(PRODUCT_CATALOG.map((p) => [p.group, p.label, p.id])).toEqual([
      ['bundle', '2027 신년운세 종합 묶음', 'diary2027'],
      ['bundle', '2027 신년운세', 'yearly2027'],
      ['single', '2027 신년운세', 'yearly2027Solo'],
      ['single', '2027 운세다이어리', 'diary2027Solo'],
      ['single', '2027 운세캘린더', 'calendar2027'],
      ['report', '인생가이드북', 'premium'],
      ['report', '직업·재물운 리포트', 'jobCareer'],
      ['report', '연애·결혼운 가이드북', 'loveMarriage'],
      ['report', '궁합 리포트', 'compat'],
    ]);
  });
  it('리포트 가격이 서버 가격표와 같다(신년운세 단품만 4,900원)', () => {
    for (const p of PRODUCT_CATALOG.filter((x) => !x.kind)) {
      expect([p.id, p.price]).toEqual([p.id, p.id === 'yearly2027Solo' ? 4900 : PRODUCT_PRICES[p.dbProduct]]);
    }
  });
  it('주문 폼이 따로 있는 상품은 그 페이지로, 리포트는 상품이 골라진 구매 화면으로', () => {
    for (const p of PRODUCT_CATALOG) expect(p.href).toBe(p.kind ? FORTUNE_PRODUCTS[p.kind].path : `/?tab=checkout&product=${p.id}`);
    expect(new Set(PRODUCT_CATALOG.map((p) => p.href)).size).toBe(PRODUCT_CATALOG.length);
    expect(new Set(PRODUCT_CATALOG.map((p) => p.orderName)).size).toBe(PRODUCT_CATALOG.length);
  });
  it('주문번호로 단품을 구분한다', () => {
    expect(skuOf('yearly2027', 'ys-1')).toBe('yearly2027Solo');
    expect(skuOf('yearly2027', 'sj-1')).toBe('yearly2027');
    expect(skuOf('premium', 'ys-1')).toBe('premium');
    expect(skuOf('diary2027', 'do-1')).toBe('diary2027Solo');
    expect(skuOf('diary2027', 'dy-1')).toBe('diary2027');
    expect([includesFortuneCalendar('yearly2027'), includesFortuneCalendar('yearly2027Solo')]).toEqual([true, false]);
  });
});
