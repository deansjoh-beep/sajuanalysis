import { describe, expect, it } from 'vitest';
import { calPriceDisplay, currentCalPrice, currentPdfPrice, pdfPriceDisplay, PDF_PRICE_SCHEDULE, REGULAR_CAL_PRICE, REGULAR_PDF_PRICE } from './pricing';

const kst = (s: string) => new Date(`${s}+09:00`);

describe('다이어리 가격 — 날짜로 정한다 (HANDOFF_PHASE2 8절)', () => {
  it('경계: 3/31 23:59 KST 까지 9,900원, 4/1 00:00 KST 부터 19,900원', () => {
    expect(currentPdfPrice(kst('2026-12-21T10:00:00'))).toBe(9900);
    expect(currentPdfPrice(kst('2027-03-31T23:59:00'))).toBe(9900);
    expect(currentPdfPrice(kst('2027-03-31T23:59:59'))).toBe(9900);
    expect(currentPdfPrice(kst('2027-04-01T00:00:00'))).toBe(19900);
    expect(currentPdfPrice(kst('2028-01-01T00:00:00'))).toBe(19900);
    expect(REGULAR_PDF_PRICE).toBe(19900);
  });

  it('기념가 기간 표시 — 실제 금액과 기간 안내 두 줄', () => {
    const d = pdfPriceDisplay(kst('2027-03-31T23:59:00'));
    expect(d.amount).toBe(9900);
    expect(d.headline).toBe('출시 기념가 9,900원');
    expect(d.note).toBe('2027년 3월 31일까지 · 4월 1일부터는 19,900원으로 판매돼요.');
    expect(d.payLabel).toBe('9,900원 결제하기');
  });

  it('기간이 끝나면 안내가 사라지고 19,900원만', () => {
    const d = pdfPriceDisplay(kst('2027-04-01T00:00:00'));
    expect(d).toEqual({ amount: 19900, headline: '19,900원', note: null, payLabel: '19,900원 결제하기' });
  });

  it('할인율·정가 비교 문구가 없다', () => {
    for (const at of ['2027-01-01T00:00:00', '2027-05-01T00:00:00']) {
      const text = Object.values(pdfPriceDisplay(kst(at))).join(' ');
      expect(text).not.toMatch(/%|할인|정가|종전/);
    }
  });

  it('구간은 시간순이고 마지막 구간은 끝이 없다', () => {
    expect(PDF_PRICE_SCHEDULE[PDF_PRICE_SCHEDULE.length - 1].until).toBeNull();
  });
});

describe('운세 캘린더 가격 (9절) — 같은 구조·같은 전환일', () => {
  it('3/31 23:59 까지 4,900원, 4/1 00:00 부터 9,900원', () => {
    expect(currentCalPrice(kst('2027-03-31T23:59:00'))).toBe(4900);
    expect(currentCalPrice(kst('2027-04-01T00:00:00'))).toBe(9900);
    expect(REGULAR_CAL_PRICE).toBe(9900);
  });
  it('표시 문구', () => {
    expect(calPriceDisplay(kst('2027-01-01T00:00:00'))).toEqual({
      amount: 4900,
      headline: '출시 기념가 4,900원',
      note: '2027년 3월 31일까지 · 4월 1일부터는 9,900원으로 판매돼요.',
      payLabel: '4,900원 결제하기',
    });
    expect(calPriceDisplay(kst('2027-04-01T00:00:00')).note).toBeNull();
  });
});
