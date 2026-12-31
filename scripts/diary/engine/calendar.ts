/**
 * 운세 캘린더(CAL) — A4 가로 정확히 14쪽 (HANDOFF_PHASE2 9절, annual-saju-calendar 스킬 render.py 이식).
 *   1쪽 한 해 운세 총정리 · 2쪽 월별 운세 요약 12카드 · 3~14쪽 월별 일진 달력.
 *
 * 다이어리와 같은 계산(planDiary 의 profile·날짜 등급)과 같은 작가 글(DiaryContent)을 쓴다 —
 * 같은 사람이 두 상품을 받아도 좋은 날·조심할 날이 어긋나지 않는다. 스킬 content.json 칸은 아래처럼 옮긴다.
 *   page1.a1/a2 ← story.who/year · oneliner·boost ← year_summary · good/bad/timeline ← annual.good/bad/periods
 *   best/worst ← annual.best/worst · months.label ← months[].kw · foot ← theme·info·좋은 날·조심할 날·adv 로 조립
 *   howto_tip ← annual.animal_days · notes ← notes(같은 MM/DD 키)
 * 디자인(CSS)은 스킬 원본 그대로 — 쪽 상자만 <section class="page"> 로 바꿔 pdf.ts 넘침 검사가 쪽을 찾게 했다.
 */
import { SajuYear, sipsin, type DayResult } from '../../../src/lib/diary/sajucal.ts';
import { daysInMonth, dayOf, hg, isoOf, weekday, WD, ymd, type DayMap } from './common.ts';
import { md } from './content.ts';
import type { DiaryContent } from './content.ts';
import type { DiaryInput } from './input.ts';

export interface CalendarInput extends Omit<DiaryInput, 'daeunChange' | 'daeun'> {
  /** profile.daeun — [[시작일, 간지], ...] (월 중 대운 교체 표기) */
  daeunList: Array<[string, string]>;
  /** profile.jeol_override */
  jeolOverride?: Record<string, string>;
}

