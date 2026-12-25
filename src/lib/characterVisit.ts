import { CHARACTER_SOURCE, type CharacterStep } from './characterSales';

/**
 * 캐릭터 사이트에서 온 방문인지 이 탭에서만 기억하고(sessionStorage), 구매 흐름의 횟수를 서버에 알린다.
 * 집계는 부가 기능이라 어떤 실패도 구매를 막지 않는다.
 */
const KEY = 'sj_visit_source';

export function visitSource(): typeof CHARACTER_SOURCE | undefined {
  try {
    if (new URLSearchParams(window.location.search).get('utm_source') === CHARACTER_SOURCE) sessionStorage.setItem(KEY, CHARACTER_SOURCE);
    return sessionStorage.getItem(KEY) === CHARACTER_SOURCE ? CHARACTER_SOURCE : undefined;
  } catch {
    return undefined;
  }
}

export function trackCharacter(step: Exclude<CharacterStep, 'paid'>, sku: string): void {
  if (!visitSource()) return;
  try {
    // 새로고침해도 구매 화면 도착은 상품마다 한 번만 센다
    if (step === 'visit') {
      if (sessionStorage.getItem(`${KEY}:${sku}`)) return;
      sessionStorage.setItem(`${KEY}:${sku}`, '1');
    }
    // 결제창으로 넘어가도 요청이 끊기지 않게 keepalive
    void fetch('/api/payment/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source: CHARACTER_SOURCE, step, sku }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // 무시
  }
}
