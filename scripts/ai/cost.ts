/** npm run ai-cost [-- 일수] — 이 컴퓨터의 AI 사용량 장부를 날짜별·용도별로 합쳐 보여 준다. */
import { DEFAULT_USD_KRW } from '../../src/lib/modelPricing.ts';
import { kstDay, readUsage } from './usage.ts';

const days = Math.max(1, Number(process.argv[2]) || 14);
const since = kstDay(new Date(Date.now() - (days - 1) * 86_400_000));
const sums = new Map<string, { calls: number; usd: number }>();
for (const r of readUsage()) {
  const day = kstDay(new Date(r.at));
  if (day < since) continue;
  const key = `${day}  ${r.kind === 'batch' ? '고객 주문' : '시험'}  ${r.label}  ${r.model}`;
  const s = sums.get(key) ?? { calls: 0, usd: 0 };
  s.calls += 1;
  s.usd += r.usd;
  sums.set(key, s);
}
const won = (usd: number) => `₩${Math.round(usd * DEFAULT_USD_KRW).toLocaleString()}`;
for (const [k, s] of [...sums].sort()) console.log(`${k}  ${s.calls}번  $${s.usd.toFixed(2)} (${won(s.usd)})`);
const total = [...sums.values()].reduce((a, s) => a + s.usd, 0);
console.log(sums.size ? `최근 ${days}일 합계 $${total.toFixed(2)} (${won(total)}) — 사이트에서 생긴 비용은 빠져 있음` : '아직 기록이 없습니다.');
