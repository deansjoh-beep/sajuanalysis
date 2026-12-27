import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { PRODUCT_ACCESS } from '../../../db/productAccess';
import type { Answer, Birth } from '../../lib/landing/answers';
import { MORE_IDS, NEXT, TOPICS, TOPIC_IDS, classify, greeting, isCrisis, type TopicId } from '../../lib/landing/topics';
import { catalogItem, type CatalogId } from '../../lib/productCatalog';
import { DEFAULT_USER_DATA, type UserData } from '../../types/app';
import { isValidBirthDate } from '../../utils/birthDate';
import { userDataToBirthStrings } from '../BirthInputFields';
import { InkLetter } from './InkLetter';
import { QuestionInput } from './QuestionInput';
import { TypedLines } from './TypedLines';
import './qna.css';

/** 구매 화면에 미리 채울 것 — 질문과 (궁합이면) 상대의 생년월일시 */
export interface CheckoutAsk { interest: string; partner?: UserData }

interface Asked { topic: TopicId; q: string; typed: boolean }
type View =
  | { k: 'home' }
  | { k: 'unsure'; q: string }
  | { k: 'help'; q: string }
  | ({ k: 'form'; who: 'me' | 'you' } & Asked)
  | ({ k: 'answer'; a: Answer } & Asked);

/**
 * 다른 화면에 다녀와도 잊지 않을 것. 이 창의 메모리에만 두고 저장하지 않는다.
 * 구매 화면에서 뒤로 가면 읽던 대답을, 메뉴로 돌아오면 첫 질문을 보여 준다.
 */
let kept: { views: View[]; at: number; partner: UserData | null; answered: Set<TopicId>; told: boolean } | null = null;

const engine = () => import('../../lib/landing/answers');
const won = (n: number) => `${n.toLocaleString('ko-KR')}원`;
const toBirth = (u: UserData): Birth => {
  const { dateStr, timeStr } = userDataToBirthStrings(u);
  return { date: dateStr, time: u.unknownTime ? null : timeStr, cal: u.calendarType, gender: u.gender };
};

/** "1990년 3월 15일 10:00 (음력)" — 누구의 생일로 본 답인지 알려 준다 */
const birthLine = (u: UserData) => {
  const { dateStr, timeStr } = userDataToBirthStrings(u);
  const [y, m, d] = dateStr.split('-').map(Number);
  const cal = { solar: '양력', lunar: '음력', leap: '음력 윤달' }[u.calendarType];
  return `${cal} ${y}년 ${m}월 ${d}일 ${u.unknownTime ? '시간 모름' : timeStr}`;
};

/** 유아이가 말하는 자리(종이색)와 손님이 답하는 자리(밝은 판)를 나눈다 */
const Ui = ({ children }: { children: ReactNode }) => <section className="ui step">{children}</section>;
const Mine = ({ children }: { children: ReactNode }) => <section className="mine" aria-label="내 대답"><div className="in">{children}</div></section>;
const Said = ({ q }: { q: string }) => <div className="me"><span>{q}</span></div>;
const Links = ({ children }: { children: ReactNode }) => <div className="links">{children}</div>;
function Question({ lines, level = 2 }: { lines: string[]; level?: 1 | 2 }) {
  const H = `h${level}` as 'h1' | 'h2';
  return <H tabIndex={-1} data-focus aria-label={lines.join(' ')}><TypedLines key={lines.join()} lines={lines} /></H>;
}

