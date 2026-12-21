/**
 * 작가 호출 3종(HANDOFF 4단계): ①사주 이야기·연간 요약·10년 운 1회 ②월별 12회 ③분기·연간판 정리 1회.
 * 호출마다 사실(facts) → 사용자 프롬프트, JSON 출력 스키마(structured outputs), 검사할 필드 목록을 만든다.
 * 스키마에는 모양(필드·개수)만 넣고 길이·말투는 rules.ts 검사로 잡는다.
 */
import type { MonthFacts, YearFacts } from './facts.ts';
import { MAX, type FieldSpec } from './rules.ts';

/** 시스템 프롬프트 — spec/writer_prompt.md 를 바탕으로, 이번에 더한 칸(굵게·접두어 없음)을 덧붙였다. 호출 내내 같아서 캐시된다. */
export const SYSTEM_PROMPT = `당신은 사주 운세 다이어리의 글을 쓰는 작가입니다. 엔진이 계산한 결과를 받아, 사주를 전혀 모르는 사람도 편하게 읽을 수 있는 글로 바꿉니다.

## 반드시 지킬 것
1. 해요체로 씁니다. 모든 문장은 "~요", "~세요"로 끝냅니다. "~습니다", "~다"로 끝내지 않습니다. 제목·한 단어 칸(테마, 키워드, 색, 방향 같은 것)은 명사로 끝내도 됩니다.
2. 사주 전문용어를 쓰지 않습니다. 아래 금지어 대신 오른쪽처럼 풀어 씁니다.
3. 날짜, 등급, 간지를 새로 만들지 않습니다. 입력에 있는 날짜만 쓰고, 해설해야 할 날짜는 하나도 빠뜨리지 않습니다. 날짜는 "8월 17일", "17일"처럼 씁니다.
4. 각 해설은 "그날의 기운 → 무엇을 하면 좋은지/피할지" 순서로 씁니다.
5. 투자·의료·법률을 단정하지 않습니다. "사세요/파세요" 대신 "결정은 미루세요", "글로 남기세요"처럼 생활 조언으로 씁니다. 병을 진단하거나 약을 권하지 않습니다.
6. 고객의 이름을 쓰지 않습니다. "나", "내 기운"으로 씁니다.
7. 출력은 지정한 JSON 하나뿐입니다.
8. 강조가 꼭 필요할 때만 **두 별표**로 감쌉니다(한 칸에 한 번 이하). 그 밖의 기호·이모지·마크다운은 쓰지 않습니다.
9. 글자 수 상한을 넘기지 않습니다. 칸마다 상한이 적혀 있어요. 넘칠 것 같으면 짧게 씁니다.

## 금지어 → 바꿔 쓸 말
| 금지어 | 바꿔 쓸 말 |
|---|---|
| 정관 / 편관 | 나를 알아봐 주는 기운, 명예 / 부담, 도전 |
| 정인 / 편인 | 든든한 도움, 서류·후원 / 아이디어, 구상 |
| 비견 / 겁재 | 동료, 내 힘 / 경쟁, 함께 나누는 사람 |
| 식신 / 상관 | 실력, 표현 / 말과 재능, 말실수 |
| 정재 / 편재 | 안정된 돈, 살림 / 큰돈, 기회 |
| ○○합, ○○충, ○○형, 복음 | 손발이 맞아요, 부딪혀요, 꼬여요, 같은 고민이 되풀이돼요 |
| 일간, 원국, 천간, 지지, 용신, 희신, 기신 | 나, 태어난 사주, (쓰지 않음), 반가운 기운, 부담스러운 기운 |
| 신강/신약, 조후 | 기운이 센/약한 편, 따뜻하게(차갑게) 균형 잡기 |
| 관인상생, 살인상생 | 부담이 도움을 거쳐 내 힘이 돼요 |
| 대운 | 10년마다 바뀌는 큰 운 |

오행은 "불, 흙, 쇠, 물, 나무"로 씁니다. 간지는 한글(병술일, 무신월)로만 쓰고 한자는 쓰지 않습니다.
입력의 T1, T2 같은 표시는 내부 이름이에요. 글에 쓰지 말고 그 뜻(손발이 맞아요, 부딪혀요 등)으로만 풀어 씁니다.

## 길이(공통)
- 날짜별 해설: ${MAX.noteMin}~${MAX.noteMax}자, 2문장 안팎. ◎◎ 날은 "○월 최고의 날이에요."로 시작해도 좋아요.
- 월 운세 text: 2~3문장, ${MAX.monthText}자 이하. 그달의 ◎◎ 날짜와 ▲▲ 날짜를 자연스럽게 넣어요.
- 월 flow: 2문장, ${MAX.monthFlow}자 이하. 그달 기운이 나와 어떻게 만나는지 쉬운 말로.
- 월 adv(이달의 한 줄): ${MAX.monthAdv}자 이하.
- 라이프 가이드: theme ${MAX.lifeTheme}자 이하, why 2문장 ${MAX.lifeWhy}자 이하, 분야마다 main ${MAX.areaMain}자·sub ${MAX.areaSub}자 이하(각 1~2문장), lucky·check 각 ${MAX.lucky}자 이하.`;