const CSS = `
@page { size: A4 landscape; margin: 11mm 12mm 9mm 12mm; }
* { box-sizing: border-box; }
body { font-family: 'Noto Sans CJK KR', sans-serif; color:#2b2b2b; margin:0; font-size:8.6pt; }
.page { page-break-after: always; height: 190mm; position: relative; display:block; }
.page:last-child { page-break-after: auto; }
.red { color:#8b1e22; }
.hdr { display:flex; justify-content:space-between; align-items:flex-end; border-bottom:2.2pt solid #8b1e22; padding-bottom:3mm; }
.kicker { font-size:9pt; font-weight:700; letter-spacing:2pt; color:#8b1e22; }
.h1 { font-size:21pt; font-weight:900; color:#8b1e22; letter-spacing:1pt; margin-top:1mm; }
.who { text-align:right; } .who b { font-size:12pt; } .who div { font-size:7.4pt; color:#666; margin-top:1.5mm; }
.banner { background:#8b1e22; color:#fff; text-align:center; font-weight:700; font-size:11pt; padding:2.4mm; border-radius:1mm; margin:3.5mm 0 3mm; }
.cols { display:flex; gap:5mm; } .c1{width:31%;} .c2{width:34%;} .c3{width:35%;}
h3 { color:#8b1e22; font-size:9.6pt; margin:2.2mm 0 1.3mm; border-bottom:0.6pt solid #ddd; padding-bottom:1mm; }
p { margin:0; line-height:1.62; font-size:8.1pt; }
.pillars { display:flex; gap:2mm; }
.pl { flex:1; border:0.7pt solid #d8cfc6; background:#faf7f2; text-align:center; padding:1.5mm 0 1mm; }
.pl .t { font-size:6.6pt; color:#8b1e22; font-weight:700; } .pl .g { font-size:15pt; font-weight:900; line-height:1.15; }
.pl .s { font-size:5.8pt; color:#888; height:2.5mm; } .pl.me { border-color:#8b1e22; }
.boost { background:#f6f1e4; border-left:2.4pt solid #c8a24a; padding:2mm 3mm; margin-top:3mm; }
.boost .bt { color:#8b6b1e; font-weight:700; font-size:9pt; margin-bottom:1mm; }
.boost table td { font-size:7.6pt; padding:0.4mm 0; vertical-align:top; } .boost td:first-child{ font-weight:700; width:11mm; }
ul { margin:0; padding-left:3.5mm; } li { font-size:7.7pt; line-height:1.5; margin-bottom:0.3mm; color:#333; }
li::marker { color:#8b1e22; }
.tl td { font-size:7.7pt; padding:0.8mm 0; border-bottom:0.5pt dotted #ccc; } .tl td:first-child{ color:#8b1e22; font-weight:700; width:15mm; }
.bars { display:flex; gap:1.4mm; height:27mm; align-items:flex-end; }
.bar { flex:1; text-align:center; } .bar .bg { background:#f0ece9; height:21mm; position:relative; }
.bar .fg { position:absolute; bottom:0; left:0; right:0; }
.bar .m { font-size:6.8pt; font-weight:700; margin-top:0.8mm; } .bar .l { font-size:5.6pt; color:#888; }
.days td { font-size:7.7pt; padding:0.9mm 0; } .days td:first-child { font-weight:700; width:17mm; }
.good td:first-child { color:#2e7d32; } .bad td:first-child { color:#b0282d; }
.howto { position:absolute; bottom:6mm; left:0; right:0; background:#f3efe6; display:flex; padding:2.5mm 3mm; }
.howto .ttl { width:24mm; color:#8b1e22; font-weight:700; font-size:9pt; align-self:center; }
.howto .it { flex:1; border-left:0.5pt solid #d6cfc0; padding:0 3mm; }
.howto .it b { font-size:7.4pt; display:block; } .howto .it span { font-size:6.9pt; color:#555; line-height:1.5; }
.disc { position:absolute; bottom:0; font-size:6.4pt; color:#999; }
/* page 2 */
.grid12 { display:grid; grid-template-columns: repeat(4, 1fr); gap:2mm; margin-top:3mm; }
.card { border:0.6pt solid #ddd; border-top:2pt solid #8b1e22; background:#fdfbf8; padding:2.2mm 3mm; height:52mm; position:relative; }
.card .mo { font-size:14pt; font-weight:900; color:#8b1e22; } .card .mp { font-size:7pt; color:#777; margin-left:1mm; }
.card .st { position:absolute; right:3mm; top:3.2mm; color:#c39a35; font-size:8.5pt; letter-spacing:-0.5pt; } .card .st i { color:#d5d5d5; font-style:normal; }
.card .th { font-weight:700; font-size:9pt; margin:1mm 0 1mm; } .card p { font-size:7.3pt; line-height:1.55; }
.card .dd { position:absolute; bottom:2mm; left:3mm; right:3mm; border-top:0.5pt dashed #ddd; padding-top:1mm; font-size:7pt; }
.g { color:#2e7d32; } .b { color:#b0282d; }
/* calendar */
.ch { display:flex; justify-content:space-between; align-items:flex-end; border-bottom:2pt solid #8b1e22; padding-bottom:1.5mm; }
.ch .t1 { font-size:15pt; font-weight:900; color:#8b1e22; line-height:1.25; }
.ch .sub { font-size:6.6pt; color:#555; text-align:right; max-width:60%; }
table.cal { width:100%; border-collapse:collapse; table-layout:fixed; margin-top:2mm; }
table.cal th { background:#8b1e22; color:#fff; font-size:8pt; padding:1.3mm; border:0.5pt solid #fff; }
table.cal th.sun { background:#7a1a1d; }
table.cal td { border:0.6pt solid #ddd; vertical-align:top; padding:1mm 1.4mm; position:relative; }
.dn { font-size:8.5pt; font-weight:700; } .wd { font-size:5.6pt; color:#888; }
.sun .dn { color:#c0282d; } .sat .dn { color:#2a55a5; }
.rt { position:absolute; right:1.5mm; top:0.8mm; font-size:7.5pt; }
.gz { font-size:11pt; font-weight:900; margin-top:0.3mm; } .ss { font-size:6.1pt; color:#555; font-weight:400; margin-left:1mm; }
.tg { font-size:5.7pt; color:#888; text-align:center; margin-top:2.3mm; }
.nt { font-size:5.7pt; line-height:1.38; background:rgba(255,255,255,0.55); padding:0.8mm 1mm; margin-top:0.8mm; color:#333; }
.legend { font-size:6.8pt; margin-top:1.6mm; } .legend span { margin-right:4mm; }
.foot { font-size:6.6pt; color:#444; margin-top:1mm; line-height:1.5; }
/* 크롬 보정 — 월 카드 글이 아래 날짜 줄과 겹치면 넘침 검사(pdf.ts)가 잡도록 높이를 묶는다 */
.card p { max-height: 27.5mm; overflow: hidden; }
`;

