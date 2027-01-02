/**
 * 운세 다이어리·운세 캘린더 안내 메일 3종(HANDOFF_PHASE2 6절 문구, 9절: 캘린더는 "다이어리" → "운세 캘린더") — Resend, 보내는 이름 '유아이'.
 *
 * - 사주 코드는 링크의 #fragment 로만 넣는다(서버 로그·Referer 에 남지 않게). PDF 파일 URL 은 메일에 넣지 않는다.
 * - 한 사람이 두 상품을 같이 샀으면 도착 메일을 한 통으로 합친다(items 2개 이상).
 * - 절대 throw 하지 않는다. 로그에 주소를 남기지 않는다.
 */
import { FORTUNE_PRODUCTS, josa, type FortuneKind } from '../../../src/lib/diary/products.js';
import { DELIVERY_TIME_NOTE } from '../../../src/lib/diary/timing.js';
import { MAIL_SUPPORT_LINE, SUPPORT_EMAIL } from '../../../src/constants/support.js';

export type DiaryMailKind = 'received' | 'infoRequest' | 'delivered';

export interface DiaryMailParams {
  name: string;
  code: string;
  siteUrl: string;
  /** 접수·입력 요청 메일의 상품 — 없으면 다이어리 */
  product?: FortuneKind;
  /** 도착 메일에 담을 상품들(같은 사람이 한 번에 받는 것) — 없으면 [{product, code}] */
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

const CONTENTS: Record<FortuneKind, string> = {
  PDF: '신년운세, 다이어리 다섯 권, 운세캘린더를',
  DRY: '다이어리 다섯 권을',
  CAL: '운세캘린더를',
};
const LINE_LABEL: Record<FortuneKind, string> = {
  PDF: '2027 신년운세 종합 묶음(신년운세, 다이어리 다섯 권, 운세캘린더)',
  DRY: '2027 운세다이어리(다섯 권)',
  CAL: '2027 운세캘린더',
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
          ...(product.kind === 'PDF' ? ['2027 신년운세, 운세다이어리, 운세캘린더를 PDF로 함께 보내 드려요.'] : []),
          `지금 바로 ${josa(noun, '을', '를')} 만들기 시작해요. ${DELIVERY_TIME_NOTE}`,
          `완성되면 메일로도 알려 드리지만, 기다리지 않고 아래 사주 코드 페이지에서 바로 내려받으실 수 있어요: ${codeLink}`,
        ],
        link: codeLink,
      };
    case 'infoRequest': {
      const infoLink = diaryInfoLink(p.siteUrl, p.code, product.kind);
      return {
        subject: `[유아이] ${josa(noun, '을', '를')} 만들려면 태어난 정보가 필요해요`,
        lines: [
          `${p.name}님, ${josa(noun, '을', '를')} 만들려면 태어난 날짜와 시각이 필요해요.`,
          `아래 링크에서 입력해 주시면 바로 만들어 드릴게요: ${infoLink}`,
        ],
        link: infoLink,
      };
    }
    case 'delivered': {
      const items = p.items?.length ? p.items : [{ product: product.kind, code: p.code }];
      const kinds = [...new Set(items.map((i) => i.product))];
      const names = kinds.map((k) => FORTUNE_PRODUCTS[k].name.replace('2027 ', ''));
      const joined = names.length > 1 ? `${josa(names.slice(0, -1).join(', '), '과', '와')} ${names[names.length - 1]}` : names[0];
      const subject = `[유아이] ${p.name}님의 2027 ${josa(joined, '이', '가')} 도착했어요`;
      const firstLine = `${p.name}님의 2027 ${josa(joined, '이', '가')} 완성됐어요.`;
      const has = (...ks: FortuneKind[]) => ks.some((k) => kinds.includes(k));
      const print = [
        ...(has('PDF') ? ['신년운세는 A4 세로'] : []),
        ...(has('PDF', 'DRY') ? ['다이어리는 A5 양면'] : []),
        ...(has('PDF', 'CAL') ? ['운세캘린더는 A4 가로'] : []),
      ].join(', ');
      const printLine = `${print}로 인쇄하면 돼요. 파일은 90일 동안 보관돼요.`.replace('양면로', '양면으로');
      if (items.length === 1) {
        return { subject, lines: [firstLine, `아래 링크에서 ${CONTENTS[kinds[0]]} 내려받으실 수 있어요: ${codeLink}`, printLine], link: codeLink };
      }
      // 여러 상품(또는 같은 상품 여러 건)을 한 통으로
      return {
        subject,
        lines: [firstLine, '아래 링크에서 내려받으실 수 있어요.', ...items.map((i) => `${LINE_LABEL[i.product]}: ${diaryCodeLink(p.siteUrl, i.code)}`), printLine],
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
  const { subject, lines: body } = buildDiaryMail(kind, p);
  return post(kind, to, subject, [...body, MAIL_SUPPORT_LINE]);
}

/** 세 번 실패해 멈춘 주문을 운영자에게 알린다 — 주문ID와 이유만(고객 정보 없음). */
export async function sendOwnerAlert(orderId: string, reason: string): Promise<void> {
  if (!isDiaryMailConfigured()) throw new Error('메일 미설정');
  const sent = await post('ownerAlert', SUPPORT_EMAIL, `[유아이 운영] ${orderId} 제작이 멈췄어요`, [
    `${orderId} 주문을 세 번 만들지 못해 멈췄어요. 고객에게는 '확인이 필요해요'로 보여요.`,
    `이유: ${reason}`,
    "고친 뒤 주문 대장에서 상태를 '접수'로 바꾸면 바로 다시 만들어요.",
  ]);
  if (!sent) throw new Error('발송 실패');
}

async function post(kind: string, to: string, subject: string, lines: string[]): Promise<boolean> {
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
      body: JSON.stringify({ from: fromAddress(), to: [to], reply_to: SUPPORT_EMAIL, subject, text, html }),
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
