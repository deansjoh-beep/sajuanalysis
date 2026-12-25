/**
 * 운세 다이어리·운세 캘린더 안내 메일 3종(HANDOFF_PHASE2 6절 문구, 9절: 캘린더는 "다이어리" → "운세 캘린더") — Resend, 보내는 이름 '유아이'.
 *
 * - 사주 코드는 링크의 #fragment 로만 넣는다(서버 로그·Referer 에 남지 않게). PDF 파일 URL 은 메일에 넣지 않는다.
 * - 한 사람이 두 상품을 같이 샀으면 도착 메일을 한 통으로 합친다(items 2개 이상).
 * - 절대 throw 하지 않는다. 로그에 주소를 남기지 않는다.
 */
import { FORTUNE_PRODUCTS, type FortuneKind } from '../../../src/lib/diary/products.js';

export type DiaryMailKind = 'received' | 'infoRequest' | 'delivered';

export interface DiaryMailParams {
  name: string;
  code: string;
  siteUrl: string;
  /** 접수·입력 요청 메일의 상품 — 없으면 다이어리 */
  product?: FortuneKind;
  /** 도착 메일에 담을 상품들(같은 사람이 같은 밤에 받는 것) — 없으면 [{product, code}] */
  items?: Array<{ product: FortuneKind; code: string }>;
}

export function diaryCodeLink(siteUrl: string, code: string): string {
  return `${siteUrl.replace(/\/+$/, '')}/?tab=lookup#code=${encodeURIComponent(code)}`;
}

