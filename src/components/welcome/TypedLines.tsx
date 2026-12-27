import { useEffect, useMemo, useState } from 'react';

const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
/** 한 글자를 치는 순서: 도 → ㄷ, 도 / 될 → ㄷ, 되, 될 */
function strokes(c: string): string[] {
  const k = c.charCodeAt(0) - 44032;
  if (k < 0 || k >= 11172) return [c];
  return [CHO[Math.floor(k / 588)], ...(k % 28 ? [String.fromCharCode(44032 + k - (k % 28))] : []), c];
}
/** 이미 보여 준 질문은 다시 치지 않는다 */
const shown = new Set<string>();

/**
 * 유아이의 질문을 한글을 치듯 보여 준다. 자리를 미리 잡아 아래 단추가 밀리지 않는다.
 * 화면 낭독기에는 부모 제목의 aria-label로 전체 문장을 한 번에 준다.
 */
export function TypedLines({ lines }: { lines: string[] }) {
  const key = lines.join('\n');
  const [n, setN] = useState(() => (shown.has(key) || matchMedia('(prefers-reduced-motion: reduce)').matches ? Infinity : 0));
  const rows = useMemo(() => {
    let at = 0;
    return key.split('\n').map((line) => [...line].map((c) => {
      const s = c === ' ' ? [] : strokes(c);
      at += s.length;
      return { c, s, from: at - s.length };
    }));
  }, [key]);
  const total = rows.flat().reduce((t, x) => t + x.s.length, 0);
  const done = n >= total;

  useEffect(() => {
    if (done) {
      shown.add(key);
      return;
    }
    const id = setTimeout(() => setN((v) => v + 1), n === 0 ? 250 : 38);
    return () => clearTimeout(id);
  }, [n, done, key]);

  return (
    <span aria-hidden="true">
      {rows.map((row, i) => (
        <span key={i} className="block">
          {done ? lines[i] : row.map(({ c, s, from }, j) => {
            const typed = n - from;
            const off = s.length > 0 && typed < s.length;
            return <span key={j} className={off ? 'ch off' : 'ch'} data-p={off && typed > 0 ? s[typed - 1] : undefined}>{c}</span>;
          })}
        </span>
      ))}
    </span>
  );
}
