/**
 * [2026-12-28] Two blogs carried the same party photo, one with its edges cut off; both went into one post.
 */
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { sharesPanel, type PanelPrint } from '../crawler/issueHarness/candidateFetcher';
import { greyPrint, isCroppedCopy } from '../crawler/issueHarness/croppedCopy';
import { fillFromSeen, fillLastResort } from '../main/services/issueLastResort';
import { applyCreditedFallback, type OverlayOnlyEntry } from '../crawler/issueHarness/creditedFallback';

const W = 600; const H = 840;
/** A picture with a few large shapes; `seed` moves them, `person` is the figure in front of the same backdrop. */
async function picture(seed: number, person = '#111111', personX = 200): Promise<Buffer> {
  const shapes = Array.from({ length: 9 }, (_, i) => `<circle cx="${(seed * 97 + i * 173) % W}" cy="${(seed * 53 + i * 211) % H}" r="${40 + (seed * 31 + i * 47) % 90}" fill="rgb(${(seed * 71 + i * 83) % 255},${(i * 59 + seed) % 255},${(i * 101) % 255})"/>`).join('');
  return sharp(Buffer.from(`<svg width="${W}" height="${H}"><rect width="100%" height="100%" fill="#d8d0c8"/>${shapes}<rect x="${personX}" y="240" width="190" height="560" fill="${person}"/></svg>`)).jpeg().toBuffer();
}
const crop = (image: Buffer, left: number, top: number, width: number, height: number) => sharp(image).extract({ left, top, width, height }).resize({ width: 500 }).jpeg({ quality: 70 }).toBuffer();
async function print(image: Buffer) { const { width = 0, height = 0 } = await sharp(image).metadata(); return greyPrint(image, width, height); }
const panel = async (image: Buffer) => ({ ratio: 1, full: Buffer.alloc(216), horizontal: [], vertical: [], grey: await print(image) }) as PanelPrint;

describe('가장자리만 잘린 같은 사진', () => {
  it('아래나 옆이 잘려도 같은 사진으로 본다 (어느 쪽이 먼저든)', async () => {
    const whole = await picture(3);
    for (const part of [await crop(whole, 0, 0, W, 700), await crop(whole, 60, 40, 480, 700), await crop(whole, 0, 100, 460, 640)]) {
      expect(isCroppedCopy(await print(whole), await print(part))).toBe(true);
      expect(isCroppedCopy(await print(part), await print(whole))).toBe(true);
      expect(sharesPanel(await panel(whole), await panel(part))).toBe(true);
    }
  });

  it('다른 사진, 같은 배경의 다른 순간, 민무늬 화면은 다른 사진이다', async () => {
    const whole = await print(await picture(3));
    expect(isCroppedCopy(whole, await print(await picture(8)))).toBe(false);
    expect(isCroppedCopy(whole, await print(await picture(3, '#f5f5f5', 330)))).toBe(false);
    const flat = await print(await sharp({ create: { width: W, height: H, channels: 3, background: '#202020' } }).jpeg().toBuffer());
    expect(isCroppedCopy(flat, flat)).toBe(false);
    expect(isCroppedCopy(whole, undefined)).toBe(false);
  });

  it('마지막 채우기도 이미 넣은 사진의 잘린 사본을 쓰지 않는다', async () => {
    const whole = await picture(3);
    const entry = (name: string, image: PanelPrint): OverlayOnlyEntry => ({ near: true, evidenceLevel: 'context', relevanceScore: name === 'copy' ? 90 : 60, qualityScore: 80, panelPrint: image,
      candidate: { url: `https://a/${name}.jpg`, pageUrl: 'https://blog.naver.com/a/1', sourceName: 'naver', query: 'q' } });
    const sink = new Map([['마이크', [entry('copy', await panel(await crop(whole, 0, 0, W, 700))), entry('other', await panel(await picture(8)))]]]);
    const filled = fillFromSeen(['마이크'], sink, new Set(), [], true, new Set(), [await panel(whole)]);
    expect(filled.map(item => item.candidate.url)).toEqual(['https://a/other.jpg']);
  });

  it('출처를 달고 먼저 넣은 사진의 사본도 다음 단계가 다시 고르지 않는다', async () => {
    const whole = await picture(3);
    const entry = (name: string, relevanceScore: number, image: PanelPrint): OverlayOnlyEntry => ({ evidenceLevel: 'direct', relevanceScore, qualityScore: 80, panelPrint: image,
      candidate: { url: `https://a/${name}.jpg`, pageUrl: 'https://blog.naver.com/a/1', sourceName: 'naver', query: 'q' } });
    const original = await panel(whole); const copy = await panel(await crop(whole, 0, 0, W, 700));
    const sink = new Map([['올림머리', [entry('original', 88, original), entry('copy', 85, copy)]], ['마이크', [entry('original', 97, original), entry('copy', 96, copy)]]]);
    const nothing = { images: { 올림머리: [], 마이크: [] }, candidates: {}, stats: {} } as never;
    const credited = applyCreditedFallback(nothing, sink, ['올림머리', '마이크']).result;
    // The photo goes to the paragraph it fits best, not to the first one that is empty.
    expect(credited.images).toEqual({ 올림머리: [], 마이크: ['https://a/original.jpg'] });
    const article = { title: '나솔 9기 영숙 돌잔치', headings: [{ title: '올림머리' }, { title: '마이크' }] };
    const plan = { subjectType: 'celebrity', querySets: [] } as never;
    expect(fillLastResort(article, plan, credited, sink, { hashes: [] }, {}).images).toEqual(credited.images);
  });
});
