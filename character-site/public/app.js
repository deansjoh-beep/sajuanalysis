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
    <div class="grp"><div><span class="face kong"></span><p><b>콩이</b><br><span style="color:var(--soft)">나머지는 제가 볼게요</span></p></div><div class="pick kong">${topicButtons('kong')}</div></div></div></section>`,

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
    <div class="last"><img src="img/m1.jpg" alt="부채를 든 명 선생"><div><p class="who">명 선생</p><b class="pre">${punch}</b></div></div>
    <div class="more">${key ? `<h2 style="margin:0">${pName}에서 이어집니다</h2><ul>${chapters.map((x) => `<li>${x}</li>`).join('')}</ul>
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
function submit() {
  const f = S.form, err = $('#err');
  const fail = (msg, id) => { err.textContent = msg; $(id).focus(); };
  const date = readDate(f.birth, f.cal);
  if (!date) return fail('생년월일을 1992.04.18처럼 다시 적어 주세요.', '#birth');
  if (!f.noTime && !f.time) return fail('태어난 시간을 고르거나 “모름”을 눌러 주세요.', '#time');
  let otherDate = null;
  if (S.topic === 'match' && !(otherDate = readDate(f.other, f.otherCal))) return fail('상대방 생년월일을 1995.06.14처럼 다시 적어 주세요.', '#other');
  try {
    const chart = UiSaju.chart({ date, time: f.noTime ? null : f.time, cal: f.cal, gender: f.sex });
    const other = otherDate && UiSaju.chart({ date: otherDate, time: null, cal: f.otherCal, gender: 'F' });
    S.data = { chart, other, info: analyse(chart) };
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
