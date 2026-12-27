// 저장소 루트에서: node character-site/scripts/build-share.mjs
// 공유 이미지와 아이콘을 다시 만든다. design/og-source.html 이나 public/favicon.svg 를 고친 뒤에만 실행한다.
import { chromium } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const at = (p) => fileURLToPath(new URL(p, import.meta.url));
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.goto(new URL('../design/og-source.html', import.meta.url).href, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: at('../public/img/og.jpg'), type: 'jpeg', quality: 86 });
  const svg = await readFile(at('../public/favicon.svg'), 'utf8');
  for (const size of [32, 180]) {
    await page.setViewportSize({ width: size, height: size });
    // 아이폰은 모서리를 직접 둥글게 자르므로 큰 아이콘은 네모로 채운다
    await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${size === 180 ? svg.replace(' rx="14"', '') : svg}`);
    await page.screenshot({ path: at(`../public/img/icon-${size}.png`), omitBackground: true });
  }
} finally { await browser.close(); }
console.log('공유 이미지와 아이콘 생성 완료');
