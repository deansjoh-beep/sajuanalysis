/** 연간판 (A5 32쪽) — 원본 reference/engine/annual.py 이식, 1인용 하드코딩을 content.annual·daeun 과 엔진 값으로 바꿈. */
import { terms24, type DayResult } from '../../../src/lib/diary/sajucal.ts';
import { KW_DESC, md } from './content.ts';
import {
  LEGEND, WD, coverName, dayOf, hg, holidaysFor, monthRows, natalLine, rcls, stars, weekday, yearHanja, ymd,
} from './common.ts';
import type { DiaryInput } from './input.ts';

const JEOL = new Set(['소한', '입춘', '경칩', '청명', '입하', '망종', '소서', '입추', '백로', '한로', '입동', '대설']);
const CAT: Array<[string, string[]]> = [
  ['계약·서류', ['정인', '편인']], ['공식 일·발표', ['정관', '편관']], ['협업·미팅', ['비견', '겁재']],
  ['돈 정리', ['정재', '편재', '식신', '상관']],
];

export function renderAnnualPages(input: DiaryInput): string[] {
  const { year: Y, content: C, days: Dall, natal, birth, daeunChange, daeun } = input;
  const A = C.annual;
  const HOL = holidaysFor(Y);
  const yh = yearHanja(Y);
  const prefix = `${Y}-`;
  const yearDays: DayResult[] = Object.keys(Dall).filter((k) => k.startsWith(prefix)).sort().map((k) => Dall[k]);
  const day = (iso: string) => dayOf(Dall, iso);
  const wd = (iso: string) => WD[weekday(iso)];
  const M = (m: number) => C.months[String(m)];
  const pages: string[] = [];
  const page = (html: string, cls: string) => pages.push(`<section class="page ${cls}">${html}</section>`);
  const lines = (n: number) => `<div class="lined">${'<div class="ll"></div>'.repeat(n)}</div>`;
  const months = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

  const mini = (y: number, m: number, rated = true) => {
    const title = rated ? `${m}월 <span>${md(M(m).gz)}</span>` : `${m}월`;
    let h = `<div class="mini"><div class="mini-t">${title}</div><table><tr>${[...WD].map((w) => `<th>${w}</th>`).join('')}</tr>`;
    for (const row of monthRows(y, m)) {
      h += '<tr>';
      for (const iso of row) {
        if (ymd(iso).m === m) {
          const hol = iso in HOL && rated ? ' hol' : '';
          if (rated) { const r = day(iso); h += `<td class="${rcls(r.rating)}${hol}"><b>${ymd(iso).d}</b><i>${r.rating}</i></td>`; }
          else h += `<td><b${weekday(iso) === 6 ? ' style=color:#C8502D' : ''}>${ymd(iso).d}</b></td>`;
        } else h += '<td></td>';
      }
      h += '</tr>';
    }
    return `${h}</table></div>`;
  };

  // 1 표지
  page(`<div class="cover"><div class="cv-top">${Y} · ${yh}年</div>
<div class="cv-main"><div class="cv-han">${yh}</div><div class="cv-sub">운세 다이어리</div></div>
<div class="cv-q">연간판 <span>한 해 흐름과 좋은 날</span></div>
<div class="cv-name">${md(coverName(C.person))}</div></div>`, 'right');
  // 2 개인정보
  const info = ['이름', '연락처', '이메일', '주소', '혈액형 · 비상 연락처'].map((k) => `<div class="pi"><span>${k}</span></div>`).join('');
  page(`<h2 class="ph">이 다이어리의 주인</h2>${info}
<div class="lbl" style="margin-top:8mm">주워 주신 분께</div><p class="body">이 다이어리를 찾으시면 위 연락처로 알려 주세요. 감사의 마음을 전할게요.</p>
<div class="lbl" style="margin-top:6mm">함께 쓰는 권</div><p class="body">이 연간판은 집이나 책상에 두고, 들고 다니는 분기판(1~4분기)과 함께 쓰도록 만들었어요. 한 해의 큰 흐름과 좋은 날은 여기서 보고, 매일의 일정은 분기판에 적어 주세요.</p>`, 'left');
  // 3 보는 법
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
<p class="fine">기호는 달마다 비교해서 매겼어요. 사주의 달은 1일이 아니라 절기(소한·입춘·경칩 등)에 바뀌어요.</p>`, 'right');
  // 4 사주 이야기
  const cell = (gz: string | null | undefined, me = false) =>
    gz ? `<td${me ? ' class="me"' : ''}>${hg(gz)}<small>${gz}</small></td>` : '<td>모름</td>';
  const b = ymd(birth.date);
  const birthLine = `${b.y}년 ${b.m}월 ${b.d}일(${birth.calendar})${birth.hourBranch ? ` ${hg(birth.hourBranch)}시생` : ' 태어난 시각 모름'}`;
  page(`<h2 class="ph">나의 사주 이야기</h2>
<div class="lbl">나는 어떤 사람일까요?</div>
<p class="body">${md(C.story.who)}</p>
<div class="lbl">${Y}년은 어떤 해일까요?</div>
<p class="body">${md(C.story.year)}</p>
<div class="lbl">태어난 사주</div>
<table class="pillars"><tr><th>태어난 시</th><th>태어난 날</th><th>태어난 달</th><th>태어난 해</th></tr>
<tr>${cell(natal.hour)}${cell(natal.day, true)}${cell(natal.month)}${cell(natal.year)}</tr></table>
<p class="fine">${birthLine} · 가운데 진한 칸이 '나'를 나타내는 기둥이에요.</p>`, 'left');
  // 5 한눈에
  page(`<h2 class="ph">${Y}년 한눈에</h2>
<div class="lead">${md(C.year_summary.oneliner)}</div>
<div class="sec good" style="margin-top:3mm">이런 점이 좋아요</div>${A.good.map((x) => `<div class="bl g">${md(x)}</div>`).join('')}
<div class="sec bad" style="margin-top:4mm">이런 점은 조심하세요</div>${A.bad.map((x) => `<div class="bl b">${md(x)}</div>`).join('')}`, 'right');
  // 6 흐름 그래프
  const all12 = months(1, 12);
  const bars = `<table class="bt"><tr>${all12.map((m) => `<td><div class="bv" style="height:${M(m).stars * 15}mm"></div></td>`).join('')}</tr><tr>${all12.map((m) => `<th>${m}월</th>`).join('')}</tr><tr>${all12.map((m) => `<td class="lb">${md(M(m).kw)}<br><span>${'★'.repeat(M(m).stars)}</span></td>`).join('')}</tr></table>`;
  page(`<h2 class="ph">12개월 운세 흐름</h2>
<p class="body">막대가 높을수록 힘이 잘 실리는 달이에요. 높은 달에 큰일을 몰고, 낮은 달에는 지키고 쉬어 가세요.</p>
${bars}
<div class="box"><div class="box-t">한 줄로 보면</div><p class="body" style="margin:0">${md(A.flow_summary)}</p></div>`, 'left');
  // 7 시기별 흐름 + 분야
  page(`<h2 class="ph">시기별 흐름과 분야별 운</h2>
<table class="tl">${A.periods.map(([a, x]) => `<tr><th>${md(a)}</th><td>${md(x)}</td></tr>`).join('')}</table>
<div class="lgrid" style="margin-top:4mm">${A.areas.map(([a, x]) => `<div class="lc"><div class="lc-h">${md(a)}</div><p>${md(x)}</p></div>`).join('')}</div>`, 'right');
  // 8-9 연간 달력
  for (const [half, side] of [[months(1, 6), 'left'], [months(7, 12), 'right']] as const) {
    page(`<h2 class="ph">${Y} 연간 달력 <small>${half[0]}~${half[5]}월</small></h2><div class="yr">${half.map((m) => mini(Y, m)).join('')}</div>${LEGEND}`, side);
  }
  // 10-11 월별 요약
  for (const [half, side] of [[months(1, 6), 'left'], [months(7, 12), 'right']] as const) {
    const cards = half.map((m) => `<div class="mcard"><div class="mc-h"><b>${m}월</b> ${md(M(m).gz)} ${stars(M(m).stars)}</div><div class="mc-t">${md(M(m).theme)}</div><p>${md(A.month_text?.[String(m)] ?? M(m).text)}</p></div>`).join('');
    page(`<h2 class="ph">월별 운세 요약 <small>${half[0]}~${half[5]}월</small></h2>${cards}`, side);
  }
  // 12 최고·조심 5
  const item = (iso: string, t: string, c: string) =>
    `<div class="nd ${c}"><div class="nd-h"><b>${ymd(iso).m}/${ymd(iso).d} (${wd(iso)})</b> ${hg(day(iso).ganji)}일</div><p>${md(t)}</p></div>`;
  page(`<h2 class="ph">올해의 날 TOP 5</h2>
<div class="sec good">올해 최고의 날</div>${A.best.map(([i, t]) => item(i, t, 'r-best')).join('')}
<div class="sec bad" style="margin-top:3mm">올해 가장 조심할 날</div>${A.worst.map(([i, t]) => item(i, t, 'r-worst')).join('')}`, 'left');
  // 13 달마다 표
  const f = (L: DayResult[]) => L.map((r) => `${ymd(r.date).d}(${wd(r.date)})`).join(', ');
  let rows = '';
  for (const m of all12) {
    const rs = yearDays.filter((r) => ymd(r.date).m === m);
    rows += `<tr><th>${m}월</th><td class="r-best">${f(rs.filter((r) => r.rating === '◎◎'))}</td><td class="r-good">${f(rs.filter((r) => r.rating === '◎'))}</td><td>${f(rs.filter((r) => r.rating === '▲▲'))}</td></tr>`;
  }
  page(`<h2 class="ph">달마다 좋은 날 · 조심할 날</h2>
<table class="mt"><tr><th></th><th class="r-best">◎◎ 최고</th><th class="r-good">◎ 아주 좋음</th><th>▲▲ 크게 조심</th></tr>${rows}</table>
<p class="fine">분기판의 달력과 같은 기준이에요. 중요한 일정은 ◎◎·◎ 날에 먼저 잡아 보세요.</p>`, 'right');
  // 14-15 목적별 좋은 날
  const purpose = (half: number[]) => {
    let rws = '';
    for (const m of half) {
      const rs = yearDays.filter((r) => ymd(r.date).m === m && (r.score >= 2.5 || r.rating === '◎' || r.rating === '◎◎'));
      let cells = '';
      for (const [, gods] of CAT) {
        const c = rs.filter((r) => gods.includes(r.sipsin.split('/')[0])).sort((x, y) => y.score - x.score).slice(0, 3)
          .sort((x, y) => (x.date < y.date ? -1 : 1));
        cells += `<td>${c.map((r) => `${ymd(r.date).d}(${wd(r.date)})`).join(', ') || '—'}</td>`;
      }
      rws += `<tr><th>${m}월</th>${cells}</tr>`;
    }
    return `<table class="mt pc"><tr><th></th>${CAT.map(([n]) => `<th>${n}</th>`).join('')}</tr>${rws}</table>`;
  };
  page(`<h2 class="ph">목적별 좋은 날 <small>1~6월</small></h2>
<p class="body">하려는 일에 맞는 날을 골라 보세요. 그달의 좋은 날 가운데 일의 성격과 잘 맞는 날만 모았어요.</p>${purpose(months(1, 6))}
<p class="fine">'돈 정리'는 정산·결산·지출 점검에 좋은 날이에요. 큰 투자 결정은 ◎◎ 날을 우선하세요.</p>`, 'left');
  page(`<h2 class="ph">목적별 좋은 날 <small>7~12월</small></h2>
<p class="body">${md(A.purpose_note)}</p>${purpose(months(7, 12))}`, 'right');
  // 16 큰 운
  const cur = ymd(daeun.current.start);
  const nx = daeun.next ? ymd(daeun.next.start) : null;
  const curY = nx ? `${cur.y}.${cur.m} ~ ${nx.y}.${nx.m}` : `${cur.y}.${cur.m} ~ ${cur.y + 10}.${cur.m}`;
  const nextBox = daeun.next && nx
    ? `<div class="dy-a">→</div>
<div class="dyb${daeunChange ? ' now' : ''}"><div class="dy-y">${nx.y}.${nx.m}.${nx.d} ~ ${nx.y + 10}.${nx.m}</div><div class="dy-n">${hg(daeun.next.ganji)} 운</div><p>${md(C.daeun.next_text)}</p></div>`
    : '';
  const dc = daeunChange ? ymd(daeunChange.date) : null;
  page(`<h2 class="ph">${dc ? '10년 큰 운이 바뀌어요' : '10년 큰 운의 흐름'}</h2>
<p class="body">사주에는 10년마다 바뀌는 큰 흐름(대운)이 있어요. ${dc ? `${Y}년 <b>${dc.m}월 ${dc.d}일</b>, 그 흐름이 새로 바뀌어요.` : `지금은 ${hg(daeun.current.ganji)} 운이 흐르고 있어요.`}</p>
<div class="dy"><div class="dyb${daeunChange ? '' : ' now'}"><div class="dy-y">${curY}</div><div class="dy-n">${hg(daeun.current.ganji)} 운</div><p>${md(C.daeun.current_text)}</p></div>
${nextBox}</div>
<div class="lbl">${dc ? '무엇이 달라질까요?' : '지금 10년의 힘'}</div>
${C.daeun.changes.map((x) => `<div class="bl g">${md(x)}</div>`).join('\n')}
<div class="lbl">${dc ? '이렇게 준비해 보세요' : '올해 이렇게 써 보세요'}</div>
${C.daeun.prepare.map((x) => `<div class="ck"><span></span>${md(x)}</div>`).join('\n')}`, 'left');
  // 17 북돋우기
  const boost = [...C.year_summary.boost, ...A.boost_extra];
  page(`<h2 class="ph">기운을 북돋우는 법</h2>
<p class="body">${md(A.boost_intro)}</p>
<table class="kv big">${boost.map(([a, x]) => `<tr><th>${md(a)}</th><td>${md(x)}</td></tr>`).join('')}</table>
<div class="box"><div class="box-t">좋은 날이 많은 동물 날</div><p class="body" style="margin:0">${md(A.animal_days)}</p></div>`, 'right');
  // 18 절기
  const trs = terms24(Y, 1, Y + 1, 1).map(({ time, name }) => {
    const j = JEOL.has(name);
    return `<tr${j ? ' class=jeol' : ''}><th>${name}</th><td>${ymd(time.date).m}월 ${ymd(time.date).d}일 (${wd(time.date)})</td><td>${time.iso.slice(11, 16)}</td><td>${j ? '사주의 달이 바뀌는 절기' : ''}</td></tr>`;
  }).join('');
  page(`<h2 class="ph">${Y} 24절기</h2><table class="mt tm"><tr><th>절기</th><th>날짜</th><th>시각</th><th></th></tr>${trs}</table>
<p class="fine">진하게 표시한 12절기에 사주의 달이 바뀌어요. 시각은 한국 시간 기준 계산값이에요.</p>`, 'left');
  // 19 공휴일
  const hr = Object.entries(HOL).map(([k, v]) => `<tr><th>${ymd(k).m}월 ${ymd(k).d}일 (${wd(k)})</th><td>${v}</td></tr>`).join('');
  page(`<h2 class="ph">${Y} 공휴일과 기념일</h2>
<table class="kv hl">${hr}</table>
<p class="fine">공휴일은 정부 발표에 따라 바뀔 수 있어요.</p>
<div class="lbl">우리 가족 기념일</div>${lines(5)}`, 'right');
  // 20 다음 해 달력
  page(`<h2 class="ph">${Y + 1} 연간 달력</h2><div class="yr y28">${all12.map((m) => mini(Y + 1, m, false)).join('')}</div>`, 'left');
  // 21 연간 목표
  page(`<h2 class="ph">${Y} 나의 목표</h2>
<div class="lbl">올해의 한 문장</div>${lines(2)}
${['일·사업', '돈·재물', '사람·가족', '건강·나'].map((a) => `<div class="lbl">${a}</div>${lines(3)}`).join('')}`, 'right');
  // 22 버킷
  page(`<h2 class="ph">올해 해 보고 싶은 것</h2>${'<div class="ck"><span></span></div>'.repeat(24)}`, 'left');
  // 23 분기 계획
  const qb = A.quarter_themes.map((t, i) => `<div class="qb"><div class="qb-h">${i + 1}분기 <span>${md(t)}</span></div>${'<div class="ll"></div>'.repeat(5)}</div>`).join('');
  page(`<h2 class="ph">분기별 계획</h2>${qb}`, 'right');
  // 24 연말 회고
  page(`<h2 class="ph">${Y} 돌아보기</h2>
${['올해 가장 잘한 일', '아쉬웠던 일', '운세와 맞았던 날 · 달랐던 날', dc ? '새 10년에 가져갈 것' : '새해에 가져갈 것'].map((a) => `<div class="lbl">${a}</div>${lines(4)}`).join('')}`, 'left');
  // 25-31 노트
  for (let i = 0; i < 7; i++) {
    page(`<h2 class="ph">노트</h2>${i % 2 ? '<div class="grid-note tall"></div>' : `<div class="lined tall">${'<div class="ll"></div>'.repeat(26)}</div>`}`, i % 2 === 0 ? 'right' : 'left');
  }
  // 32 뒤표지
  page(`<div class="back"><div class="cv-han s">${yh}</div><p>${Y} 운세 다이어리 · 연간판<br>태어난 사주 ${natalLine(natal)}</p>
<p class="fine">운세는 참고용이에요. 중요한 결정은 사실과 숫자를 먼저 확인하세요.</p></div>`, 'left');

  if (pages.length % 4 !== 0) throw new Error(`연간판 쪽수가 4의 배수가 아님: ${pages.length}`);
  return pages;
}
