/**
 * 다이어리 엔진 — 입력(명식·날짜 점수·content) → PDF 5권 + 품질 문제 목록.
 * 렌더는 원본 파이썬과 HTML 이 글자 하나까지 같다(golden.test.ts). PDF 는 로컬 크롬.
 */
import type { Browser } from 'puppeteer-core';
import type { GeneratedFiles } from '../batchCore.ts';
import type { DiaryInput } from './input.ts';
import { htmlToPdf, launchBrowser } from './pdf.ts';
import { EDITIONS, renderEditionHtml } from './render.ts';
import { calendarIssues, renderCalendarHtml, type CalendarInput } from './calendar.ts';

export type { DiaryInput } from './input.ts';
export type { DiaryContent } from './content.ts';
export type { CalendarInput } from './calendar.ts';

/** 5권을 만들고 쪽마다 넘침·글꼴을 검사한다. 쪽수 검사(4의 배수)는 batchCore.qualityIssues 가 한다. */
export async function renderDiaryBooks(input: DiaryInput, browser?: Browser): Promise<GeneratedFiles> {
  const own = browser ? null : await launchBrowser();
  const b = browser ?? own!;
  const out: GeneratedFiles = { files: {}, issues: [] };
  try {
    for (const e of EDITIONS) {
      const r = await htmlToPdf(b, renderEditionHtml(input, e));
      out.files[e] = r.pdf;
      out.issues.push(...r.issues.map((x) => `${e} ${x}`));
    }
  } finally {
    await own?.close();
  }
  return out;
}

/** 운세 캘린더 1개(A4 가로 14쪽) — 내용 검사(해설 누락 등) + 넘침·글꼴 검사. 14쪽 검사는 batchCore.qualityIssues. */
export async function renderCalendar(input: CalendarInput, browser?: Browser): Promise<GeneratedFiles> {
  const own = browser ? null : await launchBrowser();
  const b = browser ?? own!;
  try {
    const opts = { contentWidthMm: 273, families: ['Noto Sans CJK KR'] };
    let r = await htmlToPdf(b, renderCalendarHtml(input), opts);
    // 6주짜리 달(1·5·10월 등)은 해설이 길면 넘친다 — 넘친 달력 쪽만 촘촘하게 한 번 더 그린다. 그래도 넘치면 issues 로 남는다.
    const over = r.issues.map((x) => Number(/^(\d+)쪽: 글이 쪽 높이를 넘쳐요$/.exec(x)?.[1])).filter((n) => n >= 3);
    if (over.length) r = await htmlToPdf(b, renderCalendarHtml(input, new Set(over)), opts);
    return { files: { calendar: r.pdf }, issues: [...calendarIssues(input), ...r.issues.map((x) => `calendar ${x}`)] };
  } finally {
    await own?.close();
  }
}
