/**
 * 2027 신년운세 리포트 PDF — 다이어리 묶음에 함께 넣는다(OWNER 2026-12-25).
 *
 * 사이트에서 파는 신년운세와 같은 프롬프트·같은 품질 평가·같은 모델·같은 PDF 틀을 쓴다
 * (premiumReportCore + reportPdf). 다른 점은 두 가지다.
 *  - 브라우저가 아니라 밤 배치가 만든다: 프록시 대신 Anthropic 을 직접 부르고, PDF 는 로컬 크롬·로컬 글꼴로 찍는다.
 *  - 지켜보는 사람이 없다: 보정 뒤에도 구조가 빠졌거나 금칙어가 남으면 보내지 않고 issues 로 넘겨 실패 처리한다.
 * 고객 이름은 모델에도 리포트에도 넣지 않는다.
 */
import type { Browser } from 'puppeteer-core';
import { claudeStreamAggregate } from '../../api/_lib/claude-stream.ts';
import { buildMyeongsikFromBirth } from '../../src/lib/buildMyeongsik.ts';
import { assemblePremiumReportPrompt, evaluatePremiumReportQuality, type PremiumReportQuality } from '../../src/lib/premiumReportCore.ts';
import { PDF_SERIF_FONT_LINKS } from '../../src/lib/pdfFonts.ts';
import { buildReportPdfHtml, stripMarkers } from '../../src/lib/reportPdf.ts';
import { buildReportInputFromBirth, type BirthFormInput } from '../../src/lib/runReportGeneration.ts';
import { assertTestBudget, recordUsage } from '../ai/usage.ts';
import { htmlToPdf, launchBrowser } from './engine/pdf.ts';

const PRODUCT = 'yearly2027' as const;
/** 사이트(generatePremiumReport)와 같은 모델·한도 */
const MODEL = 'claude-sonnet-5';
const MAX_TOKENS = 32_000;
const REPAIR_BELOW = 80;

export type ReportLlm = (system: string, user: string) => Promise<string>;

export function anthropicReportLlm(): ReportLlm {
  const key = (process.env.ANTHROPIC_API_KEY || '').trim();
  return async (system, user) => {
    if (!key) throw new Error('ANTHROPIC_API_KEY 미설정');
    assertTestBudget();
    const { status, data } = await claudeStreamAggregate(key, {
      model: MODEL,
      system,
      messages: [{ role: 'user', content: user }],
      max_tokens: MAX_TOKENS,
      thinking: { type: 'disabled' },
    });
    if (data?.usage) recordUsage('신년운세', { model: MODEL, inputTokens: data.usage.input_tokens, outputTokens: data.usage.output_tokens });
    if (status !== 200) throw new Error(`신년운세 모델 오류 ${status}: ${String(data?.error?.message ?? '').slice(0, 120)}`);
    if (data.stop_reason !== 'end_turn') throw new Error(`신년운세 글이 끝까지 오지 않았어요(${data.stop_reason})`);
    return String(data.content?.[0]?.text ?? '');
  };
}

/** 고객에게 보내면 안 되는 문제 — 분량·용어 밀도는 사이트와 같이 넘어간다 */
const isBlocking = (issue: string) => /파싱 실패|필수 섹션 누락|월별 블록 부족|본문이 너무 짧음|금칙어/.test(issue);

export async function writeYearlyReport(birth: BirthFormInput, llm: ReportLlm): Promise<PremiumReportQuality> {
  const input = buildReportInputFromBirth(birth, PRODUCT);
  const { system, user, analysis, yearlyFacts } = assemblePremiumReportPrompt(input);
  const evaluate = (text: string) =>
    evaluatePremiumReportQuality(PRODUCT, text, [], analysis.daeun.length, { reportLevel: input.reportLevel, yearlyFacts });
  const first = evaluate(await llm(system, user));
  if (first.score >= REPAIR_BELOW && !first.issues.some(isBlocking)) return first;
  const repair = [
    '[품질 보정 모드 - 최우선]',
    '- 아래 누락/불충분 항목을 반드시 모두 보완하세요.',
    '- 기존 텍스트를 요약하지 말고, 동일 Output Format을 유지한 완전한 본문을 다시 작성하세요.',
    '',
    '[보완 필요 항목]',
    ...first.issues.map((i) => `- ${i}`),
  ].join('\n');
  const second = evaluate(await llm(`${system}\n\n${repair}`, user));
  const blocks = (q: PremiumReportQuality) => q.issues.filter(isBlocking).length;
  if (blocks(second) !== blocks(first)) return blocks(second) < blocks(first) ? second : first;
  return second.score >= first.score ? second : first;
}

/** 웹 글꼴 링크 대신 배치의 로컬 Noto Serif 를 쓰는 HTML (htmlToPdf 가 글꼴을 끼워 넣을 자리도 맞춘다) */
export function yearlyReportHtml(q: PremiumReportQuality, birth: BirthFormInput, code: string): string {
  return buildReportPdfHtml({
    code,
    productLabel: '2027 신년운세 리포트',
    myeongsik: buildMyeongsikFromBirth(birth),
    sections: q.sections.filter((s) => s.id !== 'cover' && Boolean(stripMarkers(s.summary) || stripMarkers(s.content))),
    codeNote: '사이트의 ‘리포트 조회’에서 이 코드로 90일 동안 다시 내려받을 수 있습니다.',
  })
    .replace('<head><meta charset="utf-8"/>', '<head><meta charset="utf-8">')
    .replace(PDF_SERIF_FONT_LINKS, '')
    .replaceAll("'Noto Serif KR'", "'Noto Serif CJK KR'");
}

export async function renderYearlyReport(
  birth: BirthFormInput,
  code: string,
  llm: ReportLlm,
  browser?: Browser,
): Promise<{ pdf: Buffer; issues: string[] }> {
  const q = await writeYearlyReport(birth, llm);
  const own = browser ? null : await launchBrowser();
  try {
    const r = await htmlToPdf(browser ?? own!, yearlyReportHtml(q, birth, code), { contentWidthMm: 178, families: ['Noto Serif CJK KR'] });
    return { pdf: r.pdf, issues: [...q.issues.filter(isBlocking), ...r.issues].map((x) => `신년운세 ${x}`) };
  } finally {
    await own?.close();
  }
}
