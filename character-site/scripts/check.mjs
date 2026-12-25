// 저장소 루트에서: node character-site/scripts/check.mjs
// 배포와 같은 보안 헤더로 띄워 여섯 고민을 끝까지 눌러 보고, 문구 누락과 만세력 기준값을 확인한다.
// 설치된 크롬을 쓰려면 CHROME_PATH 를 지정한다. 화면을 저장하려면 SHOTS=폴더.
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { PAGES } from '../content/pages.mjs';

const root = fileURLToPath(new URL('../public/', import.meta.url));
const { headers } = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8')).headers[0];
const TYPE = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', jpg: 'image/jpeg', png: 'image/png', svg: 'image/svg+xml', txt: 'text/plain; charset=utf-8', xml: 'application/xml; charset=utf-8' };
const server = createServer(async (req, res) => {
  const name = new URL(req.url, 'http://x').pathname.replace(/^\/$/, '/index.html').slice(1).replace(/^([\w-]+)$/, '$1.html'); // 뒤는 vercel.json 의 cleanUrls 와 같다
  if (!/^[\w./-]+$/.test(name) || name.includes('..')) { res.writeHead(400).end(); return; }
  try {
    const body = await readFile(root + name);
    for (const h of headers) if (h.key !== 'Strict-Transport-Security') res.setHeader(h.key, h.value);
    res.setHeader('Content-Type', TYPE[name.split('.').pop()] ?? 'application/octet-stream');
    res.end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, r));
const url = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--host-resolver-rules=MAP character.test 127.0.0.1'] });
const shots = process.env.SHOTS;
if (shots) await mkdir(shots, { recursive: true });

try {
  for (const [width, height] of [[360, 740], [390, 844], [1280, 800]]) {
    const page = await (await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', locale: 'ko-KR' })).newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('response', (r) => { if (r.url().startsWith(url) && r.status() >= 400 ) errors.push(`${r.status()} ${r.url()}`); });
    page.on('console', (m) => { if (/Content Security Policy/.test(m.text())) errors.push(m.text()); });
    await page.goto(url);

    const missing = await page.evaluate(() => Object.entries(TOPICS).flatMap(([k, t]) => ['self', 'expr', 'money', 'rule', 'think'].filter((g) => t.read[g]?.length !== 6 || t.read[g].some((x) => !x)).map((g) => `${k}/${g}`)));
    assert.deepEqual(missing, [], '빠진 문구');
    const chart = (i) => page.evaluate((x) => UiSaju.chart(x).pillars.map((p) => p?.join('') ?? null).join(' '), i);
    assert.equal(await chart({ date: '1992-04-18', time: '14:20', cal: 'solar', gender: 'F' }), '壬申 甲辰 甲子 辛未');
    assert.equal(await chart({ date: '1990-01-01', time: '12:00', cal: 'lunar', gender: 'M' }), '己巳 丁丑 壬辰 丙午');
    assert.equal(await chart({ date: '1998-05-14', time: null, cal: 'solar', gender: 'F' }), '戊寅 丁巳 辛酉 ');

    for (const topic of ['love', 'match', 'work', 'money', 'year', 'etc']) {
      await page.goto('about:blank');
      await page.goto(url);
      // 궁합은 아직 쉰다. 단추가 막혀 있는지 보고, 나중에 열어도 되는지는 이 화면에서만 열어 확인한다
      assert.deepEqual(await page.evaluate(() => [document.querySelectorAll('#home [data-topic]').length, document.querySelector('#home button:disabled')?.innerText.replace(/\s+/g, ' ')]), [5, '궁합 준비 중']);
      if (topic === 'match') await page.evaluate(() => { TOPICS.match.open = true; });
      await page.click('[data-go=topic]');
      await page.click(`#talk [data-topic=${topic}]`);
      await page.click('#talk .go');
      await page.click('form .go');
      assert.match(await page.innerText('#err'), /생년월일/, '빈 입력 안내');
      await page.fill('#name', '<b>민지');
      await page.fill('#birth', '19920418');
      await page.fill('#time', '14:20');
      if (topic === 'match') await page.fill('#other', '1995.06.14');
      await page.click('form .go');
      await page.click('#talk .go');
      assert.equal(await page.innerText('#result h1'), '<b>민지님의 여덟 글자');
      await page.click('[data-ans="4"]');
      assert.ok((await page.innerText('#ans')).length > 5);
      // 고민마다 미리보기 하나와 유료 안내가 붙는다. 신년운세의 막대는 별점(5·4·3·2)에 비례하고 가장 긴 막대가 하나여야 한다
      assert.equal(await page.locator('.flow').count(), topic === 'match' ? 0 : 1);
      if (topic !== 'match') {
        assert.ok(!/undefined|NaN|null/.test(await page.innerText('#result')), '빈 값');
        assert.equal(await page.locator('.more .get li').count(), 4);
        assert.match(await page.innerText('.more .know'), /AI가[^]*72시간[^]*환불/);
        if (topic !== 'year') assert.ok((await page.locator('.years dt').count()) >= 2);
      }
      if (topic === 'year') {
        const h = await page.locator('.bars i').evaluateAll((x) => x.map((i) => i.offsetHeight));
        const want = await page.evaluate(() => UiSaju.flow2027({ date: '1992-04-18', time: '14:20', cal: 'solar', gender: 'F' }).months.map((m) => m.stars));
        assert.deepEqual(h.map((v) => Math.round((v / Math.max(...h)) * 5)), want);
        assert.equal(want.filter((v) => v === 5).length, 1);
        assert.match(await page.innerText('.peek'), new RegExp(`${want.indexOf(5) + 1}월`));
      }
      const href = await page.locator('#result a.go').evaluateAll((a) => a[0]?.getAttribute('href') ?? null);
      const want = { love: 'loveMarriage', match: null, work: 'jobCareer', money: 'jobCareer', year: 'yearly2027Solo', etc: 'premium' }[topic];
      assert.equal(href, want && `https://sajuanalysis.vercel.app/?tab=checkout&product=${want}&utm_source=character-site&utm_medium=referral&utm_campaign=free-reading&utm_content=${topic}`);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '가로 넘침');
      if (shots) await page.screenshot({ path: `${shots}/${width}-${topic}.png`, fullPage: true });
    }
    await page.goto('about:blank'); await page.goto(url);
    if (shots) await page.screenshot({ path: `${shots}/${width}-home.png`, fullPage: true });
    assert.deepEqual(errors, []);
    console.log(`${width}px 통과`);
  }

  // 검색 노출: 스크립트를 끈 화면(검색 로봇이 처음 받는 HTML)에 내용이 있는지, 주소가 모두 같은 곳을 가리키는지 본다
  const bot = await (await browser.newContext({ javaScriptEnabled: false })).newPage();
  const first = await bot.goto(url);
  assert.equal(first.status(), 200);
  assert.equal(first.headers()['x-robots-tag'], undefined);
  assert.equal(await bot.locator('meta[name=robots]').count(), 0);
  assert.equal(await bot.locator('h1:visible').count(), 1);
  for (const word of ['사주', '지우', '콩이', '절기']) assert.ok((await bot.innerText('#home')).includes(word), word);
  const home = await bot.getAttribute('link[rel=canonical]', 'href');
  assert.equal(await bot.getAttribute('meta[property="og:url"]', 'content'), home);
  assert.equal(await bot.getAttribute('meta[property="og:image"]', 'content'), home + 'img/og.jpg');
  assert.equal(JSON.parse(await bot.textContent('script[type="application/ld+json"]')).url, home);
  assert.match(await (await fetch(url + 'robots.txt')).text(), new RegExp(`Allow: /\\n[^]*Sitemap: ${home}sitemap.xml`));
  assert.ok((await (await fetch(url + 'sitemap.xml')).text()).includes(`<loc>${home}</loc>`));
  assert.equal((await fetch(url + 'img/og.jpg')).status, 200);
  // 고민별 소개 페이지: 글이 보이고, 주소가 맞고, 링크가 살아 있고, 단추가 그 고민의 풀이로 이어지는지 본다
  const map = await (await fetch(url + 'sitemap.xml')).text();
  const texts = [];
  const phone = await (await browser.newContext({ viewport: { width: 360, height: 740 }, reducedMotion: 'reduce' })).newPage();
  for (const p of PAGES) {
    await bot.goto(url + p.slug);
    assert.equal(await bot.getAttribute('link[rel=canonical]', 'href'), home + p.slug);
    assert.ok(map.includes(`<loc>${home}${p.slug}</loc>`), '사이트맵');
    assert.equal(await bot.locator('h1').count(), 1);
    texts.push([await bot.title(), await bot.getAttribute('meta[name=description]', 'content')]);
    for (const [a, b] of [...p.list, ...p.faq]) assert.ok((await bot.innerText('main')).includes(b), a);
    assert.match(await bot.innerText('footer'), /사업자등록번호/);
    for (const link of await bot.locator('a[href^="/"]').evaluateAll((x) => x.map((a) => a.getAttribute('href')))) assert.equal((await fetch(new URL(link, url))).status, 200, link);
    await phone.goto(url + p.slug);
    assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '가로 넘침');
    if (shots) { await phone.screenshot({ path: `${shots}/360-page-${p.slug}.png`, fullPage: true }); }
    await phone.click('.hero .go');
    await phone.waitForSelector('#talk h1');
    assert.equal(await phone.innerText('#talk h1'), await phone.evaluate((t) => TOPICS[t].greet, p.topic));
  }
  assert.equal(new Set(texts.flat()).size, PAGES.length * 2, '제목과 설명은 페이지마다 달라야 한다');
  await phone.goto('about:blank'); await phone.goto(url + '#match');
  assert.ok(await phone.isVisible('#home'), '쉬는 고민은 주소로도 열리지 않는다');
  console.log('검색 노출 통과', home, PAGES.map((p) => p.slug).join(' '));

  // 방문 통계: 실제 주소처럼 열어 보안 정책이 구글 주소를 허용하는지, 이름과 생년월일이 섞이지 않는지 본다. 구글로는 아무것도 보내지 않는다
  const page = await (await browser.newContext({ locale: 'ko-KR', reducedMotion: 'reduce' })).newPage();
  const sent = [], blocked = [];
  page.on('console', (m) => { if (/Content Security Policy/.test(m.text())) blocked.push(m.text()); });
  await page.route(/google-analytics\.com|googletagmanager\.com/, (r) => {
    sent.push(r.request().url());
    return r.request().url().includes('/gtag/js') ? r.fulfill({ contentType: 'text/javascript', body: "fetch('https://region1.google-analytics.com/g/collect',{method:'POST',mode:'no-cors'})" }) : r.fulfill({ status: 204 });
  });
  await page.goto(url.replace('localhost', 'character.test'));
  await page.click('[data-go=topic]'); await page.click('#talk [data-topic=love]'); await page.click('#talk .go');
  await page.fill('#name', '민지'); await page.fill('#birth', '19920418'); await page.fill('#time', '14:20');
  await page.click('form .go'); await page.click('#talk .go');
  await page.evaluate(() => document.querySelector('#result a.go').addEventListener('click', (e) => e.preventDefault()));
  await page.click('#result a.go');
  const layer = await page.evaluate(() => JSON.stringify(dataLayer.map((x) => [...x])));
  for (const name of ['topic_select', 'reading_done', 'buy_click']) assert.match(layer, new RegExp(name));
  assert.doesNotMatch(layer + page.url(), /민지|1992|0418|14:20/, '통계에 개인정보');
  assert.deepEqual(blocked, []);
  assert.equal(sent.length, 2, '구글 통계 주소');
  console.log('방문 통계 통과');
} finally { await browser.close(); server.close(); }