/** JSON 스키마 조각 */
const str = { type: 'string' } as const;
const obj = (props: Record<string, unknown>) => ({ type: 'object', properties: props, required: Object.keys(props), additionalProperties: false });
const keyed = (keys: string[], v: unknown) => obj(Object.fromEntries(keys.map((k) => [k, v])));
const N = (n: number) => [...Array(n).keys()].map((i) => String(i + 1));

const json = (v: unknown) => JSON.stringify(v, null, 1);
const label = (path: string, text: string, max: number): FieldSpec => ({ path, text, max, kind: 'label' });
const prose = (path: string, text: string, max: number, min?: number): FieldSpec => ({ path, text, max, min, kind: 'prose' });

export interface CallSpec<T> {
  label: string;
  user: string;
  schema: Record<string, unknown>;
  fields: (out: T) => FieldSpec[];
  /** 모양 검사(스키마로 못 잡는 것) */
  extra?: (out: T) => Array<{ path: string; message: string }>;
}

// ───────────────────────── ① 사주 이야기 ─────────────────────────

export interface StoryOut {
  story_who: string;
  story_year: string;
  year_oneliner: string;
  boost: { color: string; direction: string; habit: string; people: string };
  daeun: { current_text: string; next_text: string; next_short: string; changes: Record<string, string>; prepare: Record<string, string>; closing: string };
  tags: Record<string, string>;
}

export function storyCall(f: YearFacts): CallSpec<StoryOut> {
  const onelinerMax = MAX.oneliner - `${f.year}년 한마디 — `.length;
  const tagIds = f.tags.map((t) => t.id);
  return {
    label: 'story',
    user: `${f.year}년 운세 다이어리의 앞부분 글을 써 주세요.

## 사주 정보
${json(f.person)}

## 달마다 별점(1~5)과 기운
${f.months.map((m) => `${m.month}월 ${m.gz} ★${m.stars} — ${m.relation}`).join('\n')}

## 자주 나오는 관계(내부 표시 → 뜻, 반가움/부담, 그해 나온 날 수)
${f.tags.map((t) => `${t.id}: ${t.hint} (${t.effect}, ${t.count}일)`).join('\n')}

## 쓸 칸
- story_who: 나는 어떤 사람인지 — 태어난 사주의 기운과 성향, 반가운 기운을 쉬운 말로. ${MAX.storyWho}자 이하, 3~4문장. 반가운 기운 이름 하나는 **굵게** 해도 좋아요.
- story_year: ${f.year}년은 나에게 어떤 해인지 — 한 해 흐름, 좋은 달과 조심할 달. ${MAX.storyYear}자 이하.${f.person.daeun_change_date ? ` 그해 ${f.person.daeun_change_date.slice(5, 7)}월에 10년마다 바뀌는 큰 운이 바뀐다는 건 다른 칸에서 덧붙이니 여기엔 쓰지 않아요.` : ''}
- year_oneliner: 한 해를 한 문장으로(앞에 "${f.year}년 한마디 —"가 자동으로 붙어요). ${onelinerMax}자 이하.
- boost: 기운을 북돋우는 법 — color(색), direction(방향), habit(습관), people(도움 되는 사람) 각 ${MAX.boost}자 이하, 명사로.
- daeun: 10년마다 바뀌는 큰 운
  - current_text: 지금 10년(${f.person.daeun_current}) 설명 ${MAX.daeunCurrent}자 이하
  - next_text: 다음 10년(${f.person.daeun_next ?? '정보 없음 — 앞으로의 10년을 준비하는 마음가짐'}) 설명 ${MAX.daeunNext}자 이하
  - next_short: 다음 10년을 두 단어로(예: "흙과 불") ${MAX.daeunNextShort}자 이하
  - changes: "무엇이 달라질까요?" 2개, 각 ${MAX.daeunChange}자 이하
  - prepare: "이렇게 준비해 보세요" 4개, 각 ${MAX.daeunPrepare}자 이하, "~하기"처럼 짧게
  - closing: 한 해를 마치며 새 10년을 맞는 인사 ${MAX.daeunClosing}자 이하
- tags: 관계마다 평범한 날 팁 뒤에 붙는 짧은 한마디. 키는 ${tagIds.join(', ') || '(없음)'}. 각 ${MAX.tag}자 이하, 해요체. 반가움이면 좋은 쪽("좋은 인연이 닿아요"), 부담이면 조심하는 쪽("판단이 흐려지기 쉬워요")으로.`,
    schema: obj({
      story_who: str, story_year: str, year_oneliner: str,
      boost: obj({ color: str, direction: str, habit: str, people: str }),
      daeun: obj({ current_text: str, next_text: str, next_short: str, changes: keyed(N(2), str), prepare: keyed(N(4), str), closing: str }),
      tags: keyed(tagIds, str),
    }),
    fields: (o) => [
      prose('story_who', o.story_who, MAX.storyWho), prose('story_year', o.story_year, MAX.storyYear),
      prose('year_oneliner', o.year_oneliner, onelinerMax),
      ...(['color', 'direction', 'habit', 'people'] as const).map((k) => label(`boost.${k}`, o.boost[k], MAX.boost)),
      prose('daeun.current_text', o.daeun.current_text, MAX.daeunCurrent), prose('daeun.next_text', o.daeun.next_text, MAX.daeunNext),
      label('daeun.next_short', o.daeun.next_short, MAX.daeunNextShort),
      ...N(2).map((k) => prose(`daeun.changes.${k}`, o.daeun.changes[k], MAX.daeunChange)),
      ...N(4).map((k) => label(`daeun.prepare.${k}`, o.daeun.prepare[k], MAX.daeunPrepare)),
      prose('daeun.closing', o.daeun.closing, MAX.daeunClosing),
      ...tagIds.map((k) => prose(`tags.${k}`, o.tags[k], MAX.tag)),
    ],
  };
}

