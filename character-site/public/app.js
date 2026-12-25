// 화면 흐름: 첫 화면 → 고민 고르기 → 안내자 인사 → 정보 입력 → 여덟 글자 → 무료 풀이
{
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const NAME = { jiwoo: '지우', kong: '콩이' };
const ELEMENT = { 甲: 0, 乙: 0, 寅: 0, 卯: 0, 丙: 1, 丁: 1, 巳: 1, 午: 1, 戊: 2, 己: 2, 辰: 2, 戌: 2, 丑: 2, 未: 2, 庚: 3, 辛: 3, 申: 3, 酉: 3, 壬: 4, 癸: 4, 亥: 4, 子: 4 };
const EL_NAME = ['나무', '불', '흙', '쇠', '물'];
const EL_COLOR = ['#2F6B4A', '#A9403A', '#8A5A1E', '#66686E', '#23405F'];
const READ = { 甲: '갑', 乙: '을', 丙: '병', 丁: '정', 戊: '무', 己: '기', 庚: '경', 辛: '신', 壬: '임', 癸: '계', 子: '자', 丑: '축', 寅: '인', 卯: '묘', 辰: '진', 巳: '사', 午: '오', 未: '미', 申: '신', 酉: '유', 戌: '술', 亥: '해' };
const GROUPS = ['self', 'expr', 'money', 'rule', 'think'];
const COUNT = ['없습니다', '한 글자', '두 글자', '세 글자', '네 글자', '다섯 글자', '여섯 글자', '일곱 글자', '여덟 글자'];
const HOW_MANY = ['', '하나', '둘', '셋', '넷', '다섯', '여섯', '일곱', '여덟'];
const batchim = (w) => (w.charCodeAt(w.length - 1) - 0xac00) % 28;
const final = (w) => batchim(w) > 0;
/** 나를 뜻하는 글자에서 본 다른 글자의 관계 */
const groupOf = (me, el) => GROUPS[(el - ELEMENT[me] + 5) % 5];

const S = { topic: null, form: { name: '', birth: '', time: '', noTime: false, cal: 'solar', sex: 'F', other: '', otherCal: 'solar' }, data: null, ans: null };
let timer = 0;

/** 여덟 글자에서 가장 힘이 실린 기운. 유료 리포트와 같은 규칙 엔진의 점수(chart().force)를 쓰고, 동점이면 태어난 달을 따른다. */
function analyse(c) {
  const count = [0, 0, 0, 0, 0];
  c.pillars.filter(Boolean).flat().forEach((ch) => { count[ELEMENT[ch]]++; });
  const month = ELEMENT[c.pillars[1][1]];
  let top = month;
  c.force.forEach((w, e) => { if (w > c.force[top] + 1e-9) top = e; });
  return { count, top, group: groupOf(c.day, top), missing: count.flatMap((n, e) => (n ? [] : [e])) };
}

/** 구매 주소. 기존 사이트의 GA4가 utm 값을 읽어 이 사이트에서 온 방문을 구분한다. 이름과 생년월일은 넣지 않는다. */
const buyLink = (key, from) => `${MAIN_SITE}/?tab=checkout&product=${key}&utm_source=character-site&utm_medium=referral&utm_campaign=free-reading&utm_content=${from}`;
/** 방문 통계(ga.js). 고민과 상품 이름만 보낸다. */
const track = (name, params) => window.gtag?.('event', name, params);

const back = '<button class="back" data-go="back" aria-label="이전 화면"><svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12.5 4 6.5 10l6 6"/></svg></button>';
const topicButtons = (by) => Object.entries(TOPICS).filter(([, t]) => t.by === by).map(([k, t]) => (t.open === false ? `<button disabled>${t.label}<small>준비 중</small></button>` : `<button data-topic="${k}">${t.label}</button>`)).join('');
const radio = (name, opts, val) => opts.map(([v, l]) => `<label><input type="radio" name="${name}" id="${name}-${v}" value="${v}"${v === val ? ' checked' : ''}><span>${l}</span></label>`).join('');

const VIEWS = {
  topic: () => `<section class="scene list"><img src="img/m2.jpg" alt="부채를 상에 내려놓은 명 선생">${back}
    <div class="box rise"><h1 tabindex="-1">무엇이 궁금해서<br>오셨습니까?</h1>
    <div class="grp"><div><span class="face jiwoo"></span><p><b>지우</b><br><span style="color:var(--soft)">사랑 이야기는 제가 들을게요</span></p></div><div class="pick">${topicButtons('jiwoo')}</div></div>
    <div class="grp"><div><span class="face kong"></span><p><b>콩이</b><br><span style="color:var(--soft)">나머지는 제가 볼게요</span></p></div><div class="pick">${topicButtons('kong')}</div></div></div></section>`,

  greet: () => { const t = TOPICS[S.topic]; return `<section class="scene"><img src="img/${t.by === 'jiwoo' ? 'j1' : 'k3'}.jpg" alt="${t.by === 'jiwoo' ? '가슴에 두 손을 얹은 지우' : '부채로 앞을 가리키는 콩이'}">${back}
    <div class="box rise"><p class="who">${NAME[t.by]}</p><h1 class="pre" tabindex="-1">${t.greet}</h1><button class="go" data-go="form">${t.reply}</button></div></section>`; },

  form: () => { const t = TOPICS[S.topic], f = S.form; return `<form novalidate>
    <div class="bub"><span class="face ${t.by}"></span><h1 tabindex="-1">${t.by === 'jiwoo' ? '태어난 날만 알려 주세요. 시간은 몰라도 괜찮아요.' : '언제 태어나셨어요? 저는 2019년이요.'}</h1></div>
    <div class="f"><label for="name">이름</label><input type="text" id="name" maxlength="10" autocomplete="off" placeholder="풀이에서 불러 드릴 이름 (선택)" value="${esc(f.name)}"></div>
    <div class="f"><label for="birth">생년월일</label><input type="text" id="birth" inputmode="numeric" autocomplete="off" placeholder="예: 1992.04.18" value="${esc(f.birth)}" aria-describedby="err"><div class="seg" role="group" aria-label="달력">${radio('cal', [['solar', '양력'], ['lunar', '음력'], ['leap', '음력 윤달']], f.cal)}</div></div>
    <div class="f"><label for="time">태어난 시간</label><div class="seg"><input type="time" id="time" style="flex:2;position:static;opacity:1" value="${esc(f.time)}"${f.noTime ? ' disabled' : ''}><label><input type="checkbox" id="noTime"${f.noTime ? ' checked' : ''}><span>모름</span></label></div></div>
    <fieldset class="f"><legend>성별</legend><div class="seg" style="margin-top:7px">${radio('sex', [['F', '여성'], ['M', '남성']], f.sex)}</div></fieldset>
    ${S.topic === 'match' ? `<div class="f"><label for="other">상대방 생년월일</label><input type="text" id="other" inputmode="numeric" autocomplete="off" placeholder="예: 1995.06.14" value="${esc(f.other)}"><div class="seg" role="group" aria-label="상대방 달력">${radio('otherCal', [['solar', '양력'], ['lunar', '음력'], ['leap', '음력 윤달']], f.otherCal)}</div></div>` : ''}
    <p class="err" id="err" role="alert"></p>
    <button class="go">명 선생에게 보여 드리기</button>
    <button type="button" data-go="back" style="min-height:44px;color:var(--soft);text-decoration:underline;text-underline-offset:4px">이전으로</button></form>`; },

  load: () => `<section class="scene"><img src="img/m2.jpg" alt="여덟 글자를 살피는 명 선생"><div class="box"><h1 tabindex="-1">여덟 글자를<br>펼쳐 보겠습니다.</h1>
    <div class="tiles" aria-hidden="true">${cells().map(([ch, e]) => `<i style="color:${ch ? EL_COLOR[e] : '#8A7A73'};opacity:.08">${ch || '·'}</i>`).join('')}</div>
    <button class="go" data-go="result">무료 풀이 보기</button></div></section>`,
};

/** 전통 순서(시·일·월·년)로 위 네 글자, 아래 네 글자 */
const cells = () => [0, 1].flatMap((row) => [3, 2, 1, 0].map((i) => { const p = S.data.chart.pillars[i]; return p ? [p[row], ELEMENT[p[row]]] : [null, 0]; }));

/** 구매 단추 앞의 유료 리포트 안내. 안내가 없는 상품은 목차만 보여 준다 */
const paidGuide = (key) => PAID_GUIDE[key] && `<ul class="get">${PAID_GUIDE[key].items.map(([a, b]) => `<li><b>${a}</b>${b}</li>`).join('')}</ul><ul class="know" aria-label="구매 전 안내">${PAID_GUIDE[key].notes.map((x) => `<li>${x}</li>`).join('')}</ul>`;
/** 해나 달의 두 글자가 나와 만나는 모습. main은 더 반가운 쪽, score는 유료 운세캘린더가 달을 매기는 합과 같다 */
function meet(pillar, welcome) {
  const els = [...pillar].map((ch) => ELEMENT[ch]);
  const names = [...new Set(els)].filter((e) => welcome[e] > 0).map((e) => EL_NAME[e]);
  return {
    main: welcome[els[1]] > welcome[els[0]] ? els[1] : els[0], score: welcome[els[0]] + welcome[els[1]],
    good: names.length ? ` 나에게 반가운 ${names.join('과 ').replace(/(나무|쇠)과/, '$1와')}의 기운이 들어옵니다.` : '',
  };
}
const HAP = { 未: '午', 申: '巳' }, CHUNG = { 未: '丑', 申: '寅' };
/** 연애운: 유료 가이드북의 시기 추론표를 따른다. 연애 상대의 기운(남 재성, 여 관성)과 배우자 자리의 합은 더하고, 충은 뺀다 */
function loveYear(pillar, c, sex) {
  const t = YEAR_AHEAD.love.line, mine = c.pillars[2][1];
  const partner = [...pillar].filter((ch) => groupOf(c.day, ELEMENT[ch]) === (sex === 'M' ? 'money' : 'rule')).length;
  const hap = HAP[pillar[1]] === mine, chung = CHUNG[pillar[1]] === mine;
  return { score: partner * 2 + (hap ? 2 : 0) - (chung ? 3 : 0), line: `${partner ? t.partner : hap ? t.hap : t.none}${chung ? ` ${t.chung}` : ''}`, good: partner ? ' 연애 상대의 기운이 들어옵니다.' : ' 내 배우자 자리와 잘 어울리는 기운이 들어옵니다.' };
}
/** 연애운·직업운·재물운 미리보기: 다가오는 두 해 가운데 힘이 더 실리는 해 */
function yearsAhead() {
  const { ahead, chart: c, sex } = S.data, t = YEAR_AHEAD[S.topic];
  if (!ahead) return '';
  const years = NEXT_YEARS.map(([year, pillar]) => {
    if (S.topic === 'love') return { year, ...loveYear(pillar, c, sex) };
    const m = meet(pillar, ahead.welcome);
    return { year, ...m, line: t.line[groupOf(c.day, m.main)] };
  });
  // 반가운 기운이 하나라도 들어오는 해끼리 비교한다. 부담되는 기운이 함께 와도 후보에서 빼지 않는다(유료 글이 유리하게 볼 수 있는 해)
  const open = years.filter((y) => (S.topic === 'love' ? y.score > 0 : y.good));
  const top = Math.max(...open.map((y) => y.score)), best = open.filter((y) => y.score === top);
  const [title, text] = !best.length ? t.low : best.length === 2 ? [`두 해 모두\n${t.title}의 힘이 실립니다`, `어느 한 해로 몰지 않아도 됩니다. ${t.good.replace('이 해를 먼저 놓고', '두 해에 나누어')}`] : [`${best[0].year}년에\n${t.title}의 힘이 더 실립니다`, `${best[0].good.trim()} ${t.good}`];
  return `<section class="flow pad"><h2>다가오는 두 해의 흐름</h2>
    <dl class="years">${years.map((y) => `<div${best.length === 1 && y === best[0] ? ' class="best"' : ''}><dt>${y.year}년${best.length === 1 && y === best[0] ? '<em>힘이 더 실리는 해</em>' : ''}</dt><dd>${y.line}</dd></div>`).join('')}</dl>
    <div class="peek"><b class="pre">${title}</b><p>${text}</p></div>
    <p class="fine">두 해를 서로 비교한 것입니다. 사주의 한 해는 2월 4일 무렵에 시작합니다.</p></section>`;
}
/** 그 밖의 고민 미리보기: 지금 지나는 10년. 첫 10년이 시작되기 전인 아이는 보여 주지 않는다 */
function decadeNow() {
  const d = S.data.ahead?.decade, day = S.data.chart.day;
  if (!d) return '';
  const [title, text] = DECADE[groupOf(day, ELEMENT[d.now.stem])];
  const row = (x, label, now) => (x ? `<div${now ? ' class="best"' : ''}><dt>${label}${now ? '<em>여기를 지나는 중</em>' : ''}</dt><dd>${x.from}년 무렵부터 10년, ${EL_NAME[ELEMENT[x.stem]]}의 기운</dd></div>` : '');
  return `<section class="flow pad"><h2>지금 지나는 10년</h2>
    <p class="txt">사주에는 10년마다 바뀌는 큰 흐름이 있습니다. 고민의 배경에는 이 흐름이 놓여 있을 때가 많습니다.</p>
    <dl class="years">${row(d.prev, '지난 10년')}${row(d.now, '지금', true)}${row(d.next, '다음 10년')}</dl>
    <div class="peek"><b class="pre">${title}</b><p>${text}</p></div></section>`;
}
/** 2027 신년운세 미리보기: 열두 달 막대와 힘이 가장 실리는 달 하나. 계산은 유료 운세캘린더의 별점과 같다 */
function yearFlow() {
  const { flow, chart: c } = S.data;
  if (!flow) return '';
  const best = flow.months.find((m) => m.stars === 5);
  const { main, good } = meet(best.pillar, flow.welcome);
  const [title, text] = BEST_MONTH[groupOf(c.day, main)];
  return `<section class="flow pad"><h2>2027년 열두 달의 흐름</h2>
    <p class="txt">막대가 높을수록 나에게 힘이 실리는 달입니다. 낮은 달은 나쁜 달이 아니라 쉬어 가며 준비하는 달입니다.</p>
    <ol class="bars">${flow.months.map((m) => `<li${m === best ? ' class="best"' : ''}><i style="height:calc((100% - 28px) * ${m.stars / 5})"></i><span aria-label="${m.month}월, 다섯 칸 중 ${m.stars}칸">${m.month}월</span></li>`).join('')}</ol>
    <div class="peek"><p class="red">힘이 가장 실리는 달 · ${best.month}월</p><b class="pre">${title}</b>
    <p>${best.month}월 ${best.from}일부터 한 달쯤입니다.${good} ${text}</p></div>
    <p class="fine">내 열두 달을 서로 비교한 것이며 다른 사람과 비교한 점수가 아닙니다. 사주의 달은 매달 5일에서 8일 무렵에 바뀝니다.</p></section>`;
}

function result() {
  const t = TOPICS[S.topic], { chart: c, info, other } = S.data, me = STEMS[c.day], jiwoo = t.by === 'jiwoo';
  const g = S.topic === 'year' ? groupOf(c.day, ELEMENT['丁']) : S.topic === 'match' ? groupOf(c.day, ELEMENT[other.day]) : info.group;
  const [line, body, ask, , , punch] = t.read[g];
  const key = TOPIC_PRODUCT[S.topic], [pName, price, chapters] = PRODUCTS[key] ?? [];
  const top = EL_NAME[info.top], who = S.form.name.trim() ? `${esc(S.form.name.trim())}님의` : '손님의';
  const miss = info.missing.filter((e) => e !== info.top).map((e) => EL_NAME[e]);
  const total = c.pillars.filter(Boolean).length * 2;
  const most = Math.max(...info.count), inSeason = ELEMENT[c.pillars[1][1]] === info.top;
  const season = info.count[info.top] < most ? ` 글자 수가 가장 많지는 않지만, 태어난 달과 글자끼리 받쳐 주는 힘까지 따지면 ${top}의 기운이 가장 셉니다.` : inSeason ? ` 태어난 달도 ${top}의 계절이라 힘이 더 실립니다.` : '';
  const facts = `${COUNT[total]} 가운데 ${top}의 글자가 ${info.count[info.top] ? `${HOW_MANY[info.count[info.top]]} 있습니다` : '겉으로 보이지는 않습니다'}.${season}${miss.length ? ` ${miss.join(', ')}의 글자는 겉에 드러나지 않습니다.` : ' 다섯 기운이 빠짐없이 들어 있습니다.'}`;
  return `<div class="col"><div class="pad"><p class="red">무료 풀이 · ${t.label}</p><h1 tabindex="-1">${who} ${COUNT[total]}</h1>
    <div class="chart">${['태어난 시', '태어난 날', '태어난 달', '태어난 해'].map((x) => `<small>${x}</small>`).join('')}${cells().map(([ch, e]) => (ch ? `<div style="background:${EL_COLOR[e]}"><i>${ch}</i>${READ[ch]} · ${EL_NAME[e]}</div>` : '<div style="background:#D9CCC3;color:#5B4840"><i>·</i>모름</div>')).join('')}</div></div>
    <div class="shot"><img src="img/${jiwoo ? 'j2' : 'k2'}.jpg" style="object-position:50% ${jiwoo ? 6 : 24}%" alt="${jiwoo ? '정면을 빤히 바라보는 지우' : '귤을 까다가 고개를 든 콩이'}"></div>
    <div class="line"><p class="who">${NAME[t.by]}</p><b class="pre">${line}</b></div>
    <div class="pad" style="padding-block:34px 36px"><h2>${S.topic === 'match' ? `${me[0]}${final(me[0]) ? '과' : '와'} ${STEMS[other.day][0]}의 만남입니다.` : `가장 힘이 실린 기운은 ${top}입니다.`}</h2>
    <p class="txt">사주에서 나를 뜻하는 글자는 ${READ[c.day]}(${c.day}), ${me[0]}${final(me[0]) && batchim(me[0]) !== 8 ? '으로' : '로'} 봅니다. ${me[1]}</p>
    ${S.topic === 'match' ? '' : `<p class="txt">${facts} ${S.topic === 'year' ? '' : GROUP_TEXT[info.group]}</p>`}<p class="txt">${body}</p></div>
    <div class="ask"><p>${ask}</p><div class="seg"><button data-ans="3" aria-pressed="false">네, 맞아요</button><button data-ans="4" aria-pressed="false">조금 달라요</button></div><p id="ans" aria-live="polite" hidden></p></div>
    ${S.topic === 'year' ? yearFlow() : S.topic === 'etc' ? decadeNow() : YEAR_AHEAD[S.topic] ? yearsAhead() : ''}
    <div class="last"><img src="img/m1.jpg" alt="부채를 든 명 선생"><div><p class="who">명 선생</p><b class="pre">${punch}</b></div></div>
    <div class="more">${key ? `<h2 style="margin:0">${pName}에서 이어집니다</h2>${paidGuide(key) || `<ul>${chapters.map((x) => `<li>${x}</li>`).join('')}</ul>`}
    <a class="go" href="${buyLink(key, S.topic)}" data-buy="${key}" target="_blank" rel="noopener">전체 풀이 이어 보기 ${price.toLocaleString()}원</a>` : ''}
    <button class="plain" data-go="topic">다른 고민도 물어보기</button><button class="plain" data-go="home">처음으로</button>
    <p style="font-size:13px;color:var(--soft)">사주는 나를 돌아보는 참고 자료입니다. 건강, 법률, 투자 결정은 전문가와 상의하세요.</p></div></div>`;
}

const BACK = { topic: 'home', greet: 'topic', form: 'greet', load: 'form', result: 'form' };
let view = 'home';

function show(v, focus = true) {
  clearInterval(timer);
  if ((v === 'greet' || v === 'form') && !S.topic) v = 'topic';
  if ((v === 'load' || v === 'result') && !S.data) v = S.topic ? 'form' : 'home';
  view = v;
  $('#home').hidden = v !== 'home';
  $('#talk').hidden = !VIEWS[v];
  $('#result').hidden = v !== 'result';
  if (VIEWS[v]) $('#talk').innerHTML = VIEWS[v]();
  if (v === 'result') $('#result').innerHTML = result();
  if (v === 'load') reveal();
  scrollTo({ top: 0, behavior: 'instant' });
  if (focus) $('main:not([hidden]) h1')?.focus?.({ preventScroll: true });
}
function go(v) {
  if (v === 'back') v = BACK[view];
  if (location.hash.slice(1) === v || (v === 'home' && !location.hash)) show(v); else location.hash = v;
}
function reveal() {
  const tiles = [...document.querySelectorAll('.tiles i')];
  const order = [3, 7, 2, 6, 1, 5, 0, 4];
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return tiles.forEach((x) => { x.style.opacity = 1; });
  let n = 0;
  timer = setInterval(() => { tiles[order[n++]].style.opacity = 1; if (n === 8) clearInterval(timer); }, 300);
}

/** "19920418", "1992.4.18" → 1992-04-18. 없는 날짜면 null */
function readDate(text, cal) {
  const parts = text.trim().split(/\D+/).filter(Boolean);
  const m = parts.length === 3 ? parts : /^\d{8}$/.test(parts.join('')) ? [parts.join('').slice(0, 4), parts.join('').slice(4, 6), parts.join('').slice(6)] : null;
  if (!m) return null;
  const [y, mo, d] = m.map(Number), now = new Date();
  if (y < 1920 || new Date(y, mo - 1, d) > now || !UiSaju.valid(y, mo, d, cal)) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
/** 미리보기를 계산하지 못해도 무료 풀이는 그대로 보여 준다 */
function soft(calc) {
  try { return calc(); } catch { return null; }
}
function submit() {
  const f = S.form, err = $('#err');
  const fail = (msg, id) => { err.textContent = msg; $(id).focus(); };
  const date = readDate(f.birth, f.cal);
  if (!date) return fail('생년월일을 1992.04.18처럼 다시 적어 주세요.', '#birth');
  if (!f.noTime && !f.time) return fail('태어난 시간을 고르거나 “모름”을 눌러 주세요.', '#time');
  let otherDate = null;
  if (S.topic === 'match' && !(otherDate = readDate(f.other, f.otherCal))) return fail('상대방 생년월일을 1995.06.14처럼 다시 적어 주세요.', '#other');
  try {
    const birth = { date, time: f.noTime ? null : f.time, cal: f.cal, gender: f.sex };
    const chart = UiSaju.chart(birth);
    const other = otherDate && UiSaju.chart({ date: otherDate, time: null, cal: f.otherCal, gender: 'F' });
    S.data = { chart, other, info: analyse(chart), sex: f.sex, flow: S.topic === 'year' ? soft(() => UiSaju.flow2027(birth)) : null, ahead: S.topic === 'year' ? null : soft(() => UiSaju.ahead(birth)) };
  } catch (e) {
    return fail(f.cal === 'solar' ? '계산하지 못했습니다. 날짜를 다시 확인해 주세요.' : '그 음력 날짜를 찾지 못했습니다. 윤달인지 확인해 주세요.', '#birth');
  }
  track('reading_done', { topic: S.topic });
  go('load');
}

document.addEventListener('click', (e) => {
  const buy = e.target.closest('[data-buy]');
  if (buy) return track('buy_click', { product: buy.dataset.buy, from: view === 'result' ? S.topic : 'home' });
  const b = e.target.closest('[data-go],[data-topic],[data-ans]');
  if (!b) return;
  if (b.dataset.topic) { S.topic = b.dataset.topic; S.data = null; track('topic_select', { topic: S.topic }); go('greet'); }
  else if (b.dataset.ans) {
    const t = TOPICS[S.topic], c = S.data.chart;
    const g = S.topic === 'year' ? groupOf(c.day, ELEMENT['丁']) : S.topic === 'match' ? groupOf(c.day, ELEMENT[S.data.other.day]) : S.data.info.group;
    document.querySelectorAll('[data-ans]').forEach((x) => x.setAttribute('aria-pressed', x === b));
    $('#ans').hidden = false;
    $('#ans').innerHTML = `<b style="color:var(--red)">${NAME[t.by]}</b> ${t.read[g][b.dataset.ans]}`;
  } else go(b.dataset.go);
});
document.addEventListener('input', (e) => {
  const x = e.target, f = S.form;
  if ($('#err')) $('#err').textContent = '';
  if (x.name in f) f[x.name] = x.value;
  else if (x.id === 'noTime') { f.noTime = x.checked; $('#time').disabled = x.checked; }
  else if (x.id in f) f[x.id] = x.value;
});
document.addEventListener('submit', (e) => { e.preventDefault(); submit(); });

document.querySelectorAll('.pick[data-by]').forEach((x) => { x.innerHTML = topicButtons(x.dataset.by); });
$('#shop').innerHTML = Object.entries(PRODUCTS).map(([k, [n, p, ch]]) => `<a href="${buyLink(k, 'home')}" data-buy="${k}" target="_blank" rel="noopener"><b>${n}</b><span>${ch.join(' · ')}</span><strong>${p.toLocaleString()}원</strong></a>`).join('');

const route = (focus) => {
  let h = location.hash.slice(1);
  // 고민별 소개 페이지(/love 등)의 단추: #love 처럼 고민 이름으로 들어오면 안내자 인사부터 시작한다
  if (Object.hasOwn(TOPICS, h) && TOPICS[h].open !== false) {
    S.topic = h; S.data = null; track('topic_select', { topic: h, entry: 'page' });
    h = 'greet'; history.replaceState(null, '', '#greet');
  }
  if (['guides', 'reports'].includes(h)) { if (view !== 'home') show('home', false); $('#' + h).scrollIntoView(); } else show(VIEWS[h] || h === 'result' ? h : 'home', focus);
};
addEventListener('hashchange', () => route(true));
route(false);
}
