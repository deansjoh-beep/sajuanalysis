/**
 * 연애·결혼운 가이드북과 직업운 리포트의 "3년 흐름"이 다루는 해.
 *
 * 자동으로 넘어가지 않는다. 캐릭터 사이트 등 판매 화면이 연도를 문구로 안내하므로
 * 해를 바꿀 때는 그 문구도 같은 날 함께 바꾼다(지침·프롬프트·세운 데이터는 아래 표만 고치면 모두 따라온다).
 */
export const THREE_YEAR_FLOW = [
  { year: 2027, hangul: '정미', hanja: '丁未', detail: '천간 丁(음화), 지지 未(토)' },
  { year: 2028, hangul: '무신', hanja: '戊申', detail: '천간 戊(양토), 지지 申(금)' },
  { year: 2029, hangul: '기유', hanja: '己酉', detail: '천간 己(음토), 지지 酉(금)' },
] as const;

const [first, , last] = THREE_YEAR_FLOW;

export const FLOW_FIRST_YEAR = first.year;
/** '2027·2028·2029' */
export const FLOW_YEARS_TEXT = THREE_YEAR_FLOW.map((y) => y.year).join('·');
/** '2027~2029' */
export const FLOW_RANGE_TEXT = `${first.year}~${last.year}`;
/** 프롬프트 [세운 데이터] 블록 */
export const FLOW_SEUN_TEXT = THREE_YEAR_FLOW.map((y) => `${y.year}년: ${y.hangul}(${y.hanja}) — ${y.detail}`).join('\n');
/** 지침의 [SEUN_BLOCK] 작성 틀 — 첫 해에만 작성 요령을 적는다 */
export const flowSeunBlocks = (guide: string): string =>
  THREE_YEAR_FLOW.map((y, i) => `[SEUN_BLOCK] ${y.year}년 ${y.hangul}(${y.hanja}): {${i === 0 ? guide : '동일 구조'}}`).join('\n');