// ───────────────────────── ② 월별 ─────────────────────────

export interface Area { main: string; sub: string }
export interface MonthOut {
  theme: string; text: string; flow: string; adv: string; kw: string;
  life: {
    theme: string; why: string;
    work: Area; money: Area; people: Area; health: Area;
    lucky: { color: string; direction: string; food: string; habit: string };
    check: Record<string, string>;
  };
  notes: Record<string, string>;
}

export function monthCall(f: YearFacts, m: MonthFacts): CallSpec<MonthOut> {
  const keys = m.note_days.map((d) => d.key);
  const prev = f.months[m.month - 2], next = f.months[m.month];
  const area = obj({ main: str, sub: str });
  // 행운 항목이 달마다 같아지지 않게 — 반가운 기운을 달마다 돌아가며 중심에 두고, 계절을 함께 준다
  const welcome = f.person.welcome.length ? f.person.welcome : ['흙'];
  const focus = welcome[(m.month - 1) % welcome.length];
  const season = m.month <= 2 || m.month === 12 ? '겨울' : m.month <= 5 ? '봄' : m.month <= 8 ? '여름' : '가을';
  return {
    label: `month${m.month}`,
    user: `${f.year}년 ${m.month}월 글을 써 주세요.

## 이달
- 월 기운: ${m.gz} (${m.info}), 별점 ★${m.stars}
- 나와 만나는 방식: ${m.relation}
- 좋은 날 ${m.good_days}일, 조심할 날 ${m.bad_days}일
- 앞뒤 달: ${prev ? `${prev.month}월 ★${prev.stars}` : '없음'} / ${next ? `${next.month}월 ★${next.stars}` : '없음'}
- 나: ${f.person.me}, ${f.person.strength}, ${f.person.temperature}. 반가운 기운 ${f.person.welcome.join('·')}, 부담스러운 기운 ${f.person.burden.join('·')}
${f.person.daeun_change_date?.startsWith(`${f.year}-${String(m.month).padStart(2, '0')}`) ? `- 이달 ${Number(f.person.daeun_change_date.slice(8))}일에 10년마다 바뀌는 큰 운이 바뀌어요(${f.person.daeun_next}).\n` : ''}
## 해설을 써야 하는 날(빠짐·추가 없이 이 키 그대로)
${json(m.note_days.map(({ key, weekday, rating, ganji, keyword, tags_plain }) => ({ key, weekday, rating, ganji, keyword, tags_plain })))}

## 쓸 칸
- theme: 이달의 테마 ${MAX.monthTheme}자 이하, 명사구
- text: 월 운세 ${MAX.monthText}자 이하
- flow: ${MAX.monthFlow}자 이하
- adv: 이달의 한 줄 ${MAX.monthAdv}자 이하
- kw: 연간 흐름 그래프 아래 한 단어, ${MAX.monthKw}자 이하(예: 기반, 수확, 매듭)
- life: 라이프 가이드 — theme, why, 분야 4개(work 일·사업, money 돈·투자, people 사람·가족, health 건강·몸) 각 main·sub, lucky(color 색, direction 방향, food 음식, habit 습관), check 이달 점검 4개("~하기"처럼 짧게)
  - lucky 는 이달만의 것으로 골라요: 반가운 기운 중 **${focus}**을(를) 중심으로, ${m.month}월 ${season}에 어울리는 제철 음식·생활 습관으로. 열두 달이 같은 색·같은 방향·같은 음식이 되지 않게 해요.
- notes: 위 날짜마다 해설 ${MAX.noteMin}~${MAX.noteMax}자`,
    schema: obj({
      theme: str, text: str, flow: str, adv: str, kw: str,
      life: obj({
        theme: str, why: str, work: area, money: area, people: area, health: area,
        lucky: obj({ color: str, direction: str, food: str, habit: str }),
        check: keyed(N(4), str),
      }),
      notes: keyed(keys, str),
    }),
    fields: (o) => [
      label('theme', o.theme, MAX.monthTheme), prose('text', o.text, MAX.monthText), prose('flow', o.flow, MAX.monthFlow),
      prose('adv', o.adv, MAX.monthAdv), label('kw', o.kw, MAX.monthKw),
      label('life.theme', o.life.theme, MAX.lifeTheme), prose('life.why', o.life.why, MAX.lifeWhy),
      ...(['work', 'money', 'people', 'health'] as const).flatMap((k) => [
        prose(`life.${k}.main`, o.life[k].main, MAX.areaMain), prose(`life.${k}.sub`, o.life[k].sub, MAX.areaSub),
      ]),
      ...(['color', 'direction', 'food', 'habit'] as const).map((k) => label(`life.lucky.${k}`, o.life.lucky[k], MAX.lucky)),
      ...N(4).map((k) => label(`life.check.${k}`, o.life.check[k], MAX.check)),
      ...keys.map((k) => prose(`notes.${k}`, o.notes[k], MAX.noteMax, MAX.noteMin)),
    ],
  };
}

