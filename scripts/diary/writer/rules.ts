/**
 * LLM 작가 글 규칙 — 길이 상한·금지어·해요체·이름 (HANDOFF spec/writer_prompt.md, content.schema.json).
 * 검사는 작가 호출마다 돌고, 걸린 항목만 다시 쓰게 한다(writer/index.ts).
 */
import type { DiaryContent, TipRules } from '../engine/content.ts';

/** 문제 하나 — path 는 사람이 읽는 위치(예: months.8.text, notes.08/17) */
export interface WriterIssue { path: string; message: string }

/** 길이 상한(글자, `**` 표시는 빼고 센다) — spec 스키마 + 이번에 더한 annual·daeun·kw */
export const MAX = {
  storyWho: 260, storyYear: 260, oneliner: 60, boost: 40,
  quarterOneliner: 60, quarterBody: 220,
  monthTheme: 16, monthText: 140, monthFlow: 120, monthAdv: 45, monthKw: 4,
  lifeTheme: 18, lifeWhy: 110, areaMain: 75, areaSub: 60, lucky: 18, check: 18,
  noteMin: 30, noteMax: 95,
  annualGoodBad: 70, flowSummary: 80, periodLabel: 6, periodText: 26, annualArea: 72, bestWorst: 45,
  purposeNote: 50, boostIntro: 60, boostExtra: 40, animalDays: 65, quarterTheme: 10,
  daeunCurrent: 70, daeunNext: 75, daeunNextShort: 6, daeunChange: 45, daeunPrepare: 26, daeunClosing: 55,
  tag: 22,
} as const;

/** 평범한 날 한 줄 팁(원본 공통값) — 십성 → 키워드·좋은 날 팁·조심할 날 팁. 사람마다 다른 건 TAGP·TAGN 뿐. */
export const BASE_TIP_RULES: Omit<TipRules, 'TAGN' | 'TAGP'> = {
  KW: { 정관: '명예', 편관: '도전', 정인: '도움', 편인: '아이디어', 비견: '동료', 겁재: '경쟁', 식신: '실력', 상관: '말·재능', 정재: '안정된 돈', 편재: '큰돈' },
  POS: {
    정관: '공식 약속과 대외 일이 잘 풀려요', 편관: '원칙대로 밀고 가면 인정받아요', 정인: '서류·결재·계약서 정리에 좋아요',
    편인: '기획하고 구상하기 좋은 날이에요', 비견: '동료·파트너와 손잡기 좋아요', 겁재: '함께하면 좋지만 지출은 챙기세요',
    식신: '실무와 아이디어 정리가 잘돼요', 상관: '발표나 글쓰기에 힘이 실려요', 정재: '돈 정리와 정산에 좋아요',
    편재: '기회를 살피되 결정은 천천히 하세요',
  },
  NEG: {
    정관: '윗분 요구에는 글로 답하세요', 편관: '부담스러운 일엔 바로 답하지 말고 하루 생각하세요', 정인: '서류는 한 번 더 확인하세요',
    편인: '생각이 많아지는 날, 메모로 정리하세요', 비견: '고집끼리 부딪히기 쉬워요', 겁재: '돈 빌려주기·보증은 피하세요',
    식신: '일을 벌이지 말고 쉬어 가세요', 상관: '말실수 조심, 들어 주는 쪽에 서세요', 정재: '작은 지출이 새지 않나 살펴보세요',
    편재: '투자·지분 결정은 미루세요',
  },
};

/** 사주 전문용어 — 본문에 쓰면 안 된다(spec 금지어 표). 관계 이름(○○합·○○충·○○형)은 sajucal 이 붙이는 태그 전부. */
const BANNED_WORDS = [
  '정관', '편관', '정인', '편인', '비견', '겁재', '식신', '상관', '정재', '편재', '십성', '십신',
  '일간', '원국', '천간', '용신', '희신', '기신', '구신', '한신', '신강', '신약', '조후', '격국',
  '관인상생', '살인상생', '복음', '삼합', '육합', '대운수', '세운', '월건', '일진',
];
const BANNED_RE = [
  /[갑을병정무기경신임계][갑을병정무기경신임계]합/, // 병신합 등
  /[자축인묘진사오미신유술해]{2}(합|충|형)/, // 자오충·사해충·해해자형 등
  /[자축인묘진사오미신유술해]{3} ?[수목화금토]국/, // 신자진 수국 등
  /[갑을병정무기경신임계][자축인묘진사오미신유술해]충/,
  /지지(?![해하를받])/, // '지지해 주는' 같은 일상어는 허용
];
/** 한자(간지는 한글로만) */
const HANJA_RE = /[\u3400-\u9fff]/;

