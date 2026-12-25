import { describe, expect, it } from 'vitest';
import { CHARACTER_STEPS, characterEvent, parseCharacterEvent, summarizeCharacter } from './characterSales';
import { PRODUCT_CATALOG } from './productCatalog';

describe('캐릭터 사이트 집계 규칙', () => {
  it('판매 상품은 모두 셀 수 있고 이벤트 이름이 칸 길이(32자)를 넘지 않는다', () => {
    for (const { id } of PRODUCT_CATALOG) for (const step of CHARACTER_STEPS) {
      const event = characterEvent(step, id)!;
      expect(event.length).toBeLessThanOrEqual(32);
      expect(parseCharacterEvent('2027-01-01', event, 2)).toEqual({ day: '2027-01-01', step, sku: id, count: 2 });
    }
    expect(parseCharacterEvent('2027-01-01', 'lookup', 1)).toBeNull();
  });

  it('기간 첫날부터 상품별로 더한다', () => {
    const c = (day: string, step: 'visit' | 'pay' | 'paid', sku: string, count: number) => ({ day, step, sku, count });
    const counts = [c('2027-01-01', 'pay', 'premium', 9), c('2027-01-05', 'visit', 'premium', 4), c('2027-01-05', 'pay', 'loveMarriage', 2), c('2027-01-06', 'paid', 'loveMarriage', 1)];
    const out = summarizeCharacter(counts, '2027-01-05');
    expect(out.total).toEqual({ visit: 4, pay: 2, paid: 1 });
    expect(out.rows.map((r) => r.sku)).toEqual(['loveMarriage', 'premium']);
    expect(summarizeCharacter(counts, null).total.pay).toBe(11);
  });
});
