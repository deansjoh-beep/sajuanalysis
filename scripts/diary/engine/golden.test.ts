/**
 * 골든 — 원본 파이썬(quarter.py·annual.py, weasyprint 대신 HTML 저장)이 만든 HTML 과 TS 렌더러 HTML 이 글자 하나까지 같은지.
 * 실제 인물 데이터라 fixtures-private/(gitignore)에만 있다 — 없으면 건너뛴다.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { renderAnnualHtml, renderQuarterHtml } from './render.ts';
import type { DiaryInput } from './input.ts';

const DIR = path.resolve(__dirname, '../../../fixtures-private/diary');
const has = existsSync(path.join(DIR, 'golden/q1.html')) && existsSync(path.join(DIR, 'content_golden_v2.json')) && existsSync(path.join(DIR, 'golden_input.json'));
// 파이썬 텍스트 모드가 윈도에서 CRLF 로 저장했다 — 메모리의 HTML 은 LF
const read = (f: string) => readFileSync(path.join(DIR, f), 'utf8').replace(/\r\n/g, '\n');

function goldenInput(): DiaryInput {
  const days: DiaryInput['days'] = {};
  for (const f of ['d2026.json', 'd2027.json', 'd2028.json']) for (const r of JSON.parse(read(f))) days[r.date] = r;
  const profile = JSON.parse(read('profile_golden.json'));
  return {
    year: 2027,
    content: JSON.parse(read('content_golden_v2.json')),
    days,
    natal: profile.natal,
    // 생년월일·대운은 개인정보라 비공개 픽스처에서 읽는다
    ...JSON.parse(read('golden_input.json')),
  };
}

/** 처음 다른 곳을 앞뒤 80자로 보여 준다 */
function firstDiff(a: string, b: string): string {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return i === a.length && a.length === b.length ? '' : `@${i}\n  TS : ${JSON.stringify(a.slice(Math.max(0, i - 80), i + 80))}\n  골든: ${JSON.stringify(b.slice(Math.max(0, i - 80), i + 80))}`;
}

describe.skipIf(!has)('다이어리 렌더러 골든 (원본 파이썬 HTML 과 동일)', () => {
  const input = has ? goldenInput() : (null as unknown as DiaryInput);
  for (const q of [1, 2, 3, 4] as const) {
    it(`${q}분기판`, () => {
      expect(firstDiff(renderQuarterHtml(input, q), read(`golden/q${q}.html`))).toBe('');
    });
  }
  it('연간판', () => {
    expect(firstDiff(renderAnnualHtml(input), read('golden/annual.html'))).toBe('');
  });
});
