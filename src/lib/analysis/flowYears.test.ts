import { describe, expect, it } from 'vitest';
import { answer, type Birth } from '../landing/answers';
import { assemblePremiumReportPrompt } from '../premiumReportCore';
import type { ReportInputData } from '../premiumOrderStore';
import { checkFlowText, type FlowYears } from './flowYears';

const births: Birth[] = Array.from({ length: 48 }, (_, i) => ({
  date: `${1955 + i}-${String((i * 5) % 12 + 1).padStart(2, '0')}-${String((i * 7) % 28 + 1).padStart(2, '0')}`,
  time: i % 5 ? `${String((i * 3) % 22 + 2).padStart(2, '0')}:20` : null, cal: i % 6 ? 'solar' : 'lunar', gender: i % 2 ? 'M' : 'F',
}));
const input = (b: Birth, productType: 'jobCareer' | 'loveMarriage'): ReportInputData => ({
  productType, name: '시험', gender: b.gender, birthDate: b.date, birthTime: b.time ?? '12:00', isLunar: b.cal !== 'solar', isLeap: false,
  unknownTime: !b.time, reportLevel: 'basic', interest: '첫 화면에서 온 질문', concern: '', lifeEvents: [], adminNotes: '',
} as unknown as ReportInputData);

describe('첫 화면과 유료 리포트의 3년 판정', () => {
  it.each([['move', 'jobCareer', '3년 이직 시기 판정'], ['love', 'loveMarriage', '3년 인연 시기 판정']] as const)('%s 대답과 %s 리포트가 해마다 같다', (topic, product, block) => {
    for (const b of births) {
      const strip = answer(topic, b)!.strip!.items;
      const { user, flowYears } = assemblePremiumReportPrompt(input(b, product));
      const text = user.split(`[${block}]\n`)[1].split('\n\n')[0];
      for (const { label, level } of strip) expect(text, JSON.stringify(b)).toContain(`${label}: ${level} —`);
      const best = strip.filter((x) => x.level === '좋음').map((x) => Number(x.label.slice(0, 4)));
      expect(flowYears!.best).toEqual(best);
    }
  }, 30_000);

  it('고민 칸이 비면 첫 화면의 질문을 직답할 고민으로 넘긴다', () => {
    expect(assemblePremiumReportPrompt(input(births[1], 'jobCareer')).user).toContain('[커리어 고민]\n첫 화면에서 온 질문');
    expect(assemblePremiumReportPrompt(input(births[1], 'loveMarriage')).user).toContain('[연애·결혼 고민]\n첫 화면에서 온 질문');
  });

  it('다른 해를 권하는 글을 잡고, 맞는 글은 지나간다', () => {
    const f: FlowYears = { kind: 'move', best: [2027], strong: true, years: [{ year: 2027, level: '좋음' }, { year: 2028, level: '보통' }, { year: 2029, level: '천천히' }] };
    const check = (content: string, flow = f) => checkFlowText([{ id: 'answer', summary: '', content }], flow);
    expect(check('옮기신다면 2027년이 가장 좋습니다. 2028년에는 조건을 먼저 보세요.')).toEqual([]);
    expect(check('2027년보다 2029년이 낫습니다. 이직은 2029년이 가장 좋은 때입니다.')).toHaveLength(1);
    expect(check('이직은 2028년이 적기입니다.')).toHaveLength(2);
    expect(check('2028년은 옮기기에 가장 좋은 해가 아닙니다. 2027년에 움직이세요.')).toEqual([]);
    expect(check('2028년에 이직하는 것이 가장 유리합니다.', { ...f, best: [] })).toHaveLength(1);
  });
});
