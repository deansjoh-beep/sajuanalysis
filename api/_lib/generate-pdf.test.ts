import * as fs from 'node:fs';
import * as path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const page = {
  setRequestInterception: vi.fn(async () => {}),
  on: vi.fn(),
  setContent: vi.fn(async (_html: string, _opts: { waitUntil: string }) => {}),
  evaluate: vi.fn(async (): Promise<string[]> => []),
  pdf: vi.fn(async () => new Uint8Array([1, 2, 3])),
};
const browser = { newPage: vi.fn(async () => page), close: vi.fn(async () => {}) };
vi.mock('puppeteer-core', () => ({ default: { launch: vi.fn(async () => browser) } }));
vi.mock('./rate-limit.js', () => ({ checkVercelRateLimit: () => true, pdfLimiter: {} }));

import handler from '../generate-pdf';

async function call() {
  const res: any = { statusCode: 200, setHeader: vi.fn(), send: vi.fn(), json: vi.fn() };
  res.status = vi.fn((code: number) => { res.statusCode = code; return res; });
  await handler({ method: 'POST', headers: {}, body: { html: '<html><head></head><body>사주</body></html>' } } as any, res);
  return res;
}

describe('generate-pdf', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // 실제 실행 파일은 띄우지 않는다 — 경로 존재 확인만 통과시키면 된다.
    vi.stubEnv('CHROME_PATH', process.execPath);
    vi.stubEnv('VERCEL', '');
    vi.stubEnv('PDF_API_TOKEN', '');
    // 저장소 업로드가 실제로 일어나지 않게 막는다.
    for (const key of ['FIREBASE_SERVICE_ACCOUNT_JSON', 'FIREBASE_SERVICE_ACCOUNT_BASE64', 'FIREBASE_PROJECT_ID']) vi.stubEnv(key, '');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  it('성공하면 load를 기다려 인쇄하고 브라우저를 닫는다', async () => {
    const res = await call();
    expect(res.send).toHaveBeenCalledOnce();
    expect(page.setContent.mock.calls[0][1].waitUntil).toBe('load');
    expect(page.evaluate.mock.invocationCallOrder[0]).toBeLessThan(page.pdf.mock.invocationCallOrder[0]);
    expect(browser.close).toHaveBeenCalledOnce();
  });

  it.each(['setContent', 'evaluate', 'pdf'] as const)('%s 단계에서 실패해도 브라우저를 닫고 500을 준다', async (step) => {
    page[step].mockRejectedValueOnce(new Error('boom'));
    const res = await call();
    expect(res.statusCode).toBe(500);
    expect(browser.close).toHaveBeenCalledOnce();
  });

  it('페이지를 열지 못해도 브라우저를 닫는다', async () => {
    browser.newPage.mockRejectedValueOnce(new Error('boom'));
    expect((await call()).statusCode).toBe(500);
    expect(browser.close).toHaveBeenCalledOnce();
  });

  it('두 경로 모두 신호가 누락될 수 있는 networkidle을 기다리지 않는다', () => {
    for (const rel of ['../generate-pdf.ts', '../../server.ts']) {
      const source = fs.readFileSync(path.join(__dirname, rel), 'utf8');
      expect(source, rel).not.toMatch(/waitUntil:\s*\[?\s*['"]networkidle/);
      expect(source, rel).toContain('setPdfContent(page');
    }
  });
});
