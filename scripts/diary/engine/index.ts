/**
 * 다이어리 엔진 — 입력(명식·날짜 점수·content) → PDF 5권 + 품질 문제 목록.
 * 렌더는 원본 파이썬과 HTML 이 글자 하나까지 같다(golden.test.ts). PDF 는 로컬 크롬.
 */
import type { Browser } from 'puppeteer-core';
import type { GeneratedFiles } from '../batchCore.ts';
import type { DiaryInput } from './input.ts';
import { htmlToPdf, launchBrowser } from './pdf.ts';
import { EDITIONS, renderEditionHtml } from './render.ts';

export type { DiaryInput } from './input.ts';
export type { DiaryContent } from './content.ts';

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