/** 넘친 달력 쪽에만 덧붙이는 촘촘한 배치 — 간지를 날짜 줄로 올리고 해설 줄 간격만 좁힌다(글자 크기는 그대로). */
const TIGHT_CSS = `
.tight .gz { display:inline; font-size:9.5pt; margin:0 0 0 0.6mm; line-height:1; }
.tight .nt { line-height:1.26; padding:0.4mm 0.8mm; margin-top:0.5mm; }
.tight table.cal td { padding:0.7mm 1.1mm; }
`;

const BG: Record<string, string> = { '◎◎': '#c9e4c1', '◎': '#e1efda', '○': '#f4f0e2', '△': '#f0f0f0', '▲': '#f9e3e3', '▲▲': '#f3bcbc' };
const RC: Record<string, string> = { '◎◎': '#2e7d32', '◎': '#2e7d32', '○': '#7a7a7a', '△': '#999', '▲': '#b0282d', '▲▲': '#b0282d' };
const BAR_COLORS: Record<number, string> = { 5: '#2e7d32', 4: '#8fc48a', 3: '#dcc79a', 2: '#dc8b8b', 1: '#dc8b8b' };
const DEFAULT_DISCLAIMER = '본 자료는 명리학(사주)에 바탕한 참고 자료입니다. 실제 결정은 본인의 상황과 전문가 조언을 함께 고려하시기 바랍니다.';
const DEFAULT_HOWTO_GOOD = '중요한 약속·제출·만남을 이 날로 잡으세요.';

const calStars = (n: number) => `${'★'.repeat(n)}<i>${'★'.repeat(5 - n)}</i>`;
const isRated = (r: DayResult, ...rt: string[]) => rt.includes(r.rating);

/** "YYYY-MM-DD" 또는 "MM/DD" → "8/17 (화)" */
function dstr(year: number, key: string): string {
  const iso = /^\d{4}-/.test(key) ? key : isoOf(year, Number(key.slice(0, 2)), Number(key.slice(3, 5)));
  const { m, d } = ymd(iso);
  return `${m}/${d} (${WD[weekday(iso)]})`;
}

function monthDays(year: number, D: DayMap, m: number): DayResult[] {
  return Array.from({ length: daysInMonth(year, m) }, (_, i) => dayOf(D, isoOf(year, m, i + 1)));
}

/** 월 카드·달력 아래 줄에 쓰는 좋은 날(◎◎·◎)·조심할 날(▲▲) 날짜 */
function keyDays(year: number, D: DayMap, m: number) {
  const rs = monthDays(year, D, m);
  return {
    good: rs.filter((r) => isRated(r, '◎◎', '◎')).map((r) => ymd(r.date).d),
    best: rs.filter((r) => isRated(r, '◎◎')).map((r) => ymd(r.date).d),
    bad: rs.filter((r) => isRated(r, '▲▲')).map((r) => ymd(r.date).d),
  };
}

/** 스킬 foot 형식 "테마 — 구조 설명 | 최길일·보조 길일 | 주의일 | 한 줄 조언" 을 작가 글로 조립 */
export function monthFoot(C: DiaryContent, year: number, D: DayMap, m: number): string {
  const M = C.months[m];
  const k = keyDays(year, D, m);
  const others = k.good.filter((d) => !k.best.includes(d));
  const goodPart = [k.best.length ? `최고의 날 ${k.best.map((d) => `${m}/${d}`).join('·')}` : '', others.length ? `좋은 날 ${others.map((d) => `${m}/${d}`).join('·')}` : '']
    .filter(Boolean).join(' · ');
  const parts = [`${md(M.theme)} — ${md(M.info)}`, goodPart, k.bad.length ? `조심할 날 ${k.bad.map((d) => `${m}/${d}`).join('·')}` : '', md(M.adv)];
  return parts.filter(Boolean).join(' | ');
}

