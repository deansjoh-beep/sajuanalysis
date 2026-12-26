/**
 * 리포트 PDF 그림 표지 — 일주별 그림 한 장을 A4 첫 쪽에 깔고 제목·일주·낙관을 얹는다.
 *
 * 다이어리 표지와 같은 그림·같은 자리(888×1260 캔버스)를 A4 폭에 맞춰 쓴다.
 * 그림은 공개 저장소에 두지 않는다: 사이트는 `GET /api/code/cover`(비공개 저장소)에서, 밤 배치는 노트북 파일에서 받는다.
 * 그림이 없으면 buildReportPdfHtml 이 예전처럼 글자 표지로 시작한다.
 */

export interface ReportCoverArt {
  /** 그림·낙관 주소 — data: 또는 file: */
  image: string;
  seal: string;
  /** 그해의 사자성어 — 연간 상품에만 싣는다 */
  idiom?: { text: string; ko: string; mean: string } | null;
}

/** 지금 가진 그림의 해 */
export const COVER_ART_YEAR = 2027;

/** 그림 표지를 붙이는 상품. year 가 있으면 연도·사자성어를 함께 싣는다(그림의 해와 같아야 한다). */
export const REPORT_COVERS: Record<string, { title: string; year?: number }> = {
  premium: { title: '인생가이드북' },
  yearly2027: { title: '신년운세', year: 2027 },
  jobCareer: { title: '직업·재물운' },
  loveMarriage: { title: '연애·결혼운' },
  compat: { title: '궁합' },
};

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const yearHanja = (y: number) => '甲乙丙丁戊己庚辛壬癸'[(y - 4) % 10] + '子丑寅卯辰巳午未申酉戌亥'[(y - 4) % 12];

/** 캔버스 px → A4 폭 기준 mm */
const mm = (px: number): string => `${Math.round((px * 210 / 888) * 1000) / 1000}mm`;

export function reportCoverPage(product: string, productLabel: string, ilju: string, art: ReportCoverArt): string {
  const spec = REPORT_COVERS[product];
  const year = spec.year ? `<div class="rc-year">${spec.year}</div><div class="rc-gz">${yearHanja(spec.year)}年</div>` : '';
  return `<div class="rc">
<img class="rc-bg" src="${esc(art.image)}" alt="">
<div class="rc-title">${esc(spec.title)}</div>
<div class="rc-side">${year}<div class="rc-ilju">${esc(ilju)}</div></div>
<img class="rc-seal" src="${esc(art.seal)}" alt="">
${spec.year && art.idiom ? `<div class="rc-idiom">${esc(art.idiom.text)}</div>` : ''}
<div class="rc-label">${esc(productLabel)}</div>
</div>`;
}

/** 다음 쪽(명식 쪽)에 싣는 글귀 풀이 */
export function reportIdiomNote(product: string, art: ReportCoverArt): string {
  if (!REPORT_COVERS[product]?.year || !art.idiom) return '';
  const { text, ko, mean } = art.idiom;
  return `<p class="idiom-note">표지 글귀 &nbsp;<strong>${esc(text)}</strong> &nbsp;${esc(ko)} · ${esc(mean)}</p>`;
}

export const REPORT_COVER_CSS = `
  @page rc { size: A4 portrait; margin: 0; }
  body { margin: 0; }
  .rc { page: rc; position: relative; width: 210mm; height: 296.8mm; overflow: hidden; page-break-after: always; color: #2B2D2E; line-height: 1.2; }
  .rc > * { position: absolute; }
  .rc-bg { left: 0; top: 0; width: 210mm; height: ${mm(1260)}; }
  .rc-title, .rc-gz, .rc-ilju { writing-mode: vertical-rl; white-space: nowrap; }
  .rc-title { left: ${mm(86)}; top: ${mm(76)}; font-size: ${mm(54)}; line-height: ${mm(74)}; letter-spacing: ${mm(4)}; }
  .rc-side { left: ${mm(172)}; top: ${mm(84)}; width: ${mm(56)}; display: flex; flex-direction: column; align-items: center; }
  .rc-year { font-size: ${mm(23)}; line-height: ${mm(28)}; }
  .rc-gz { font-size: ${mm(25)}; height: ${mm(75)}; margin: ${mm(6)} 0 ${mm(32)}; }
  .rc-ilju { font-size: ${mm(28)}; letter-spacing: ${mm(2)}; }
  .rc-seal { left: ${mm(89)}; top: ${mm(460)}; width: ${mm(67)}; height: ${mm(67)}; }
  .rc-idiom, .rc-label { left: 0; width: 210mm; text-align: center; white-space: nowrap; }
  .rc-idiom { top: ${mm(1118)}; font-size: ${mm(42)}; line-height: ${mm(56)}; letter-spacing: ${mm(18)}; text-indent: ${mm(18)}; }
  .rc-label { top: ${mm(1194)}; font-size: ${mm(18)}; line-height: ${mm(24)}; letter-spacing: ${mm(2)}; color: #4A4842; }
  .idiom-note { font-size: 10.5pt; color: #3a3f4d; margin: -28px 0 36px; }
`;
