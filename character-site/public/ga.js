// 방문 통계(GA4). 기존 사이트와 같은 측정 ID를 쓰고, 보고서에서는 호스트 이름으로 구분한다.
// 이름과 생년월일은 보내지 않는다. 내 컴퓨터에서 시험할 때는 기록하지 않는다.
window.dataLayer = window.dataLayer || [];
function gtag() { dataLayer.push(arguments); }
if (!['localhost', '127.0.0.1'].includes(location.hostname)) {
  gtag('js', new Date());
  gtag('config', 'G-SGD9H8VXWB', { allow_google_signals: false, allow_ad_personalization_signals: false });
  const s = document.createElement('script');
  s.async = true;
  s.src = 'https://www.googletagmanager.com/gtag/js?id=G-SGD9H8VXWB';
  document.head.append(s);
}
