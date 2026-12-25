// 저장소 루트에서: node character-site/scripts/build-pages.mjs
// content/pages.mjs 의 글로 고민별 소개 페이지(public/*.html)와 sitemap.xml 을 만든다. 만들어진 파일은 직접 고치지 않는다.
import { readFile, writeFile } from 'node:fs/promises';
import { PAGES, SITE } from '../content/pages.mjs';
const out = (p) => new URL(`../public/${p}`, import.meta.url);
// 사업자 정보와 약관 링크는 첫 화면의 것을 그대로 쓴다
const home = (await readFile(out('index.html'), 'utf8')).replaceAll('\r\n', '\n');
const footer = home.match(/<footer>[^]*?<\/footer>/)[0];
const fonts = home.match(/<link rel="stylesheet" href="https:\/\/fonts[^>]*>/)[0];

const page = (p) => `<!DOCTYPE html>
<!-- scripts/build-pages.mjs 가 만든 파일. 글은 content/pages.mjs 에서 고친다 -->
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${p.title} | 유아이 사주</title>
<meta name="description" content="${p.desc}">
<link rel="canonical" href="${SITE}${p.slug}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="유아이 사주">
<meta property="og:url" content="${SITE}${p.slug}">
<meta property="og:title" content="${p.title}">
<meta property="og:description" content="${p.desc}">
<meta property="og:image" content="${SITE}img/og.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:locale" content="ko_KR">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#1C0F0C">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/img/icon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="/img/icon-180.png">
<script src="/ga.js"></script>
${fonts}
<link rel="stylesheet" href="/page.css">
</head>
<body>
<header class="hero">
<img src="/img/${p.img}.jpg" width="780" height="1688" alt="${p.alt}">
<a class="logo" href="/">유아이 사주</a>
<div class="say"><p class="who">${p.who}</p><h1>${p.h1}</h1><p class="lead">${p.lead}</p>
<a class="go" href="/#${p.topic}">${p.cta}</a><small>등장인물은 AI로 만들었습니다</small></div>
</header>
<main>
<section><h2>${p.what[0]}</h2>${p.what.slice(1).map((x) => `<p>${x}</p>`).join('')}</section>
<section><h2>${p.listTitle}</h2><dl>${p.list.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl></section>
<section><h2>${p.todo[0]}</h2><p>${p.todo[1]}</p><a class="go" href="/#${p.topic}">${p.cta}</a></section>
<section><h2>자주 묻는 질문</h2><dl>${p.faq.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl></section>
<nav aria-label="다른 고민"><h2>다른 고민도 있으신가요?</h2><ul>${PAGES.filter((x) => x !== p).map((x) => `<li><a href="/${x.slug}">${x.name}</a></li>`).join('')}</ul></nav>
<p class="note">사주는 나를 돌아보는 참고 자료입니다. 건강, 법률, 투자 결정은 전문가와 상의하세요.</p>
</main>
${footer}
</body>
</html>
`;
for (const p of PAGES) await writeFile(out(`${p.slug}.html`), page(p));
await writeFile(out('sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${['', ...PAGES.map((p) => p.slug)].map((s) => `  <url><loc>${SITE}${s}</loc></url>`).join('\n')}
</urlset>
`);
console.log(`소개 페이지 ${PAGES.length}개와 사이트맵 생성 완료`);