function birthLine(input: CalendarInput): string {
  const b = ymd(input.birth.date);
  const hour = input.birth.hourBranch ? ` ${hg(input.birth.hourBranch)}시생` : ' 태어난 시각 모름';
  const day = input.natal.day;
  return `${b.y}년 ${b.m}월 ${b.d}일(${input.birth.calendar})${hour} · ${hg(day)}일주(${day}日柱)`;
}

function page1(input: CalendarInput, Y: SajuYear): string {
  const { year, content: C, natal } = input;
  const name = md(C.person.name);
  const pillars: Array<[string, string | null | undefined, string]> = [
    ['태어난 시', natal.hour, ''], ['태어난 날', natal.day, '나 자신'], ['태어난 달', natal.month, ''], ['태어난 해', natal.year, ''],
  ];
  const pil = pillars.map(([t, g, s]) => {
    const gz = g ? `${g[0]}<br>${g[1]}` : '?<br>?';
    return `<div class="pl ${s ? 'me' : ''}"><div class="t">${t}</div><div class="g">${gz}</div><div class="s">${s}</div></div>`;
  }).join('');
  const bars = Array.from({ length: 12 }, (_, i) => {
    const M = C.months[i + 1];
    return `<div class="bar"><div class="bg"><div class="fg" style="height:${M.stars * 20}%;background:${BAR_COLORS[M.stars]}"></div></div><div class="m">${i + 1}월</div><div class="l">${md(M.kw)}</div></div>`;
  }).join('');
  const rows = (xs: Array<[string, string]>, date = false) =>
    xs.map(([a, b]) => `<tr><td>${date ? dstr(year, a) : md(a)}</td><td>${md(b)}</td></tr>`).join('');
  const li = (xs: string[]) => xs.map((x) => `<li>${md(x)}</li>`).join('');
  const yp = Y.yearPillar(`${year}-06-01`);
  return `
<section class="page">
 <div class="hdr"><div><div class="kicker">${year} ${yp}年 · ${hg(yp)}년</div><div class="h1">한 해 운세 총정리</div></div>
  <div class="who"><b>${name} 님</b><div>${birthLine(input)}</div></div></div>
 <div class="banner">${md(C.year_summary.oneliner)}</div>
 <div class="cols">
  <div class="c1">
   <div class="pillars">${pil}</div>
   <h3>${name} 님은 어떤 사주인가요?</h3><p>${md(C.story.who)}</p>
   <h3>${year}년은 어떤 해인가요?</h3><p>${md(C.story.year)}</p>
   <div class="boost"><div class="bt">올해 기운을 북돋우는 것 (참고)</div><table>${rows(C.year_summary.boost)}</table></div>
  </div>
  <div class="c2">
   <h3>이런 점이 좋아요</h3><ul>${li(C.annual.good)}</ul>
   <h3>이런 점은 조심하세요</h3><ul>${li(C.annual.bad)}</ul>
   <h3>시기별 흐름 한눈에</h3><table class="tl">${rows(C.annual.periods)}</table>
  </div>
  <div class="c3">
   <h3>달마다 운의 세기</h3><div class="bars">${bars}</div>
   <h3>올해 최고의 날</h3><table class="days good">${rows(C.annual.best, true)}</table>
   <h3>꼭 조심할 날</h3><table class="days bad">${rows(C.annual.worst, true)}</table>
  </div>
 </div>
 <div class="howto"><div class="ttl">달력 보는 법</div>
  <div class="it"><b>초록 테두리 ◎ 날</b><span>${DEFAULT_HOWTO_GOOD}</span></div>
  <div class="it"><b>빨간 테두리 ▲▲ 날</b><span>큰 결정·제출·다툼은 피하고 조용히 보내세요.</span></div>
  <div class="it"><b>칸 안의 박스 글씨</b><span>그날 꼭 기억할 핵심 조언입니다.</span></div>
  <div class="it"><b>띠로 보는 날의 성격</b><span>${md(C.annual.animal_days)}</span></div></div>
 <div class="disc">${DEFAULT_DISCLAIMER}</div>
</section>`;
}

