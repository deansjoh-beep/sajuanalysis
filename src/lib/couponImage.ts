/** 무료 쿠폰 이미지 — 사용방법이 적힌 바탕 그림(public/coupon)의 빈칸에 쿠폰 번호만 그려 PNG 파일로 만든다. */
import { freeCouponPrefix } from './freeCoupon';

/** FREE 는 신년 퀴즈 축하 문구가 있는 그림, OJH 는 문구가 없는 그림 */
const TEMPLATE = { FREE: '/coupon/free-diary2027.png', OJH: '/coupon/free-diary2027-gift.png' } as const;

export async function makeCouponImage(code: string): Promise<File> {
  const img = new Image();
  img.src = TEMPLATE[freeCouponPrefix(code)];
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('이 브라우저에서는 쿠폰 이미지를 만들 수 없습니다.');
  ctx.drawImage(img, 0, 0);
  ctx.fillStyle = '#2A2238';
  ctx.font = '800 96px Pretendard, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText([...code].join('\u200a'), canvas.width / 2, 832);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('쿠폰 이미지를 만들지 못했습니다.');
  return new File([blob], `유아이_무료쿠폰_${code}.png`, { type: 'image/png' });
}
