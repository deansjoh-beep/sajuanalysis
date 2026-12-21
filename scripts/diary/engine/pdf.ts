/**
 * HTML → PDF (로컬 크롬, puppeteer-core) + 품질 검사(HANDOFF 2단계).
 *
 * 원본은 weasyprint 였다. 노트북 배치에서 GTK 런타임 없이 돌도록 크롬으로 바꿨다 — 인쇄 CSS(@page :left/:right,
 * 쪽 번호 여백 상자, 쪽마다 고정 높이 section)는 그대로 쓴다.
 * 넘침 검사: 원본 CSS 는 overflow:hidden 이라 넘친 글이 조용히 잘린다. 인쇄 모드로 배치한 뒤
 * 쪽(section)·칸마다 scrollHeight 가 보이는 높이를 넘는지 재서 잡는다(pdftotext 표식 대신).
 */
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import puppeteer, { type Browser } from 'puppeteer-core';

const CHROME_CSS = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'chrome.css'), 'utf8');

const CHROME_PATHS = [
  process.env.CHROME_PATH || '',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean);

/** 원본 CSS 의 'Noto Sans CJK KR'·'Noto Serif CJK KR' 에 붙일 글꼴 파일 (환경변수로 바꿀 수 있다) */
function fontFile(kind: 'sans' | 'serif'): string {
  const env = kind === 'sans' ? process.env.DIARY_FONT_SANS : process.env.DIARY_FONT_SERIF;
  const name = kind === 'sans' ? 'NotoSansKR' : 'NotoSerifKR';
  const home = os.homedir();
  const candidates = [
    env || '',
    `C:\\Windows\\Fonts\\${name}-VF.ttf`,
    path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'Windows', 'Fonts', `${name}-VF.ttf`),
    path.join(home, 'Library', 'Fonts', `${name}-VF.ttf`),
    `/Library/Fonts/${name}-VF.ttf`,
    `/usr/share/fonts/truetype/noto/${name}-VF.ttf`,
  ].filter(Boolean);
  const hit = candidates.find((p) => existsSync(p));
  if (!hit) {
    throw new Error(`${name} 글꼴 파일을 찾지 못했어요. Google Fonts 의 ${name} 가변 글꼴을 설치하거나 ${kind === 'sans' ? 'DIARY_FONT_SANS' : 'DIARY_FONT_SERIF'} 로 경로를 지정하세요.`);
  }
  return hit;
}

function fontCss(): string {
  const face = (family: string, file: string) =>
    `@font-face{font-family:'${family}';src:url('${pathToFileURL(file).href}');font-weight:100 900;font-style:normal;}`;
  return face('Noto Sans CJK KR', fontFile('sans')) + face('Noto Serif CJK KR', fontFile('serif'));
}

export async function launchBrowser(): Promise<Browser> {
  const executablePath = CHROME_PATHS.find((p) => existsSync(p));
  if (!executablePath) throw new Error('크롬을 찾지 못했어요. Google Chrome 을 설치하거나 CHROME_PATH 를 지정하세요.');
  return puppeteer.launch({ executablePath, headless: true, args: ['--allow-file-access-from-files'] });
}

export interface PdfResult {
  pdf: Buffer;
  /** 넘침·글꼴 문제 — 비어 있어야 통과 */
  issues: string[];
  sections: number;
}

/** 인쇄 본문 폭 148mm − 안쪽 18mm − 바깥 12mm */
const CONTENT_WIDTH_PX = Math.round((118 / 25.4) * 96);

export interface PdfOptions {
  /** 넘침 검사 화면 폭(mm) — 기본은 다이어리 A5 본문 118mm. 캘린더(A4 가로)는 273mm */
  contentWidthMm?: number;
  /** 불러왔는지 확인할 글꼴 — 기본 고딕·명조 둘 다 */
  families?: string[];
}

export async function htmlToPdf(browser: Browser, html: string, opts: PdfOptions = {}): Promise<PdfResult> {
  const widthPx = opts.contentWidthMm ? Math.round((opts.contentWidthMm / 25.4) * 96) : CONTENT_WIDTH_PX;
  const families = opts.families ?? ['Noto Sans CJK KR', 'Noto Serif CJK KR'];
  const dir = mkdtempSync(path.join(os.tmpdir(), 'diary-'));
  const file = path.join(dir, 'book.html');
  const withFonts = html.replace('<head><meta charset="utf-8">', `<head><meta charset="utf-8"><style>${fontCss()}</style>`);
  writeFileSync(file, withFonts.replace('</head>', `<style>${CHROME_CSS}</style></head>`), 'utf8');
  const page = await browser.newPage();
  try {
    await page.emulateMediaType('print');
    await page.setViewport({ width: widthPx, height: 800 });
    await page.goto(pathToFileURL(file).href, { waitUntil: 'load' });
    const check = await page.evaluate(async (fams: string[]) => {
      await document.fonts.ready;
      const issues: string[] = [];
      for (const fam of fams) {
        if (![...document.fonts].some((f) => f.family.replace(/["']/g, '') === fam && f.status === 'loaded')) issues.push(`글꼴 불러오기 실패: ${fam}`);
      }
      const secs = [...document.querySelectorAll('section.page')] as HTMLElement[];
      secs.forEach((s, i) => {
        // scrollHeight 는 마지막 상자의 바깥 여백까지 세서, 요소가 실제로 끝나는 곳으로 잰다
        const bottom = s.getBoundingClientRect().bottom;
        const over = [...s.querySelectorAll<HTMLElement>('*')].some((el) => el.getBoundingClientRect().bottom > bottom + 1);
        if (over) { issues.push(`${i + 1}쪽: 글이 쪽 높이를 넘쳐요`); return; }
        for (const el of s.querySelectorAll<HTMLElement>('*')) {
          const cs = getComputedStyle(el);
          const clipped = cs.overflowY === 'hidden' || cs.overflow === 'hidden';
          if (clipped && el.scrollHeight > el.clientHeight + 1 && (el.textContent || '').trim()) {
            issues.push(`${i + 1}쪽: '${el.className}' 칸의 글이 넘쳐요`);
            return;
          }
        }
      });
      return { issues, sections: secs.length };
    }, families);
    const pdf = Buffer.from(await page.pdf({ preferCSSPageSize: true, printBackground: true }));
    return { pdf, issues: check.issues, sections: check.sections };
  } finally {
    await page.close().catch(() => {});
    rmSync(dir, { recursive: true, force: true });
  }
}
