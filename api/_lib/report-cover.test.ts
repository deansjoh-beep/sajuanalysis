import { describe, expect, it } from 'vitest';
import { loadReportCover } from './report-cover';

const list = (approved: boolean) => JSON.stringify({ items: [{ day: '甲子', approved, idiom: { text: '春華秋實', ko: '춘화추실', mean: '뜻', source: '확인 전 출처' } }] });
const reader = (approved: boolean, seen: string[] = []) => async (p: string) => {
  seen.push(p);
  return Buffer.from(p.endsWith('.json') ? list(approved) : p);
};

describe('loadReportCover', () => {
  it('일주 한 장만 읽어 data URI 로 돌려주고 출처는 내보내지 않는다', async () => {
    const seen: string[] = [];
    const art = await loadReportCover('甲子', reader(true, seen));
    expect(seen).toEqual(['covers/covers-2027.json', 'covers/2027/甲子.jpg', 'covers/seals/甲子.png']);
    expect(art?.image).toMatch(/^data:image\/jpeg;base64,/);
    expect(art?.idiom).toEqual({ text: '春華秋實', ko: '춘화추실', mean: '뜻' });
  });
  it('미승인·목록에 없는 일주·이상한 값은 null', async () => {
    expect(await loadReportCover('甲子', reader(false))).toBeNull();
    expect(await loadReportCover('乙丑', reader(true))).toBeNull();
    const seen: string[] = [];
    expect(await loadReportCover('../x', reader(true, seen))).toBeNull();
    expect(seen).toEqual([]);
  });
});
