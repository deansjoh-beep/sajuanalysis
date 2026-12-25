/**
 * 캐릭터 사이트(character-site)에서 온 구매 흐름 집계 규칙 — 서버와 관리자 화면이 함께 쓴다.
 *
 * usage_events 의 일별 횟수로만 남긴다. 누가 왔는지 알 수 있는 값(코드·주문번호·IP·이름)은 저장하지 않는다.
 * 이벤트 이름: ch-{단계}:{상품} (varchar 32 이내)
 */
import { PRODUCT_LABEL } from './salesDashboard.js';

/** 캐릭터 사이트가 구매 링크에 붙이는 utm_source 값 — character-site/public/app.js 와 같아야 한다 */
export const CHARACTER_SOURCE = 'character-site';

/** visit 구매 화면 도착 · pay 결제 버튼 누름 · paid 승인된 결제 */
export const CHARACTER_STEPS = ['visit', 'pay', 'paid'] as const;
export type CharacterStep = (typeof CHARACTER_STEPS)[number];

export interface CharacterCount {
  /** KST 날짜 YYYY-MM-DD */
  day: string;
  step: CharacterStep;
  sku: string;
  count: number;
}

export type CharacterEventName = `ch-${CharacterStep}:${string}`;

/** 모르는 단계나 상품이면 null — 공개 엔드포인트라 아무 값이나 쌓이지 않게 막는다. */
export function characterEvent(step: unknown, sku: unknown): CharacterEventName | null {
  if (typeof sku !== 'string' || !Object.hasOwn(PRODUCT_LABEL, sku)) return null;
  return (CHARACTER_STEPS as readonly unknown[]).includes(step) ? `ch-${step as CharacterStep}:${sku}` : null;
}

export function parseCharacterEvent(day: string, event: string, count: number): CharacterCount | null {
  const [head, sku] = event.split(':');
  const step = head.replace(/^ch-/, '');
  return characterEvent(step, sku) === event ? { day, step: step as CharacterStep, sku, count } : null;
}

export interface CharacterSummaryRow { sku: string; label: string; visit: number; pay: number; paid: number }

/** 기간 안의 상품별 합계. 많이 시도한 순서 */
export function summarizeCharacter(counts: CharacterCount[], firstDay: string | null): { total: Omit<CharacterSummaryRow, 'sku' | 'label'>; rows: CharacterSummaryRow[] } {
  const total = { visit: 0, pay: 0, paid: 0 };
  const rows = new Map<string, CharacterSummaryRow>();
  for (const c of counts) {
    if (firstDay && c.day < firstDay) continue;
    const row = rows.get(c.sku) ?? { sku: c.sku, label: PRODUCT_LABEL[c.sku], visit: 0, pay: 0, paid: 0 };
    row[c.step] += c.count;
    total[c.step] += c.count;
    rows.set(c.sku, row);
  }
  return { total, rows: [...rows.values()].sort((a, b) => b.pay - a.pay || b.visit - a.visit) };
}
