import { useEffect, useRef, useState } from 'react';
import { Mic } from 'lucide-react';

const Recognition = typeof window === 'undefined' ? undefined : ((window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition);
const NO_VOICE = '이 브라우저에서는 음성 입력이 되지 않습니다. 글로 적어 주세요.';

/**
 * 질문을 직접 적는 칸. 마이크로 말한 내용은 칸에 적기만 하고, 보내는 것은 손님이 직접 누른다(잘못 들을 수 있다).
 * 말소리를 글로 바꾸는 일은 브라우저가 한다 — 사이트는 소리를 받거나 보관하지 않는다.
 */
export function QuestionInput({ onAsk, notify }: { onAsk: (q: string) => void; notify: (s: string) => void }) {
  const [text, setText] = useState('');
  const [listening, setListening] = useState(false);
  const rec = useRef<any>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => () => rec.current?.abort(), []);

  const toggle = () => {
    if (rec.current) return rec.current.stop();
    const before = text.trim();
    let failed = '';
    let heard = false;
    try {
      const r = new Recognition();
      r.lang = 'ko-KR';
      r.interimResults = true;
      r.onresult = (e: any) => {
        heard = true;
        setText([before, [...e.results].map((x: any) => x[0].transcript).join('')].filter(Boolean).join(' ').slice(0, 100));
      };
      r.onerror = (e: any) => { failed = e.error; };
      r.onend = () => {
        rec.current = null;
        if (failed === 'aborted') return;
        setListening(false);
        if (failed === 'not-allowed') notify('마이크 사용이 막혀 있습니다. 브라우저 설정에서 마이크를 허용해 주세요.');
        else if (failed === 'no-speech') notify('말소리를 듣지 못했습니다. 한 번 더 눌러 주세요.');
        else if (failed) notify(NO_VOICE);
        else if (heard) input.current?.focus();
      };
      r.start();
      rec.current = r;
      setListening(true);
    } catch {
      rec.current = null;
      notify(NO_VOICE);
    }
  };

  return (
    <form
      className="ask"
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) onAsk(text.trim());
        else notify('궁금한 것을 적거나 위에서 골라 주세요.');
      }}
    >
      <div className="fld">
        <input
          ref={input}
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label="궁금한 것 직접 적기"
          maxLength={100}
          placeholder={listening ? '듣고 있습니다' : '직접 적어 주세요'}
        />
        {Recognition && (
          <button type="button" onClick={toggle} aria-pressed={listening} aria-label={listening ? '듣기 멈추기' : '말로 묻기'}>
            <Mic className="w-[22px] h-[22px]" aria-hidden="true" />
          </button>
        )}
      </div>
      <button className="btn main">묻기</button>
    </form>
  );
}