function newMonthPillar(Y: SajuYear, m: number): { start: string; mp: string } {
  const start = Y.jeol[m - 1].start;
  return { start, mp: Y.monthPillar(start) };
}

function page2(input: CalendarInput, Y: SajuYear): string {
  const { year, content: C, days: D } = input;
  const cards = Array.from({ length: 12 }, (_, i) => {
    const m = i + 1;
    const M = C.months[m];
    const { mp } = newMonthPillar(Y, m);
    const k = keyDays(year, D, m);
    const text = C.annual.month_text?.[String(m)] ?? M.text;
    return `<div class="card"><span class="mo">${m}월</span><span class="mp">${hg(mp)}월(${mp}月)</span><span class="st">${calStars(M.stars)}</span>
 <div class="th">${md(M.theme)}</div><p>${md(text)}</p>
 <div class="dd"><span class="g">좋은 날 <b>${m}/${k.good.join(' · ')}</b></span><br><span class="b">조심할 날 <b>${m}/${k.bad.join(' · ')}</b></span></div></div>`;
  }).join('');
  return `<section class="page"><div class="hdr" style="border-bottom-width:1.6pt;padding-bottom:1.5mm"><div class="h1" style="font-size:16pt">${year}년 월별 운세 요약</div>
 <div class="who"><div style="margin:0">열두 달을 한눈에 — 별이 많을수록 운이 좋은 달입니다 · 날짜는 그 달의 대길일(좋은 날)과 최대주의일(조심할 날)</div></div></div>
 <div class="grid12">${cards}</div>
 <div style="font-size:6.6pt;color:#888;margin-top:1.5mm">◎ 좋은 날에는 중요한 약속을, ▲▲ 조심할 날에는 큰 결정을 피하세요. 날짜별 자세한 조언은 다음 장부터 이어지는 월별 달력에 있습니다.</div></section>`;
}

