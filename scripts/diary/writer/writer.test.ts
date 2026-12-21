/**
 * LLM 작가 — 가짜 모델로 호출 수·재시도·조립·이름 미전송·렌더 연결을 본다(네트워크 없음, 가짜 명식).
 */
import { describe, expect, it } from 'vitest';
import { planDiary } from '../engine/plan.ts';
import { EDITIONS, renderEditionHtml } from '../engine/render.ts';
import { buildFacts } from './facts.ts';
import { writeContent, type Llm, type LlmRequest } from './index.ts';
import { bannedIn, checkFields, checkWholeContent, nonHaeyo } from './rules.ts';
import { periodIssues } from './prompt.ts';

const BIRTH = { birthDate: '1988-03-14', calendar: '양력' as const, birthTime: '07:30', gender: '여' as const };
const PLAN = planDiary(BIRTH, 2027);
const NAME = '가나다';

/** 스키마를 따라 글을 채우는 가짜 모델. 첫 초안은 34자 문장, 고칠 곳이 있으면 짧은 "좋아요". */
function fakeLlm(log: LlmRequest[]): Llm {
  const S = '차분하게 정리하면 일이 잘 풀려요. 무리하지 말고 쉬어 가세요.';
  const PERIODS = ['1월', '2~3월', '4~7월', '8~10월', '11~12월'];
  return async (req) => {
    log.push(req);
    const retry = req.user.includes('## 고칠 곳');
    const fill = (sch: Record<string, unknown>, path: string[]): unknown => {
      if (sch.type === 'object') {
        const props = sch.properties as Record<string, Record<string, unknown>>;
        return Object.fromEntries(Object.entries(props).map(([k, v]) => [k, fill(v, [...path, k])]));
      }
      if (path[0] === 'periods' && path[2] === 'label') return PERIODS[Number(path[1]) - 1];
      return retry ? '좋아요' : S;
    };
    return { json: fill(req.schema, []), usage: { model: 'fake', inputTokens: 1000, outputTokens: 500, cacheReadTokens: 0 } };
  };
}

describe('facts', () => {
  const f = buildFacts(PLAN, 2027);
  it('해설할 날 = 그해 ◎◎·◎·▲▲ 날 전부', () => {
    const want = Object.values(PLAN.days).filter((r) => r.date.startsWith('2027-') && ['◎◎', '◎', '▲▲'].includes(r.rating)).length;
    expect(f.months.flatMap((m) => m.note_days)).toHaveLength(want);
  });
  it('별점 분포·월 안내 꼴', () => {
    expect(f.months.map((m) => m.stars).sort()).toEqual([2, 2, 2, 2, 3, 3, 3, 4, 4, 4, 4, 5]);
    for (const m of f.months) expect(m.info).toMatch(new RegExp(`^${m.month}월 \\d{1,2}일\\(.+\\)부터 .+월이에요$`));
  });
  it('작가에게 가는 사실에 전문용어·한자가 없다', () => {
    const { tags, ...rest } = f;
    expect(bannedIn(JSON.stringify(rest))).toEqual([]);
    expect(bannedIn(JSON.stringify(tags.map(({ name: _n, ...t }) => t)))).toEqual([]);
  });
});

describe('rules', () => {
  it('금지어·한자', () => {
    expect(bannedIn('정관이 들어와요')).toContain('정관');
    expect(bannedIn('사해충이 있어요')).toContain('사해충');
    expect(bannedIn('甲木')).toContain('한자');
    expect(bannedIn('친구가 지지해 줘요')).toEqual([]);
  });
  it('해요체', () => {
    expect(nonHaeyo('좋아요. 쉬어 가세요!')).toEqual([]);
    expect(nonHaeyo('좋습니다. 쉬세요.')).toEqual(['좋습니다.']);
  });
  it('길이·이름', () => {
    const issues = checkFields([{ path: 'x', text: `${NAME}님 좋아요`, max: 5, kind: 'prose' }], [NAME]);
    expect(issues.map((i) => i.message).join()).toMatch(/이하로.*이름/);
  });
  it('시기 이름은 1~12월을 빈틈없이', () => {
    expect(periodIssues(['1월', '2~3월', '4~7월', '8~10월', '11~12월'])).toEqual([]);
    expect(periodIssues(['1월', '3~4월', '5~7월', '8~10월', '11~12월'])).toHaveLength(1);
    expect(periodIssues(['1월', '2~3월', '4~7월', '8~10월', '11월'])).toHaveLength(1);
  });
});

describe('writeContent (가짜 모델)', async () => {
  const log: LlmRequest[] = [];
  const w = await writeContent(PLAN, 2027, { name: NAME }, fakeLlm(log));

  it('첫 호출 14번 + 짧은 칸만 다시 쓰기', () => {
    expect(log.filter((r) => !r.label.includes('#retry'))).toHaveLength(14);
    expect(log.filter((r) => r.label.includes('#retry')).length).toBeGreaterThan(0);
    expect(w.issues).toEqual([]);
  });
  it('이름은 모델에 보내지 않고 표지에만', () => {
    for (const r of log) expect(r.user + r.system).not.toContain(NAME);
    expect(w.content.person.name).toBe(NAME);
  });
  it('엔진 값(간지·별점·날짜)은 그대로, notes 키는 엔진 목록과 같다', () => {
    const f = w.facts;
    expect(Object.keys(w.content.notes).sort()).toEqual(f.months.flatMap((m) => m.note_days.map((d) => d.key)).sort());
    expect(w.content.months[8].stars).toBe(f.months[7].stars);
    expect(w.content.annual.best.map(([d]) => d)).toEqual(f.best.map((d) => d.date));
    expect(w.content.year_summary.oneliner.startsWith('2027년 한마디 — ')).toBe(true);
    expect(Object.keys({ ...w.content.tip_rules.TAGP, ...w.content.tip_rules.TAGN }).sort()).toEqual(f.tags.map((t) => t.name).sort());
    expect(checkWholeContent(w.content)).toEqual([]);
  });
  it('연간판·분기판 HTML 이 만들어진다', () => {
    const input = { year: 2027, content: w.content, days: PLAN.days, natal: PLAN.natal, birth: PLAN.birth, daeunChange: PLAN.daeunChange, daeun: PLAN.daeun };
    for (const e of EDITIONS) expect(renderEditionHtml(input, e).length).toBeGreaterThan(10000);
  });
});