/** `**` 표시를 뺀 길이 */
export const plainLen = (s: string) => s.replace(/\*\*/g, '').length;

/** 금지어·한자 */
export function bannedIn(s: string): string[] {
  const out = BANNED_WORDS.filter((w) => s.includes(w));
  for (const re of BANNED_RE) { const m = re.exec(s); if (m) out.push(m[0]); }
  if (HANJA_RE.test(s)) out.push('한자');
  return out;
}

/** 해요체 — 문장마다 "…요"로 끝나는지(물음·느낌표 허용). 끝이 요가 아닌 문장을 돌려준다. */
export function nonHaeyo(s: string): string[] {
  const sentences = s.replace(/\*\*/g, '').split(/(?<=[.!?])\s+/).map((x) => x.trim()).filter(Boolean);
  return sentences.filter((x) => !/요[.!?]?["')\]]*$/.test(x));
}

type Kind = 'prose' | 'label';
export interface FieldSpec { path: string; text: string; max: number; min?: number; kind: Kind }

/** 필드 목록 → 문제 목록. prose 는 해요체 검사, label(제목·한 단어)은 길이·금지어만. */
export function checkFields(fields: FieldSpec[], names: string[] = []): WriterIssue[] {
  const issues: WriterIssue[] = [];
  for (const f of fields) {
    const t = (f.text ?? '').trim();
    if (!t) { issues.push({ path: f.path, message: '비어 있어요' }); continue; }
    const n = plainLen(t);
    if (n > f.max) issues.push({ path: f.path, message: `${n}자 — ${f.max}자 이하로 줄여 주세요` });
    if (f.min && n < f.min) issues.push({ path: f.path, message: `${n}자 — ${f.min}자 이상으로 늘려 주세요` });
    const b = bannedIn(t);
    if (b.length) issues.push({ path: f.path, message: `전문용어·한자 금지: ${[...new Set(b)].join(', ')}` });
    if (f.kind === 'prose') {
      const bad = nonHaeyo(t);
      if (bad.length) issues.push({ path: f.path, message: `해요체(…요)로 끝내 주세요: "${bad[0].slice(-15)}"` });
    }
    for (const nm of names) if (nm && t.includes(nm)) issues.push({ path: f.path, message: '고객 이름을 넣지 마세요' });
    if (/\*\*[^*]*$/.test(t.replace(/\*\*[^*]+\*\*/g, ''))) issues.push({ path: f.path, message: '굵게 표시(**)가 닫히지 않았어요' });
  }
  return issues;
}

/** 다 모은 content 의 마지막 검사 — '(대운)' 괄호 표기는 전체에서 한 번까지, 그 밖의 '대운'은 금지 */
export function checkWholeContent(c: DiaryContent): WriterIssue[] {
  const texts: Array<[string, string]> = [];
  const walk = (v: unknown, p: string) => {
    if (typeof v === 'string') texts.push([p, v]);
    else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${p}.${i}`));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, p ? `${p}.${k}` : k);
  };
  walk({ ...c, tip_rules: undefined, person: undefined }, '');
  const issues: WriterIssue[] = [];
  let paren = 0;
  for (const [p, t] of texts) {
    const all = (t.match(/대운/g) ?? []).length;
    const inParen = (t.match(/\(대운\)/g) ?? []).length;
    paren += inParen;
    if (all > inParen) issues.push({ path: p, message: "'대운'은 '10년마다 바뀌는 큰 운'으로 풀어 쓰세요" });
  }
  if (paren > 1) issues.push({ path: '전체', message: "'(대운)' 괄호 표기는 한 번만 쓰세요" });
  return issues;
}
