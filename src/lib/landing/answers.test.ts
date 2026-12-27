import { describe, expect, it } from 'vitest';
import { catalogItem } from '../productCatalog';
import { answer, answerMatch, type Answer, type Birth } from './answers';
import { MORE_IDS, TOPICS as TOPIC_LIST, TOPIC_IDS, classify, greeting, isCrisis } from './topics';

const TOPICS = ['year', 'move', 'money', 'love', 'work', 'stuck', 'self', 'biz', 'exam', 'health', 'house', 'people'] as const;
const births: Birth[] = [];
for (let y = 1952; y < 2008; y += 5) for (const m of [2, 5, 8, 11]) for (const d of [4, 21]) {
  const n = births.length;
  births.push({ date: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`, time: n % 4 ? `${String((n * 5) % 24).padStart(2, '0')}:10` : null, cal: n % 5 ? 'solar' : 'lunar', gender: n % 2 ? 'M' : 'F' });
}
const textOf = (a: Answer) => [a.head, ...a.letter, a.strip?.title, a.basis].filter(Boolean).join('\n');
// 본문에 쓰지 않기로 한 전문 용어와 빈 값
const BAD = /undefined|NaN|null|\?\?|용신|희신|기신|신약|신강|십성|격국|대운|세운(?! 계획)|비견|겁재|식신|상관|편재|정재|편관|정관|편인|정인|고객|다\.\.|\.\.|헤어지|이별/;

describe('첫 화면 핵심 대답', () => {
  it.each(TOPICS)('%s: 어떤 생일에도 빈칸과 전문 용어 없이 답한다', (t) => {
    const heads = new Set<string>();
    for (const b of births) {
      const a = answer(t, b)!;
      expect(a, JSON.stringify(b)).toBeTruthy();
      expect(textOf(a)).not.toMatch(BAD);
      expect(a.head.length).toBeLessThanOrEqual(32);
      expect(a.letter.length).toBeGreaterThanOrEqual(3);
      for (const l of a.letter) expect(l).toMatch(/^\S.*[.]$/);
      heads.add(a.head);
    }
    expect(heads.size).toBeGreaterThanOrEqual(4);
  }, 20_000);
  it('궁합: 두 사람을 바꿔 넣어도 별점이 같고 헤어짐을 말하지 않는다', () => {
    const heads = new Set<string>();
    births.forEach((b, i) => {
      const o = births[(i * 7 + 3) % births.length], [x, y] = [answerMatch(b, o)!, answerMatch(o, b)!];
      expect(textOf(x)).not.toMatch(BAD);
      expect(x.head).toBe(y.head);
      heads.add(x.head);
    });
  });
  it('직접 적은 질문을 가장 가까운 질문으로 잇는다', () => {
    const cases: Array<[string, ReturnType<typeof classify>]> = [
      ['내년에 회사를 옮겨도 될까요?', 'move'], ['내년에 저는 어떨까요', 'year'], ['요즘 너무 지쳤어요', 'stuck'], ['남자친구와 결혼해도 될까요', 'match'],
      ['언제 결혼할 수 있을까요', 'love'], ['월급이 통장에 남지 않아요', 'money'], ['저는 무슨 일이 맞을까요', 'work'], ['내 사업을 해도 될까요', 'biz'], ['이사 가도 될까요', 'house'], ['이 사람이랑 맞을까요', 'match'], ['자격증 시험에 붙을까요', 'exam'], ['친구 때문에 힘들어요', 'people'], ['여자친구와 화해할까요', 'match'], ['요즘 자주 아파요', 'health'], ['제 성격이 궁금해요', 'self'],
      ['2027년, 나에게 어떤 해일까요?', 'year'], ['회사를 옮겨도 될까요?', 'move'], ['돈이 왜 안 모일까요?', 'money'], ['언제 좋은 사람을 만날까요?', 'love'],
      ['우리 둘, 잘 맞을까요?', 'match'], ['나는 어떤 일을 잘할까요?', 'work'], ['요즘 왜 이렇게 안 풀릴까요?', 'stuck'], ['나는 어떤 사람일까요?', 'self'], ['강아지 이름 추천', null],
    ];
    expect(cases.map(([q]) => [q, classify(q)])).toEqual(cases);
    expect(isCrisis('요즘 죽고 싶어요')).toBe(true);
    expect(isCrisis('배고파 죽겠어요')).toBe(false);
  });
  it('질문마다 파는 상품으로 이어지고, 예시 질문은 제 질문으로 읽힌다', () => {
    expect(TOPIC_IDS).toHaveLength(8);
    for (const id of [...TOPIC_IDS, ...MORE_IDS]) {
      expect(catalogItem(TOPIC_LIST[id].product), id).toBeTruthy();
      expect(classify(TOPIC_LIST[id].q)).toBe(id);
    }
  });
  it('인사말은 늦은 밤, 새해, 평소를 가린다', () => {
    expect(greeting(new Date(2027, 0, 3, 23))).toContain('늦은 시간');
    expect(greeting(new Date(2027, 0, 3, 5))).toContain('새해 복');
    expect(greeting(new Date(2027, 1, 7, 12))).toContain('새해 복');
    expect(greeting(new Date(2027, 1, 8, 12))).toContain('잘 오셨습니다');
    expect(greeting(new Date(2026, 11, 31, 21))).toContain('잘 오셨습니다');
  });
});