function BirthForm({ initial, submit, you, onDone, currentSeoulYear }: {
  initial: UserData | null;
  submit: string;
  you: boolean;
  /** 문제가 있으면 보여 줄 문장을 돌려준다 */
  onDone: (u: UserData) => Promise<string | null>;
  currentSeoulYear: number;
}) {
  const s = initial && userDataToBirthStrings(initial);
  const [name, setName] = useState(initial?.name ?? '');
  const [date, setDate] = useState(s ? s.dateStr.replace(/-/g, '') : '');
  const [time, setTime] = useState(s && !initial.unknownTime ? s.timeStr : '');
  const [unknown, setUnknown] = useState(initial?.unknownTime ?? false);
  const [cal, setCal] = useState<UserData['calendarType']>(initial?.calendarType ?? 'solar');
  const [gender, setGender] = useState<UserData['gender'] | null>(initial?.gender ?? null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const d = date.replace(/\D/g, '');
    const [y, m, day] = [Number(d.slice(0, 4)), Number(d.slice(4, 6)), Number(d.slice(6))];
    // 구매 화면의 년도 칸과 같은 범위(최근 100년)
    const inRange = d.length === 8 && y > currentSeoulYear - 100 && isValidBirthDate(y, m, day, cal) && new Date(y, m - 1, day) <= new Date();
    if (!inRange) return setError('생년월일을 다시 확인해 주세요. 예: 19900315');
    if (!unknown && !time) return setError('태어난 시간을 넣거나 "모름"을 골라 주세요.');
    if (!gender) return setError('성별을 골라 주세요.');
    const [hh, mm] = unknown ? ['9', '0'] : time.split(':').map((x) => String(Number(x)));
    setError('');
    setBusy(true);
    const problem = await onDone({
      name: name.trim(), birthYear: String(y), birthMonth: String(m), birthDay: String(day),
      birthHour: hh, birthMinute: mm, calendarType: cal, gender, unknownTime: unknown,
    });
    if (problem) {
      setError(problem);
      setBusy(false);
    }
  };

  const seg = <T extends string>(id: string, label: string, value: T | null, set: (v: NoInfer<T>) => void, options: Array<[T, string]>) => (
    <fieldset>
      <legend>{label}</legend>
      <div className="seg">
        {options.map(([v, text]) => (
          <label key={v}><input type="radio" name={id} checked={value === v} onChange={() => set(v)} /><span>{text}</span></label>
        ))}
      </div>
    </fieldset>
  );

  return (
    <form className="birth" onSubmit={send} noValidate>
      {!you && (
        <div>
          <label className="t" htmlFor="qna-name">이름 또는 별명 (선택)</label>
          <input id="qna-name" maxLength={20} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
      )}
      <div>
        <label className="t" htmlFor="qna-date">생년월일 8자리</label>
        <input id="qna-date" inputMode="numeric" maxLength={10} placeholder="예: 19900315" value={date} onChange={(e) => setDate(e.target.value)} />
      </div>
      {seg('qna-cal', '달력', cal, setCal, [['solar', '양력'], ['lunar', '음력'], ['leap', '음력 윤달']])}
      <div>
        <label className="t" htmlFor="qna-time">태어난 시간</label>
        <div className="row">
          <input id="qna-time" type="time" value={time} disabled={unknown} onChange={(e) => setTime(e.target.value)} />
          <label className="chk"><input type="checkbox" checked={unknown} onChange={(e) => setUnknown(e.target.checked)} />모름</label>
        </div>
      </div>
      {seg('qna-gender', '성별', gender, setGender, [['M', '남'], ['F', '여']])}
      <p className="err" role="alert">{error}</p>
      <button className="btn main wide" disabled={busy}>{busy ? '살펴보고 있습니다' : submit}</button>
    </form>
  );
}