// ───────────────────────── ③ 분기·연간판 정리 ─────────────────────────

export interface YearOut {
  quarters: Record<string, { oneliner: string; body: string }>;
  good: Record<string, string>;
  bad: Record<string, string>;
  flow_summary: string;
  periods: Record<string, { label: string; text: string }>;
  areas: { work: string; money: string; people: string; health: string };
  best: Record<string, string>;
  worst: Record<string, string>;
  purpose_note: string;
  boost_intro: string;
  boost_extra: { food: string; place: string; avoid: string };
  animal_days: string;
  quarter_themes: Record<string, string>;
}

export function yearCall(f: YearFacts, months: Record<number, { theme: string; text: string; kw: string }>, storyYear: string): CallSpec<YearOut> {
  const qMax = MAX.quarterOneliner - '1분기 한마디 — '.length;
  const dayLine = (d: YearFacts['best'][number]) => ({ date: d.date, weekday: d.weekday, ganji: d.ganji, keyword: d.keyword, tags_plain: d.tags_plain });
  return {
    label: 'year',
    user: `${f.year}년 운세 다이어리의 분기 요약과 연간판 글을 써 주세요.

## 한 해 이야기(이미 쓴 글)
${storyYear}

## 달마다(별점·테마·키워드·월 운세)
${f.months.map((m) => `${m.month}월 ${m.gz} ★${m.stars} [${months[m.month].kw}] ${months[m.month].theme} — ${months[m.month].text}`).join('\n')}

## 나
${f.person.me}, ${f.person.strength}, ${f.person.temperature}. 반가운 기운 ${f.person.welcome.join('·')}, 부담스러운 기운 ${f.person.burden.join('·')}

## 올해 최고의 날(이 날짜 그대로)
${json(f.best.map(dayLine))}
## 올해 가장 조심할 날(이 날짜 그대로)
${json(f.worst.map(dayLine))}
## 좋은 날이 많은 동물 날: ${f.animals.good.join('·')} / 조심할 동물 날: ${f.animals.bad.join('·')}
## 하반기에서 좋은 날이 가장 많은 달: ${f.best_half_month}월

## 쓸 칸
- quarters: 1~4분기마다 oneliner(앞에 "N분기 한마디 —"가 자동으로 붙어요, ${qMax}자 이하)와 body(${MAX.quarterBody}자 이하, 석 달 흐름과 가장 중요한 날)
- good: 이런 점이 좋아요 4개, 각 ${MAX.annualGoodBad}자 이하
- bad: 이런 점은 조심하세요 4개, 각 ${MAX.annualGoodBad}자 이하
- flow_summary: 12개월 흐름을 한 줄로, ${MAX.flowSummary}자 이하
- periods: 시기별 흐름 5개 — label은 "1월", "2~3월"처럼 달 범위(${MAX.periodLabel}자 이하, 1월부터 12월까지 빈틈없이 이어지게), text는 ${MAX.periodText}자 이하
- areas: 분야별 운 work(일·사업), money(돈·재물), people(사람·관계), health(건강·몸) 각 ${MAX.annualArea}자 이하
- best·worst: 위 날짜마다(키는 날짜 그대로) ${MAX.bestWorst}자 이하
- purpose_note: 목적별 좋은 날 하반기 쪽 안내 한 줄, ${MAX.purposeNote}자 이하
- boost_intro: 반가운 기운을 생활에서 가까이 두자는 안내, ${MAX.boostIntro}자 이하
- boost_extra: food(음식), place(장소), avoid(피하면 좋은 것) 각 ${MAX.boostExtra}자 이하, 명사로
- animal_days: 동물 날 안내, ${MAX.animalDays}자 이하
- quarter_themes: 분기별 계획 쪽 분기 이름 4개, 각 ${MAX.quarterTheme}자 이하(예: 지키며 다지기)`,
    schema: obj({
      quarters: keyed(N(4), obj({ oneliner: str, body: str })),
      good: keyed(N(4), str), bad: keyed(N(4), str), flow_summary: str,
      periods: keyed(N(5), obj({ label: str, text: str })),
      areas: obj({ work: str, money: str, people: str, health: str }),
      best: keyed(f.best.map((d) => d.date), str), worst: keyed(f.worst.map((d) => d.date), str),
      purpose_note: str, boost_intro: str, boost_extra: obj({ food: str, place: str, avoid: str }), animal_days: str,
      quarter_themes: keyed(N(4), str),
    }),
    fields: (o) => [
      ...N(4).flatMap((k) => [prose(`quarters.${k}.oneliner`, o.quarters[k].oneliner, qMax), prose(`quarters.${k}.body`, o.quarters[k].body, MAX.quarterBody)]),
      ...N(4).map((k) => prose(`good.${k}`, o.good[k], MAX.annualGoodBad)), ...N(4).map((k) => prose(`bad.${k}`, o.bad[k], MAX.annualGoodBad)),
      prose('flow_summary', o.flow_summary, MAX.flowSummary),
      ...N(5).flatMap((k) => [label(`periods.${k}.label`, o.periods[k].label, MAX.periodLabel), prose(`periods.${k}.text`, o.periods[k].text, MAX.periodText)]),
      ...(['work', 'money', 'people', 'health'] as const).map((k) => prose(`areas.${k}`, o.areas[k], MAX.annualArea)),
      ...f.best.map((d) => prose(`best.${d.date}`, o.best[d.date], MAX.bestWorst)), ...f.worst.map((d) => prose(`worst.${d.date}`, o.worst[d.date], MAX.bestWorst)),
      prose('purpose_note', o.purpose_note, MAX.purposeNote), prose('boost_intro', o.boost_intro, MAX.boostIntro),
      ...(['food', 'place', 'avoid'] as const).map((k) => label(`boost_extra.${k}`, o.boost_extra[k], MAX.boostExtra)),
      prose('animal_days', o.animal_days, MAX.animalDays),
      ...N(4).map((k) => label(`quarter_themes.${k}`, o.quarter_themes[k], MAX.quarterTheme)),
    ],
    extra: (o) => periodIssues(N(5).map((k) => o.periods[k].label)),
  };
}

/** 시기 이름이 "1월"·"2~3월" 꼴이고 1월부터 12월까지 빈틈·겹침 없이 이어지는지 */
export function periodIssues(labels: string[]): Array<{ path: string; message: string }> {
  let expect = 1;
  for (const [i, l] of labels.entries()) {
    const m = /^(\d{1,2})(?:~(\d{1,2}))?월$/.exec(l.trim());
    if (!m) return [{ path: `periods.${i + 1}.label`, message: '"1월", "2~3월"처럼 달 범위로 써 주세요' }];
    const a = Number(m[1]), b = Number(m[2] ?? m[1]);
    if (a !== expect || b < a) return [{ path: `periods.${i + 1}.label`, message: `${expect}월부터 이어지게 써 주세요` }];
    expect = b + 1;
  }
  return expect === 13 ? [] : [{ path: 'periods.5.label', message: '12월까지 끝나게 써 주세요' }];
}
