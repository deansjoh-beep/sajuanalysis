import { useEffect, useState } from 'react';

/** 이미 읽은 글은 다시 쓰지 않는다(뒤로 가기, 다시 보기) */
const written = new Set<string>();

/**
 * 유아이의 대답 — 한지에 먹으로 써 내려가듯 낱말이 차례로 번져 나온다.
 * 글자는 처음부터 자리에 있으므로 화면 낭독기와 복사에는 온전한 글로 읽힌다. 글을 누르면 바로 다 보인다.
 */
export function InkLetter({ who, head, letter }: { who: string; head: string; letter: string[] }) {
  const id = [who, head, ...letter].join('\n');
  const [still] = useState(() => written.has(id));
  const [all, setAll] = useState(still);
  useEffect(() => { written.add(id); }, [id]);

  let n = 0;
  const ink = (text: string) => text.split(' ').map((w, i) => (
    <span key={i}>{i > 0 && ' '}<span className="w" style={{ animationDelay: `${300 + n++ * 85}ms` }}>{w}</span></span>
  ));
  return (
    <article className={all ? 'hanji dry' : 'hanji'} onClick={() => setAll(true)}>
      <p className="to">{ink(who)}</p>
      <h1 className="ans" tabIndex={-1} data-focus>{ink(head)}</h1>
      {letter.map((p) => <p key={p}>{ink(p)}</p>)}
      <p className="from"><span className="w" style={{ animationDelay: `${300 + n * 85}ms` }}>유아이 드림<i aria-hidden="true">命</i></span></p>
    </article>
  );
}