function AnswerView({ v, name, born, next, onBuy, onAsk, onEdit, onHome }: {
  v: Extract<View, { k: 'answer' }>;
  name: string;
  born: string;
  /** 이어서 물어볼 만한 질문 */
  next: TopicId[];
  onBuy: (id: CatalogId) => void;
  onAsk: (id: TopicId) => void;
  onEdit: () => void;
  onHome: () => void;
}) {
  const t = TOPICS[v.topic];
  const { a } = v;
  const open = (id?: CatalogId) => {
    const item = catalogItem(id);
    return item && PRODUCT_ACCESS[item.dbProduct] === 'open' ? item : null;
  };
  const item = open(t.product);
  const also = open(t.also?.product);
  const who = v.topic === 'match' ? '두 분은' : v.topic === 'year' ? `${name ? `${name} 님` : '당신'}의 2027년은` : name ? `${name} 님께` : '물어 주신 것에 답합니다';
  return (
    <>
    <Ui>
      <Said q={v.q} />
      <InkLetter who={who} head={a.head} letter={a.letter} />
      {v.typed && v.q !== t.q && <p className="small near">적어 주신 질문과 가장 가까운 "{t.q}"로 답해 드렸습니다.</p>}
      <details>
        <summary>이 답이 나온 이유</summary>
        {a.strip && (
          <div className="glance">
            <b>{a.strip.title}</b>
            <ul className={`yr n${a.strip.items.length}`}>
              {a.strip.items.map((m) => <li key={m.label} className={m.level}><b>{m.label}</b>{m.level}</li>)}
            </ul>
            <p className="small">{a.strip.note}</p>
          </div>
        )}
        {a.people.map((p) => (
          <div key={p.who}>
            {a.people.length > 1 && <b>{p.who}</b>}
            <ul className="pil">
              {['태어난 해', '태어난 달', '태어난 날', '태어난 시'].map((x, i) => <li key={x}><b>{p.pillars[i] ?? '모름'}</b>{x}</li>)}
            </ul>
          </div>
        ))}
        <p>{a.basis}</p>
      </details>
      {item && (
        <section className="buy" aria-label={item.label}>
          <p className="small">여기까지가 핵심입니다. 자세한 답은 리포트에 담았습니다.</p>
          <h2>{item.label}</h2>
          <ul>{t.more.map((x) => <li key={x}>{x}</li>)}</ul>
          <p className="price">{won(item.price)}</p>
          <button type="button" className="btn main wide" onClick={() => onBuy(item.id)}>{t.buy}</button>
          {also && <button type="button" className="btn wide" onClick={() => onBuy(also.id)}>{t.also!.label} {won(also.price)}</button>}
        </section>
      )}
      <p className="small">{born} 기준으로 본 답입니다.</p>
      <Links><button type="button" onClick={onEdit}>생년월일 고치기</button></Links>
    </Ui>
    <Mine>
      {next.length > 0 && (
        <>
          <h2 className="next">이어서 무엇이 궁금하세요?</h2>
          <div className="opts">
            {next.map((id) => <button key={id} type="button" onClick={() => onAsk(id)}>{TOPICS[id].q}</button>)}
          </div>
        </>
      )}
      <Links><button type="button" onClick={onHome}>다른 질문 고르기</button></Links>
    </Mine>
    </>
  );
}

/**
 * 문답형 첫 화면 (OWNER 2026-12-27) — 질문 → 생년월일시 → 핵심 대답 → 리포트 구매.
 * 대답은 브라우저 안에서 계산하고 AI를 부르지 않는다.
 */
