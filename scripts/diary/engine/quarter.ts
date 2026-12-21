/** 분기판 (A5, 56쪽 안팎·4의 배수) — 원본 reference/engine/quarter.py 이식, 1인용 하드코딩을 입력으로 바꿈. */
import type { DayResult } from '../../../src/lib/diary/sajucal.ts';
import { KW_DESC, md } from './content.ts';
import {
  LEGEND, WD, addDays, coverName, daysInMonth, dayOf, hg, holidaysWithNextNewYear, isoOf, lunarLabel, monthRows,
  natalLine, rcls, stars, termMap, weekday, yearHanja, ymd,
} from './common.ts';
import type { DiaryInput } from './input.ts';

const LN5 = '<div class="ll"></div>'.repeat(5);
const LN26 = '<div class="ll"></div>'.repeat(26);

export function renderQuarterPages(input: DiaryInput, Q: 1 | 2 | 3 | 4): string[] {
  const { year: Y, content: C, days: D, natal, daeunChange } = input;
  const QM = [3 * Q - 2, 3 * Q - 1, 3 * Q];
  const HOL = holidaysWithNextNewYear(Y);
  const TERMS = termMap(Y - 1, 12, Y + 1, 2);
  const KW = C.tip_rules.KW;
  const pages: string[] = [];
  const page = (html: string, cls: string) => pages.push(`<section class="page ${cls}">${html}</section>`);
  const day = (iso: string): DayResult => dayOf(D, iso);
  const M = (m: number) => C.months[String(m)];
  const noteIso = (k: string) => isoOf(Y, Number(k.slice(0, 2)), Number(k.slice(3)));
  const noteKeys = Object.keys(C.notes);
  const yh = yearHanja(Y);

  const tip = (r: DayResult): [string, boolean] => {
    const k = r.date.slice(5).replace('-', '/');
    if ((r.rating === '◎◎' || r.rating === '◎' || r.rating === '▲▲') && k in C.notes && r.date.startsWith(String(Y))) {
      return [md(C.notes[k]), true];
    }
    const g = r.sipsin.split('/')[0];
    const tags = r.tags.map((t) => t.replace(' 이중', ''));
    const R = C.tip_rules;
    if (r.rating === '○' || r.rating === '◎' || r.rating === '◎◎' || (r.rating === '△' && r.score >= 0)) {
      const extra = tags.find((t) => t in R.TAGP);
      return [md(R.POS[g] + (extra ? ` · ${R.TAGP[extra]}` : '')), false];
    }
    const extra = tags.find((t) => t in R.TAGN);
    return [md(R.NEG[g] + (extra ? ` · ${R.TAGN[extra]}` : '')), false];
  };

  // 이달의 좋은 날·조심할 날 (원본 gb)
  const gb = (m: number): [string, string] => {
    const rs: DayResult[] = [];
    for (let d = 1; d <= 31; d++) { const iso = isoOf(Y, m, d); if (D[iso] && ymd(iso).m === m) rs.push(D[iso]); }
    const n = (r: DayResult) => Number(r.date.slice(8));
    const b = rs.filter((r) => r.rating === '◎◎').map(n);
    const g = rs.filter((r) => r.rating === '◎').map(n);
    const w = rs.filter((r) => r.rating === '▲▲').map(n);
    return [[...b.map((x) => `${x}일(최고)`), ...g.map((x) => `${x}일`)].join(', '), w.map((x) => `${x}일`).join(', ')];
  };

  const miniCal = (m: number) => {
    let h = `<div class="mini"><div class="mini-t">${m}월 <span>${M(m).gz.slice(0, 2)}월</span></div><table><tr>${[...WD].map((w) => `<th>${w}</th>`).join('')}</tr>`;
    for (const row of monthRows(Y, m)) {
      h += '<tr>';
      for (const iso of row) {
        if (ymd(iso).m === m) {
          const r = day(iso);
          h += `<td class="${rcls(r.rating)}${iso in HOL ? ' hol' : ''}"><b>${ymd(iso).d}</b><i>${r.rating}</i></td>`;
        } else h += '<td></td>';
      }
      h += '</tr>';
    }
    return `${h}</table></div>`;
  };

  const mcard = (m: number) => `<div class="mcard"><div class="mc-h"><b>${m}월</b> ${md(M(m).gz)} ${stars(M(m).stars)}</div>
<div class="mc-t">${md(M(m).theme)}</div><p>${md(M(m).text)}</p></div>`;
  const md2 = (iso: string) => `${ymd(iso).m}/${ymd(iso).d} (${WD[weekday(iso)]})`;

  // 1. 앞표지
  page(`<div class="cover"><div class="cv-top">${Y} · ${yh}年</div>
<div class="cv-main"><div class="cv-han">${yh}</div><div class="cv-sub">운세 다이어리</div></div>
<div class="cv-q">${Q}분기 <span>${QM[0]}월 — ${QM[2]}월</span></div>
<div class="cv-name">${md(coverName(C.person))}</div></div>`, 'right');

  // 2. 표지 안쪽
  const best: string[] = [];
  for (const m of QM) for (const k of noteKeys) {
    if (Number(k.slice(0, 2)) === m && ['◎◎', '◎'].includes(day(noteIso(k)).rating)) best.push(k);
  }
  const worst = noteKeys.filter((k) => QM.includes(Number(k.slice(0, 2))) && day(noteIso(k)).rating === '▲▲');
  page(`<h2 class="ph">${Q}분기 한눈에</h2>
<div class="minis">${QM.map(miniCal).join('')}</div>
${LEGEND}
<div class="box"><div class="box-t">이 분기의 좋은 날</div><div class="chips">${best.map((k) => `<span class="chip ${rcls(day(noteIso(k)).rating)}">${md2(noteIso(k))}</span>`).join('')}</div>
<div class="box-t" style="margin-top:3mm">크게 조심할 날</div><div class="chips">${worst.map((k) => `<span class="chip r-worst">${md2(noteIso(k))}</span>`).join('')}</div></div>
`, 'left');

  // 3. 분기 운세 요약
  const QT = C.quarters[String(Q)];
  page(`<h2 class="ph">${Q}분기 운세 요약</h2>
<div class="lead">${md(QT.oneliner)}</div>
<p class="body">${md(QT.body)}</p>
${QM.map(mcard).join('')}`, 'right');

  page(`<h2 class="ph">이 다이어리 보는 법</h2>
<div class="lbl">날마다 붙는 기호</div>
<table class="kv sym"><tr><th class="r-best">◎◎</th><td>이달 최고의 날이에요. 가장 중요한 약속을 잡아 보세요.</td></tr>
<tr><th class="r-good">◎</th><td>아주 좋은 날이에요. 계약, 발표, 중요한 만남에 좋아요.</td></tr>
<tr><th class="r-ok">○</th><td>좋은 날이에요. 하던 일을 밀고 나가세요.</td></tr>
<tr><th class="r-mid">△</th><td>보통인 날이에요. 평소대로 지내면 돼요.</td></tr>
<tr><th class="r-bad">▲</th><td>조심할 날이에요. 큰 결정은 한 번 더 생각하세요.</td></tr>
<tr><th class="r-worst">▲▲</th><td>크게 조심할 날이에요. 중요한 결정은 미뤄 두세요.</td></tr></table>
<div class="lbl">날짜 옆의 한 단어</div>
<p class="body" style="margin-bottom:1.5mm">그날 들어오는 기운을 한 단어로 줄였어요. 같은 ◎라도 '명예'의 날은 공식적인 일에, '도움'의 날은 서류와 후원에 잘 어울려요.</p>
<table class="kv kw">${KW_DESC.map(([a, b]) => `<tr><th>${a}</th><td>${b}</td></tr>`).join('')}</table>
<p class="fine">기호는 달마다 비교해서 매겼어요. 사주의 달은 1일이 아니라 절기(소한·입춘·경칩 등)에 바뀌어요.</p>`, 'left');

  const dc = daeunChange ? ymd(daeunChange.date) : null;
  const yearStory = md(C.story.year) + (dc
    ? ` 그리고 <b>${dc.m}월 ${dc.d}일</b>부터는 10년마다 바뀌는 큰 운(대운)이 ${md(C.daeun.next_short)}의 10년으로 넘어가요.`
    : '');
  page(`<h2 class="ph">나의 사주 이야기</h2>
<div class="lbl">나는 어떤 사람일까요?</div>
<p class="body">${md(C.story.who)}</p>
<div class="lbl">${Y}년은 어떤 해일까요?</div>
<p class="body">${yearStory}</p>
<div class="box"><div class="box-t">기운을 북돋우는 법</div><table class="kv">${C.year_summary.boost.map(([a, b]) => `<tr><th>${md(a)}</th><td>${md(b)}</td></tr>`).join('')}</table></div>`, 'right');

  // ---------- 월 블록 ----------
  const weeks: Record<number, string[]> = {};
  for (const m of QM) {
    weeks[m] = [];
    for (let k = 1; k <= daysInMonth(Y, m); k++) { const iso = isoOf(Y, m, k); if (weekday(iso) === 0) weeks[m].push(iso); }
  }
  // 1월 1일이 월요일이 아니면 그 주(전년 12월 마지막 주)도 1분기판에 넣는다
  const jan1 = isoOf(Y, 1, 1);
  if (Q === 1 && weekday(jan1) !== 0) weeks[1].unshift(addDays(jan1, -weekday(jan1)));

  const monthFortune = (m: number) => {
    const mc = M(m);
    const [good, bad] = gb(m);
    const goods: string[] = []; const bads: string[] = [];
    for (const k of noteKeys) {
      if (Number(k.slice(0, 2)) !== m) continue;
      const iso = noteIso(k); const r = day(iso);
      const item = `<div class="nd ${rcls(r.rating)}"><div class="nd-h"><b>${m}/${ymd(iso).d} (${WD[weekday(iso)]})</b> ${hg(r.ganji)}일 <i>${r.rating}</i></div><p>${md(C.notes[k])}</p></div>`;
      (r.rating === '◎◎' || r.rating === '◎' ? goods : bads).push(item);
    }
    page(`<div class="mh"><div class="mh-m">${m}<small>월</small></div><div><div class="mh-gz">${md(mc.gz)} ${stars(mc.stars)}</div><div class="mh-i">${md(mc.info)}</div></div></div>
<div class="lead">${md(mc.theme)}</div><p class="body">${md(mc.text)}</p>
<p class="struct">${md(mc.flow)}</p>
<div class="lbl">이달의 핵심 날짜</div><div class="keyd"><div class="r-good"><span>좋은 날</span>${good}</div><div class="r-worst"><span>조심할 날</span>${bad}</div></div>
<div class="lbl">이달의 목표</div><div class="goal">${[1, 2, 3].map((i) => `<div class="gl"><span>${i}</span></div>`).join('')}</div>
<div class="advice">이달의 한 줄 — ${md(mc.adv)}</div>`, 'left');
    page(`<h2 class="ph">${m}월 날짜별 해설</h2>
<div class="sec good">좋은 날</div>${goods.join('')}<div class="sec bad" style="margin-top:3mm">조심할 날</div>${bads.join('')}`, 'right');
  };

  const monthGoals = (m: number) => {
    page(`<h2 class="ph">${m}월 목표와 계획</h2>
<div class="lbl">꼭 챙길 일정</div><div class="sched">${'<div class="sl"><span class="d">  /  </span></div>'.repeat(10)}</div>
<div class="lbl">하고 싶은 것 · 메모</div>${'<div class="ln"></div>'.repeat(9)}`, 'right');
  };

  const calCell = (iso: string, m: number) => {
    if (ymd(iso).m !== m) return '<td class="out"></td>';
    const r = day(iso);
    const hol = iso in HOL ? `<div class="hol-n">${HOL[iso]}</div>` : '';
    const term = iso in TERMS ? `<div class="term">${TERMS[iso].split(' ')[0]}</div>` : '';
    return `<td class="${rcls(r.rating)}${iso in HOL ? ' hol' : ''}"><div class="c-top"><b>${ymd(iso).d}</b><i>${r.rating}</i></div>` +
      `<div class="c-gz">${hg(r.ganji)} <span>${md(KW[r.sipsin.split('/')[0]])}</span></div>${hol}${term}</td>`;
  };

  const monthCal7 = (m: number) => {
    const rows = monthRows(Y, m);
    const rh = `${((186 - 24) / rows.length).toFixed(1)}mm`;
    const body = rows.map((w) => `<tr style="height:${rh}">${w.map((x) => calCell(x, m)).join('')}</tr>`).join('');
    page(`<div class="calh"><b>${m}월</b> ${md(M(m).gz)} · ${md(M(m).theme)}</div>
<table class="cal c7"><tr>${[...WD].map((w) => `<th class="${w === '일' ? 'sun' : ''}">${w}</th>`).join('')}</tr>${body}</table>
${LEGEND}`, 'right');
  };

  const monthList = (m: number) => {
    let rows = '';
    for (let i = 1; i <= daysInMonth(Y, m); i++) {
      const iso = isoOf(Y, m, i); const r = day(iso); const wd = weekday(iso);
      const ex = HOL[iso] || (iso in TERMS ? TERMS[iso].split(' ')[0] : '');
      rows += `<div class="ml-r${wd === 0 ? ' wk' : ''}"><span class="ml-d">${i}</span><span class="ml-w${wd === 6 || iso in HOL ? ' sun' : ''}">${WD[wd]}</span>` +
        `<span class="ml-gz">${hg(r.ganji)}</span><span class="ml-s ${rcls(r.rating)}">${r.rating}</span><span class="ml-x">${ex}</span></div>`;
    }
    page(`<div class="wh"><b>${m}월 일정</b><span>날짜별 한 줄</span></div><div class="mlist">${rows}</div>`, 'left');
  };

  const monthLife = (m: number) => {
    const L = C.life[String(m)];
    const cards = L.areas.map(([a, b, c]) => `<div class="lc"><div class="lc-h">${md(a)}</div><p>${md(b)}</p><p class="sub">${md(c)}</p></div>`).join('');
    const lucky = L.lucky.map(([a, b]) => `<div class="lk"><span>${md(a)}</span>${md(b)}</div>`).join('');
    const chk = L.check.map((x) => `<div class="ck"><span></span>${md(x)}</div>`).join('');
    page(`<h2 class="ph">${m}월 라이프 가이드</h2>
<div class="lead">${md(L.theme)}</div><p class="struct">${md(L.why)}</p>
<div class="lgrid">${cards}</div>
<div class="lbl">이달의 행운</div><div class="lks">${lucky}</div>
<div class="lbl">이달의 실천 체크</div>${chk}`, 'left');
  };

  const week = (mon: string, m: number, idx: number) => {
    const days = Array.from({ length: 7 }, (_, i) => addDays(mon, i));
    const rs = days.map(day);
    let rowh = '';
    days.forEach((iso, i) => {
      const r = rs[i];
      const [t, hl] = tip(r);
      const extra = [HOL[iso], TERMS[iso]].filter(Boolean).join(' · ');
      const wd = weekday(iso);
      rowh += `<div class="wd ${rcls(r.rating)}${hl ? ' hl' : ''}"><div class="wd-h"><span class="wd-d">${ymd(iso).d}</span><span class="wd-w${wd === 6 || iso in HOL ? ' sun' : ''}">${WD[wd]}</span>
<span class="wd-gz">${hg(r.ganji)}일</span><span class="wd-ss">${md(KW[r.sipsin.split('/')[0]])}</span><span class="wd-r">${r.rating}</span>
<span class="wd-x">${extra}</span><span class="wd-l">${lunarLabel(iso)}</span></div><div class="wd-t">${t}</div><div class="wd-w1"></div><div class="wd-w1"></div></div>`;
    });
    const f = ymd(days[0]); const l = ymd(days[6]);
    page(`<div class="wh"><b>${m}월 ${idx}주</b><span>${f.m}/${f.d} – ${l.m}/${l.d}</span></div>${rowh}`, 'left');
    let bi = 0; let wi = 0;
    rs.forEach((r, i) => { if (r.score > rs[bi].score) bi = i; if (r.score < rs[wi].score) wi = i; });
    const b = ymd(days[bi]); const w = ymd(days[wi]);
    page(`<div class="wh right"><span>이번 주 포인트</span></div>
<div class="wp"><div class="r-good">가장 좋은 날 <b>${b.m}/${b.d} (${WD[bi]}) ${hg(rs[bi].ganji)}일</b></div><div class="r-worst">조심할 날 <b>${w.m}/${w.d} (${WD[wi]}) ${hg(rs[wi].ganji)}일</b></div></div>
<div class="lbl">이번 주 할 일</div>${'<div class="td"><span></span></div>'.repeat(10)}
<div class="lbl">메모</div><div class="grid-note"></div>`, 'right');
  };

  for (const m of QM) {
    monthFortune(m); monthLife(m); monthGoals(m); monthList(m); monthCal7(m);
    weeks[m].forEach((w, i) => week(w, m, i + 1));
  }

  // ---------- 뒷부분 ----------
  const p = pages.length; let n = 2;
  while ((p + n + 3) % 4) n += 2;
  for (let k = 0; k < n; k++) {
    if (k % 2 === 0) page('<h2 class="ph">노트</h2><div class="grid-note tall"></div>', 'left');
    else page(`<h2 class="ph">노트</h2><div class="lined tall">${LN26}</div>`, 'right');
  }
  page(`<h2 class="ph">${Q}분기 회고</h2>
<div class="lbl">잘된 것</div><div class="lined s">${LN5}</div><div class="lbl">아쉬운 것</div><div class="lined s">${LN5}</div>
<div class="lbl">운세와 맞았던 날 · 달랐던 날</div><div class="lined s">${LN5}</div><div class="lbl">${Q < 4 ? '다음 분기 다짐' : '새해 다짐'}</div><div class="lined s">${LN5}</div>`, 'left');
  if (Q < 4) {
    const nm = [3 * Q + 1, 3 * Q + 2, 3 * Q + 3];
    page(`<h2 class="ph">${Q + 1}분기 미리보기</h2>${nm.map(mcard).join('')}<p class="fine">${Q + 1}분기판에서 날마다의 운세와 해설이 이어져요.</p>`, 'right');
  } else if (dc) {
    page(`<h2 class="ph">새 10년을 맞으며</h2>
<p class="body">${dc.m}월 ${dc.d}일부터 10년마다 바뀌는 큰 운이 새로 시작됐어요. ${md(C.daeun.closing)}</p>
<div class="lbl">새 10년에 이루고 싶은 것</div>${LN5}<div class="lbl">${Y + 1}년에 가장 먼저 할 일</div>${LN5}
<p class="fine">${Y + 1}년 다이어리에서 새해의 흐름이 이어져요.</p>`, 'right');
  } else {
    page(`<h2 class="ph">새해를 맞으며</h2>
<p class="body">한 해 동안 수고 많으셨어요. 이 다이어리에 적어 둔 것들을 돌아보며 새해를 준비해 보세요.</p>
<div class="lbl">새해에 이루고 싶은 것</div>${LN5}<div class="lbl">${Y + 1}년에 가장 먼저 할 일</div>${LN5}
<p class="fine">${Y + 1}년 다이어리에서 새해의 흐름이 이어져요.</p>`, 'right');
  }
  page(`<div class="back"><div class="cv-han s">${yh}</div><p>${Y} 운세 다이어리 · ${Q}분기<br>태어난 사주 ${natalLine(natal)}</p>
<p class="fine">운세는 참고용이에요. 중요한 결정은 사실과 숫자를 먼저 확인하세요.</p></div>`, 'left');

  if (pages.length % 4 !== 0) throw new Error(`분기판 쪽수가 4의 배수가 아님: ${pages.length}`);
  return pages;
}
