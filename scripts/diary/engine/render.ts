/** 다이어리 HTML 조립 — 분기판·연간판 + 인쇄 CSS. PDF 는 pdf.ts. */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderAnnualPages } from './annual.ts';
import { wrapHtml } from './common.ts';
import type { DiaryInput } from './input.ts';
import { renderQuarterPages } from './quarter.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
// 파이썬 open() 처럼 줄바꿈을 LF 로 맞춘다
const css = (f: string) => readFileSync(path.join(HERE, f), 'utf8').replace(/\r\n/g, '\n');

export type Edition = 'annual' | 'q1' | 'q2' | 'q3' | 'q4';
export const EDITIONS: Edition[] = ['annual', 'q1', 'q2', 'q3', 'q4'];

export function renderQuarterHtml(input: DiaryInput, q: 1 | 2 | 3 | 4): string {
  return wrapHtml(css('style.css'), renderQuarterPages(input, q));
}

export function renderAnnualHtml(input: DiaryInput): string {
  return wrapHtml(css('style.css') + css('annual.css'), renderAnnualPages(input));
}

export function renderEditionHtml(input: DiaryInput, e: Edition): string {
  return e === 'annual' ? renderAnnualHtml(input) : renderQuarterHtml(input, Number(e[1]) as 1 | 2 | 3 | 4);
}