export function QnaHome({ userData, setUserData, currentSeoulYear, onBuy, footer }: {
  userData: UserData;
  setUserData: (u: UserData) => void;
  currentSeoulYear: number;
  onBuy: (id: CatalogId, ask: CheckoutAsk) => void;
  footer: ReactNode;
}) {
  // 휴대폰의 뒤로 가기가 사이트를 나가지 않고 앞 단계로 가도록 단계마다 방문 기록을 하나씩 쌓는다.
  // 기록에는 순번만 넣는다(질문과 생년월일은 넣지 않는다).
  const known = JSON.stringify(userData) !== JSON.stringify(DEFAULT_USER_DATA);
  // 입력 정보를 지웠으면 기억하던 대답도 버린다
  const [past] = useState(() => (known ? kept : null));
  const [{ views, at }, setFlow] = useState<{ views: View[]; at: number }>(() => {
    const { qna, buying } = window.history.state ?? {};
    return past && !buying && past.views[qna] ? { views: past.views, at: qna } : { views: [{ k: 'home' }], at: 0 };
  });
  const [partner, setPartner] = useState<UserData | null>(past?.partner ?? null);
  const [note, setNote] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  /** 이번 방문에 생일을 넣었으면 다음 질문부터는 다시 묻지 않는다 */
  const told = useRef(past?.told ?? false);
  const answered = useRef(past?.answered ?? new Set<TopicId>());
  const loading = useRef(false);
  const view = views[at];

  useEffect(() => {
    const back = (e: PopStateEvent) => {
      moved.current = true;
      setFlow((f) => {
        const i = Number(e.state?.qna ?? 0);
        return { ...f, at: f.views[i] ? i : 0 };
      });
    };
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, []);
  useEffect(() => {
    if (!moved.current) return;
    box.current?.scrollTo(0, 0);
    box.current?.querySelector<HTMLElement>('[data-focus]')?.focus({ preventScroll: true });
  }, [view]);
  useEffect(() => {
    if (!note) return;
    const id = setTimeout(() => setNote(''), 3800);
    return () => clearTimeout(id);
  }, [note]);

  useEffect(() => {
    kept = { views, at, partner, answered: answered.current, told: told.current };
  }, [views, at, partner]);

  const go = (next: View) => {
    if (next.k === 'answer') answered.current.add(next.topic);
    moved.current = true;
    setNote('');
    window.history.pushState({ qna: at + 1 }, '');
    setFlow({ views: [...views.slice(0, at + 1), next], at: at + 1 });
  };
  const home = () => go({ k: 'home' });
  const start = async (topic: TopicId, q: string, typed: boolean) => {
    if (loading.current) return;
    const asked = { topic, q, typed };
    if (told.current && known) {
      if (topic === 'match') return go({ k: 'form', who: 'you', ...asked });
      loading.current = true;
      try {
        const a = (await engine()).answer(topic, toBirth(userData));
        if (a) return go({ k: 'answer', a, ...asked });
      } catch (e) {
        console.warn('[QnaHome] 대답을 바로 내지 못해 생일을 다시 묻는다:', e instanceof Error ? e.message : e);
      } finally {
        loading.current = false;
      }
    }
    void engine().catch(() => undefined); // 생일을 적는 동안 미리 받아 둔다
    go({ k: 'form', who: 'me', ...asked });
  };
  const ask = (q: string) => {
    if (isCrisis(q)) return go({ k: 'help', q });
    const topic = classify(q);
    if (topic) start(topic, q, true);
    else go({ k: 'unsure', q });
  };
  const submit = async (v: Extract<View, { k: 'form' }>, u: UserData): Promise<string | null> => {
    const { topic, q, typed } = v;
    const asked = { topic, q, typed };
    let lib: Awaited<ReturnType<typeof engine>>;
    try {
      lib = await engine();
    } catch {
      return '연결이 고르지 않습니다. 잠시 뒤 다시 눌러 주세요.';
    }
    try {
      if (v.who === 'you') {
        const a = lib.answerMatch(toBirth(userData), toBirth(u));
        if (a) {
          setPartner(u);
          go({ k: 'answer', a, ...asked });
          return null;
        }
      } else if (topic === 'match') {
        lib.analyse(toBirth(u));
        setUserData(u);
        told.current = true;
        go({ k: 'form', who: 'you', ...asked });
        return null;
      } else {
        const a = lib.answer(topic, toBirth(u));
        if (a) {
          setUserData(u);
          told.current = true;
          go({ k: 'answer', a, ...asked });
          return null;
        }
      }
    } catch (e) {
      console.warn('[QnaHome] 사주 계산 실패:', e instanceof Error ? e.message : e);
    }
    return '이 날짜로는 사주를 찾지 못했습니다. 양력과 음력을 확인해 주세요.';
  };

  const options = (pick: (id: TopicId) => void) => (
    <>
      <div className="opts">
        {TOPIC_IDS.map((id) => <button key={id} type="button" onClick={() => pick(id)}>{TOPICS[id].q}</button>)}
      </div>
      <div className="etc" role="group" aria-label="기타 질문">
        {MORE_IDS.map((id) => <button key={id} type="button" aria-label={TOPICS[id].q} onClick={() => pick(id)}>{TOPICS[id].short}</button>)}
      </div>
    </>
  );

  let body: ReactNode;
  if (view.k === 'home') {
    body = (
      <>
        <Ui><p className="hello">{greeting(new Date())}</p><Question level={1} lines={['무엇을 도와드릴까요?']} /></Ui>
        <Mine>{options((id) => start(id, TOPICS[id].q, false))}<QuestionInput onAsk={ask} notify={setNote} /></Mine>
      </>
    );
  } else if (view.k === 'unsure') {
    body = (
      <>
        <Ui><Said q={view.q} /><Question lines={['어느 쪽에 가까우세요?']} /><p className="lead">가장 가까운 것을 고르시면 거기서부터 답해 드리겠습니다.</p></Ui>
        <Mine>{options((id) => start(id, view.q, true))}<Links><button type="button" onClick={home}>질문 다시 적기</button></Links></Mine>
      </>
    );
  } else if (view.k === 'help') {
    body = (
      <>
        <Ui>
          <Said q={view.q} />
          <h2 tabIndex={-1} data-focus>많이 힘드셨겠습니다.<br />지금은 사주보다 사람이 먼저입니다.</h2>
          <p className="lead">24시간 언제든 이야기를 들어 주는 곳이 있습니다. 혼자 견디지 마시고 지금 전화해 보세요.</p>
        </Ui>
        <Mine>
          <a className="btn main" href="tel:109">109 자살예방상담전화</a>
          <a className="btn" href="tel:119">위급할 때 119</a>
          <Links><button type="button" onClick={home}>처음으로</button></Links>
        </Mine>
      </>
    );
  } else if (view.k === 'form') {
    const you = view.who === 'you';
    body = (
      <>
        <Ui>
          <Said q={view.q} />
          <Question lines={you ? ['상대는 언제 태어나셨나요?'] : ['태어난 날을 알려 주시면', '바로 답해 드리겠습니다.']} />
          <p className="lead">
            {you
              ? '상대에게 알리고 허락을 받은 정보만 넣어 주세요. 궁합을 보는 데만 쓰고 저장하지 않습니다.'
              : `${TOPICS[view.topic].lead} 회원가입은 필요 없고, 입력하신 정보는 이 브라우저에 보관됩니다.`}
          </p>
        </Ui>
        <Mine>
          <BirthForm
            key={`${at}-${view.who}`}
            you={you}
            initial={you ? partner : known ? userData : null}
            submit={you ? '우리 둘 보기' : TOPICS[view.topic].submit}
            currentSeoulYear={currentSeoulYear}
            onDone={(u) => submit(view, u)}
          />
          <Links>
            {you && <button type="button" onClick={() => go({ ...view, who: 'me' })}>내 정보 고치기</button>}
            <button type="button" onClick={home}>다른 질문 고르기</button>
          </Links>
        </Mine>
      </>
    );
  } else {
    const { topic, q, typed } = view;
    body = (
      <AnswerView
        v={view}
        name={userData.name}
        born={topic === 'match' && partner ? `${birthLine(userData)}, 상대는 ${birthLine(partner)}` : birthLine(userData)}
        next={[...NEXT[topic], ...TOPIC_IDS].filter((id, i, all) => id !== topic && !answered.current.has(id) && all.indexOf(id) === i).slice(0, 3)}
        onAsk={(id) => start(id, TOPICS[id].q, false)}
        onBuy={(id) => {
          window.history.pushState({ qna: at + 1, buying: true }, '');
          onBuy(id, { interest: q, ...(topic === 'match' && partner ? { partner } : {}) });
        }}
        onEdit={() => go({ k: 'form', who: 'me', topic, q, typed })}
        onHome={home}
      />
    );
  }

  return (
    <div className="qna">
      <div className="scroll" ref={box}>
        {/* key: 단계가 바뀔 때마다 나타나는 움직임을 다시 준다 */}
        <div className="steps" key={at}>{body}</div>
        {footer}
      </div>
      <div className="note" role="status">{note}</div>
    </div>
  );
}
