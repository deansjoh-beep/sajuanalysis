/**
 * PDF용 HTML을 페이지에 넣고 웹폰트까지 준비되기를 기다린다.
 * api/generate-pdf.ts(Vercel)와 server.ts(로컬)가 함께 쓴다.
 */
import type { Page } from 'puppeteer-core';

/** HTML 로드 + 폰트 대기를 합친 제한 시간 */
const READY_TIMEOUT_MS = 60_000;
/** 폰트 렌더링 안정화 대기 */
const SETTLE_MS = 1500;

/** 문서가 받아올 수 있는 외부 주소 — 폰트 CDN 뿐이다 */
const ALLOWED_HOSTS = new Set(['fonts.googleapis.com', 'fonts.gstatic.com', 'cdn.jsdelivr.net', 'hangeul.pstatic.net']);

export function isAllowedPdfResource(raw: string): boolean {
  if (raw.startsWith('data:')) return true;
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' && ALLOWED_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}

/**
 * 받은 HTML 로 서버 안팎의 다른 주소에 접속하지 못하게 한다(SSRF 방지). 내용을 넣기 전에 부를 것.
 * - 스크립트를 끈다: 웹소켓은 요청 가로채기에 걸리지 않으므로 스크립트 자체를 막아야 한다.
 * - iframe·새로고침 같은 문서 요청도 허용 주소가 아니면 막는다(본문은 setContent 라 요청이 없다).
 */
export async function lockPdfPage(page: Page): Promise<void> {
  await page.setJavaScriptEnabled(false);
  await page.setRequestInterception(true);
  page.on('request', (request) => {
    void (isAllowedPdfResource(request.url()) ? request.continue() : request.abort()).catch(() => {});
  });
}

/**
 * ⚠️ waitUntil에 networkidle0/networkidle2를 쓰지 말 것.
 *    setContent는 about:blank 위에 document.write를 하는데, 이때 크롬이 load까지 마치고도
 *    networkAlmostIdle·networkIdle 신호를 아예 보내지 않는 경우가 있다(2026-12-25 실측:
 *    요청·폰트가 모두 끝났는데 24번 중 2번 신호 누락 → 제한 시간까지 멈췄다가 500).
 *    대신 load(스타일시트까지 완료)를 기다린 뒤 폰트 로드를 직접 확인한다.
 */
export async function setPdfContent(page: Page, html: string, timeoutMs = READY_TIMEOUT_MS): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  await page.setContent(html, { waitUntil: 'load', timeout: timeoutMs });

  // 운영 컨테이너에는 한글 시스템 폰트가 없어, 폰트가 덜 온 채 인쇄하면 글자가 빠진다.
  // 그래서 시간 안에 못 받으면 그냥 인쇄하지 않고 실패시킨다.
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const failed = await Promise.race([
      // tsx가 이름 있는 함수에 넣는 __name 헬퍼는 브라우저에 없으므로 안쪽에는 익명 함수만 쓴다.
      page.evaluate(async () => {
        // 레이아웃을 강제해 본문 글자에 필요한 서브셋 요청을 먼저 걸고 기다린다.
        void document.body?.offsetHeight;
        await document.fonts.ready;
        // 한글·한자를 함께 물려 두 계열의 400·700 서브셋이 내려오도록 강제한다.
        await Promise.allSettled(
          ['400 1em "Noto Serif KR"', '700 1em "Noto Serif KR"', '400 1em "Noto Sans KR"', '700 1em "Noto Sans KR"'].map(
            (font) => document.fonts.load(font, '甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥갑을병정무기경신임계'),
          ),
        );
        void document.body?.offsetHeight;
        await document.fonts.ready;
        return Array.from(document.fonts)
          .filter((face) => face.status === 'error')
          .map((face) => `${face.family} ${face.weight}`);
      }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`PDF 폰트 로드 시간 초과(${timeoutMs}ms)`)),
          Math.max(deadline - Date.now(), 1000),
        );
      }),
    ]);
    if (failed.length > 0) {
      console.warn(`[generate-pdf] 폰트 ${failed.length}개 로드 실패: ${[...new Set(failed)].join(', ')}`);
    }
  } finally {
    clearTimeout(timer);
  }

  await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
}
