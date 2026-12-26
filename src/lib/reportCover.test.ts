import { describe, expect, it } from 'vitest';
import type { MyeongsikParams } from './buildMyeongsik';
import { buildReportPdfHtml } from './reportPdf';

const MYEONGSIK: MyeongsikParams = {
  pillars: { year: '丙寅', month: '甲午', day: '甲子', hour: null },
  gender: 'female', daeunsu: 5, daeunDirection: 'forward', birthYear: 1986, timeUnknown: true,
};
const art = { image: 'data:image/jpeg;base64,AAAA', seal: 'data:image/png;base64,BBBB', idiom: { text: '春華秋實', ko: '춘화추실', mean: '봄에 꽃피우고 가을에 열매 맺는다' } };
const build = (product: string, productLabel: string, myeongsik: MyeongsikParams | null = MYEONGSIK) =>
  buildReportPdfHtml({ code: '76-VWME9C', productLabel, myeongsik, sections: [], issuedAt: new Date(2026, 11, 25), cover: { product, art } });

describe('리포트 그림 표지', () => {
  it('신년운세 — 연도·간지·일주·사자성어를 얹고 다음 쪽에 독음과 뜻을 싣는다', () => {
    const h = build('yearly2027', '2027 신년운세 리포트');
    for (const t of [art.image, art.seal, '>신년운세<', '丁未年', '갑자일주', '春華秋實', '춘화추실', art.idiom.mean]) expect(h).toContain(t);
    expect(h.indexOf('class="rc"')).toBeLessThan(h.indexOf('class="cover"'));
    expect(h).toContain('class="manse"');
  });

  it.each([['premium', '인생가이드북'], ['jobCareer', '직업·재물운'], ['loveMarriage', '연애·결혼운'], ['compat', '궁합']])('%s — 해가 없는 상품에는 연도·그해 글귀를 싣지 않는다', (product, title) => {
    const h = build(product, `${title} 리포트`);
    expect(h).toContain(`<div class="rc-title">${title}</div>`);
    expect(h).toContain('갑자일주');
    for (const t of ['丁未年', '春華秋實', '춘화추실']) expect(h).not.toContain(t);
  });

  it('그림이 없는 상품·명식 없는 코드는 예전 글자 표지 그대로', () => {
    for (const h of [build('yearly2026', '2026 일년운세 리포트'), build('premium', '인생가이드북', null)]) {
      expect(h).not.toContain('class="rc"');
      expect(h).not.toContain('@page rc');
    }
  });
});