export function diaryInfoLink(siteUrl: string, code: string, product: FortuneKind = 'PDF'): string {
  return `${siteUrl.replace(/\/+$/, '')}${FORTUNE_PRODUCTS[product].path}#info=${encodeURIComponent(code)}`;
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** 받침이 있으면 '과', 없으면 '와' */
const wa = (word: string) => {
  const c = word.charCodeAt(word.length - 1);
  return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 !== 0 ? '과' : '와';
};

export function buildDiaryMail(kind: DiaryMailKind, p: DiaryMailParams): { subject: string; lines: string[]; link: string } {
  const codeLink = diaryCodeLink(p.siteUrl, p.code);
  const product = FORTUNE_PRODUCTS[p.product ?? 'PDF'];
  const noun = product.noun;
  switch (kind) {
    case 'received':
      return {
        subject: `[유아이] ${product.name} 주문이 접수됐어요`,
        lines: [
          `${p.name}님, 주문해 주셔서 감사해요.`,
          ...(product.kind === 'PDF' ? ['2027 신년운세, 운세 다이어리, 운세 캘린더를 PDF로 함께 보내 드려요.'] : []),
          `오늘 밤 9시에 ${noun}를 만들기 시작해서, 내일 아침까지 받으실 수 있게 보내 드릴게요.`,
          `진행 상황은 사주 코드 페이지에서 볼 수 있어요: ${codeLink}`,
        ],
        link: codeLink,
      };
    case 'infoRequest': {
      const infoLink = diaryInfoLink(p.siteUrl, p.code, product.kind);
      return {
        subject: `[유아이] ${noun}를 만들려면 태어난 정보가 필요해요`,
        lines: [
          `${p.name}님, ${noun}를 만들려면 태어난 날짜와 시각이 필요해요.`,
          `아래 링크에서 입력해 주시면 그날 밤에 바로 만들어 드릴게요: ${infoLink}`,
        ],
        link: infoLink,
      };
    }
    case 'delivered': {
      const items = p.items?.length ? p.items : [{ product: product.kind, code: p.code }];
      const kinds = [...new Set(items.map((i) => i.product))];
      if (items.length === 1 && kinds[0] === 'PDF') {
        return {
          subject: `[유아이] ${p.name}님의 2027 운세 다이어리가 도착했어요`,
          lines: [
            `${p.name}님의 2027 신년운세, 운세 다이어리, 운세 캘린더가 완성됐어요.`,
            `아래 링크에서 신년운세 1개, 다이어리 다섯 권, 운세 캘린더 1개를 내려받으실 수 있어요: ${codeLink}`,
            '신년운세는 A4 세로, 다이어리는 A5 양면, 운세 캘린더는 A4 가로로 인쇄하면 돼요. 파일은 90일 동안 보관돼요.',
          ],
          link: codeLink,
        };
      }
      if (items.length === 1 && kinds[0] === 'CAL') {
        return {
          subject: `[유아이] ${p.name}님의 2027 운세 캘린더가 도착했어요`,
          lines: [
            `${p.name}님의 2027 운세 캘린더가 완성됐어요.`,
            `아래 링크에서 운세 캘린더를 내려받으실 수 있어요: ${codeLink}`,
            'A4 가로로 인쇄하면 돼요. 파일은 90일 동안 보관돼요.',
          ],
          link: codeLink,
        };
      }
      // 여러 상품(또는 같은 상품 여러 건)을 한 통으로
      const names = kinds.map((k) => FORTUNE_PRODUCTS[k].noun);
      const joined = names.length === 2 ? `${names[0]}${wa(names[0])} ${names[1]}` : names[0];
      const lineOf = (i: { product: FortuneKind; code: string }) =>
        i.product === 'PDF'
          ? `다이어리 묶음(신년운세, 다이어리 다섯 권, 운세 캘린더): ${diaryCodeLink(p.siteUrl, i.code)}`
          : `운세 캘린더: ${diaryCodeLink(p.siteUrl, i.code)}`;
      const printLine =
        kinds.includes('PDF')
          ? '신년운세는 A4 세로, 다이어리는 A5 양면, 운세 캘린더는 A4 가로로 인쇄하면 돼요. 파일은 90일 동안 보관돼요.'
          : 'A4 가로로 인쇄하면 돼요. 파일은 90일 동안 보관돼요.';
      return {
        subject: `[유아이] ${p.name}님의 2027 운세 ${joined.replace(/^운세 /, '')}가 도착했어요`,
        lines: [`${p.name}님의 2027 운세 ${joined.replace(/^운세 /, '')}가 완성됐어요.`, '아래 링크에서 내려받으실 수 있어요.', ...items.map(lineOf), printLine],
        link: diaryCodeLink(p.siteUrl, items[0].code),
      };
    }
  }
}

function fromAddress(): string | null {
  const raw = (process.env.FROM_EMAIL || '').trim();
  if (!raw) return null;
  const m = /<([^>]+)>/.exec(raw);
  return `유아이 <${m ? m[1] : raw}>`;
}

export function isDiaryMailConfigured(): boolean {
  return Boolean((process.env.RESEND_API_KEY || '').trim() && fromAddress());
}

export async function sendDiaryMail(kind: DiaryMailKind, to: string, p: DiaryMailParams): Promise<boolean> {
  if (!to || !isDiaryMailConfigured()) {
    if (to) console.warn('[diary-email] RESEND_API_KEY/FROM_EMAIL 미설정 — 메일 생략');
    return false;
  }
  const { subject, lines } = buildDiaryMail(kind, p);
  const text = lines.join('\n');
  const html = `<div style="font-family:-apple-system,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#1f1f1f">${lines
    .map((l) => {
      const linked = esc(l).replace(/(https?:\/\/\S+)/g, '<a href="$1" style="color:#1f1f1f">$1</a>');
      return `<p style="font-size:14px;line-height:1.7;margin:0 0 12px">${linked}</p>`;
    })
    .join('')}</div>`;
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY!.trim()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: fromAddress(), to: [to], subject, text, html }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      console.error(`[diary-email] ${kind} Resend 실패 status=${res.status}`);
      return false;
    }
    return true;
  } catch (error) {
    console.error(`[diary-email] ${kind} 호출 오류:`, error instanceof Error ? error.name : 'unknown');
    return false;
  }
}