/** 일요일 시작 주들 — 그달 밖은 0 (파이썬 calendar.Calendar(6).monthdayscalendar) */
function sundayWeeks(year: number, m: number): number[][] {
  const lead = (weekday(isoOf(year, m, 1)) + 1) % 7;
  const cells = [...Array(lead).fill(0), ...Array.from({ length: daysInMonth(year, m) }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(0);
  return Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
}

function calPage(input: CalendarInput, Y: SajuYear, m: number, tight = false): string {
  const { year, content: C, days: D, natal } = input;
  const j = Y.jeol[m - 1];
  const { start, mp } = newMonthPillar(Y, m);
  const prev = Y.monthPillar(isoOf(year, m, 1));
  const weeks = sundayWeeks(year, m);
  const rowh = ({ 4: 35, 5: 28.5, 6: 23.8 } as Record<number, number>)[weeks.length];
  const heads = [...'일월화수목금토'].map((w, i) => `<th class="${i === 0 ? 'sun' : ''}">${w}</th>`).join('');
  let body = '';
  for (const wk of weeks) {
    body += `<tr style="height:${rowh}mm">`;
    wk.forEach((d, i) => {
      if (d === 0) { body += '<td style="background:#fff"></td>'; return; }
      const iso = isoOf(year, m, d);
      const r = dayOf(D, iso);
      const rt = r.rating;
      let border = '';
      if (rt === '◎◎' || rt === '◎') border = 'outline:1.4pt solid #2e7d32; outline-offset:-1.4pt;';
      if (rt === '▲▲') border = 'outline:1.4pt solid #b0282d; outline-offset:-1.4pt;';
      const cls = i === 0 ? 'sun' : i === 6 ? 'sat' : '';
      const key = `${String(m).padStart(2, '0')}/${String(d).padStart(2, '0')}`;
      let inner: string;
      if (C.notes[key]) inner = `<div class="nt">${md(C.notes[key])}</div>`;
      else {
        const [a, b2] = r.sipsin.split('/');
        const tags = r.tags.length ? r.tags.slice(0, 2) : a === b2 ? [`${a} 천지동`] : ['충·합 없는 무난한 날'];
        inner = `<div class="tg">${tags.join('·')}</div>`;
      }
      body += `<td class="${cls}" style="background:${BG[rt]};${border}"><span class="dn">${d}</span> `
        + `<span class="wd">${WD[weekday(iso)]}</span><span class="rt" style="color:${RC[rt]}">${rt}</span>`
        + `<div class="gz">${r.ganji}<span class="ss">${r.sipsin}</span></div>${inner}</td>`;
    });
    body += '</tr>';
  }
  // 대운 표기 (월 중 교체 반영)
  const first = isoOf(year, m, 1);
  const last = isoOf(year, m, daysInMonth(year, m));
  const d1 = dayOf(D, first).daeun;
  const d2 = dayOf(D, last).daeun;
  let daeun: string;
  if (d1 === d2) daeun = `${hg(d1)}대운(${d1}大運)`;
  else {
    const sw = input.daeunList.find(([s]) => first < s && s <= last);
    const swd = sw ? ymd(sw[0]) : null;
    daeun = `${hg(d1)}→${hg(d2)}대운(${swd ? `${swd.m}/${swd.d} ` : ''}${d2} 진입)`;
  }
  const y1 = dayOf(D, first).year_p;
  const y2 = dayOf(D, last).year_p;
  const ip = ymd(Y.ipchun);
  const seun = y1 === y2 ? `${hg(y2)}세운(${y2}歲運)` : `${hg(y1)}세운(${y1}歲運) · ${hg(y2)}년은 입춘 ${ip.m}/${ip.d}부터`;
  const st = ymd(start);
  const res = st.d > 1 && st.m === m ? ` (${m}/1~${st.d - 1} ${hg(prev)}월 잔여)` : '';
  const t = ymd(j.time.date);
  const ilju = `${hg(natal.day)}일주(${natal.day}日柱)`;
  const sub = `${ilju} · ${daeun} · ${seun} · ${j.name}(${j.hanja}) ${t.m}/${t.d} ${j.time.iso.slice(11, 16)} 절입${res} · ${sipsin(natal.day[0], mp)}`;
  return `<section class="page${tight ? ' tight' : ''}"><div class="ch"><div class="t1">${md(C.person.name)} ${year}년 ${m}월 ${hg(mp)}월(${mp}月)<br>일진 캘린더</div><div class="sub">${sub}</div></div>
 <table class="cal"><tr>${heads}</tr>${body}</table>
 <div class="legend"><span class="g">◎ 대길일</span><span style="color:#777">○ 길일</span><span style="color:#999">△ 평</span><span class="b">▲ 주의</span><span class="b">▲▲ 최대주의</span></div>
 <div class="foot">${monthFoot(C, year, D, m)}</div></section>`;
}

/** 스킬 render --check 와 같은 검사 — 비어 있어야 통과 */
export function calendarIssues(input: CalendarInput): string[] {
  const { year, content: C, days: D } = input;
  const out: string[] = [];
  for (let m = 1; m <= 12; m++) {
    if (!C.months[m]) { out.push(`월 카드 누락: ${m}월`); continue; }
    for (const r of monthDays(year, D, m)) {
      const k = `${String(m).padStart(2, '0')}/${r.date.slice(8, 10)}`;
      if (isRated(r, '◎◎', '◎', '▲▲') && !C.notes[k]) out.push(`해설 누락: ${k} ${r.rating} ${r.ganji}`);
    }
  }
  if (C.annual.best.length !== 5 || C.annual.worst.length !== 5) out.push('최고의 날·조심할 날은 5개씩이어야 함');
  return out;
}

/** tightPages: 촘촘하게 다시 그릴 쪽 번호(3~14 = 1~12월) — renderCalendar 가 넘친 쪽만 넘긴다 */
export function renderCalendarHtml(input: CalendarInput, tightPages: ReadonlySet<number> = new Set()): string {
  const Y = new SajuYear(input.year, input.jeolOverride);
  const pages = [page1(input, Y), page2(input, Y), ...Array.from({ length: 12 }, (_, i) => calPage(input, Y, i + 1, tightPages.has(i + 3)))];
  return `<html><head><meta charset="utf-8"><style>${CSS}${tightPages.size ? TIGHT_CSS : ''}</style></head><body>${pages.join('')}</body></html>`;
}
