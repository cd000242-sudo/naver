/**
 * [2026-12-28 사장님] "사진 수집하기는 이미지관리탭에서 AI 자동 수집 버튼이랑 똑같은 거야": 찾는 일은 이미 같았고, 넣는 장수와 보여 주는
 * 화면이 달랐다. 버튼처럼 한 소제목에 고른 사진을 모두 넣고, 찾는 동안 진행 창에 사진이 보인다. 인터넷 없이 돈다.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { collectJobRun } from '../image/fullAuto/collectPhotosJob';
import { buildFullAutoImageSlots, reconcileFullAutoSlotsWithImages } from '../image/fullAuto/fullAutoImageSlots';
import { evaluateFullAutoImageReadiness, verifyFullAutoHeadingMapping } from '../image/fullAuto/fullAutoPublishDecision';
import { generateCollectedPhotos, type CollectPhotosRuntime } from '../main/services/collectPhotosEngine';
import { collectDailyImages, type DailyCollectDeps } from '../main/services/dailyImageCollect';
import { buildImageCollectConsent } from '../runtime/collectPhotosPolicy';

const slot = (heading: string, isThumbnail = false) => ({ heading, prompt: 'p', englishPrompt: 'p', isThumbnail, imageRatio: '1:1' });
const at = (n: number) => `https://a.example/${n}.jpg`;

describe('한 소제목에 고른 사진을 모두 넣는다', () => {
  const run = async (placeAll: boolean) => {
    let hash = 0xffffn;
    const deps = {
      collect: async () => ({ images: { 제목: [at(0)], 올림머리: [at(1), at(2)], 마이크: [at(3)] }, candidates: { 올림머리: [9].map((n) => ({ url: at(n), sourceName: 'naver', query: 'q' })) } }),
      fetch: async () => ({ buffer: Buffer.from('x'), dhash: (hash <<= 16n) }), save: async (_buffer: Buffer, item: { heading: string }) => `C:/${item.heading}.jpg`,
    } as unknown as DailyCollectDeps;
    const photos = await collectDailyImages({ title: '제목', headings: ['올림머리', '마이크'], slots: [slot('제목', true), slot('올림머리'), slot('마이크')], ...(placeAll ? { placeAll } : {}) }, deps);
    return photos.map((photo) => [photo.heading, photo.sourceUrl]);
  };
  it('고른 두 장은 다 들어가고, 후보로 남은 사진은 넣지 않는다', async () => {
    expect(await run(true)).toEqual([['제목', at(0)], ['올림머리', at(1)], ['마이크', at(3)], ['올림머리', at(2)]]);
  });
  it('매일 발행처럼 따로 말하지 않은 곳은 예전대로 한 칸에 한 장이다', async () => {
    expect(await run(false)).toEqual([['제목', at(0)], ['올림머리', at(1)], ['마이크', at(3)]]);
  });
});

describe('발행 순서로 넘기기', () => {
  const items = [{ heading: '제목', isThumbnail: true, originalIndex: 0 }, { heading: '올림머리', isThumbnail: false, originalIndex: 1 }, { heading: '마이크', isThumbnail: false, originalIndex: 2 }];
  const photo = (heading: string, file: string, isThumbnail = false) => ({ heading, isThumbnail, filePath: `C:/${file}.jpg`, provider: 'collected' });
  const run = (images: unknown[], ledger = new Map<string, any>()) => collectJobRun({ items, ledger, ledgerKey: (item) => String(item.heading), request: async () => ({ success: true, images }) })
    .then((all) => ({ ledger, all, short: all.map((image) => [image.originalIndex, image.isThumbnail, image.filePath.slice(3, -4)]) }));
  const found = [photo('제목', 't', true), photo('올림머리', 'a1'), photo('마이크', 'b1'), photo('올림머리', 'a2')];

  it('두 번째 사진도 제 소제목 번호를 달고 바로 뒤에 선다', async () => {
    const { short, all, ledger } = await run(found);
    expect(short).toEqual([[0, true, 't'], [1, false, 'a1'], [1, false, 'a2'], [2, false, 'b1']]);
    expect(all.every((image) => !('morePhotos' in image))).toBe(true);
    // Stopped and taken up again: both photos are still there and nothing is searched twice.
    const request = vi.fn();
    expect(await collectJobRun({ items, ledger, ledgerKey: (item) => String(item.heading), request })).toHaveLength(4);
    expect(request).not.toHaveBeenCalled();
  });
  it('대표 사진을 본문에서 빌려도 남은 사진은 그 소제목에 남는다', async () => {
    expect((await run(found.slice(1))).short).toEqual([[0, true, 'a1'], [1, false, 'a2'], [2, false, 'b1']]);
  });
  it('발행 전 확인을 그대로 통과한다', async () => {
    const policy = { imagesEnabled: true, thumbnail: { enabled: true }, sections: { scope: 'all' } } as never;
    const slots = reconcileFullAutoSlotsWithImages(buildFullAutoImageSlots({ title: '제목', headings: ['올림머리', '마이크'], policy }), (await run(found)).all);
    expect(evaluateFullAutoImageReadiness(slots, policy)).toMatchObject({ status: 'IMAGE_READY', reasons: [] });
    expect(verifyFullAutoHeadingMapping(slots, ['올림머리', '마이크'])).toEqual([]);
  });
});

describe('찾는 동안 사진이 보인다', () => {
  const start = async (whole: boolean) => {
    const preview = vi.fn();
    const buildDeps = vi.fn((context: any) => {
      context.live?.onReference({ imageUrl: 'https://b.example/1.jpg', postUrl: 'https://b.example', blogName: '이웃' }, Buffer.from('x'));
      return {} as DailyCollectDeps;
    });
    const runtime = { loadConsent: async () => buildImageCollectConsent(new Date('2026-12-01T00:00:00Z')), buildDeps, collect: vi.fn(async () => []), readPreview: async () => '', log: vi.fn(), preview } as unknown as CollectPhotosRuntime;
    await generateCollectedPhotos({ provider: 'collect-photos', items: [{ heading: '제목', prompt: 'p', isThumbnail: true }], postTitle: '제목', ...(whole ? { collectWholeArticle: true } : {}) } as never, undefined, runtime);
    return { preview, context: buildDeps.mock.calls[0][0], input: (runtime.collect as any).mock.calls[0][0] };
  };
  it('글 전체를 찾을 때만 진행 창으로 사진을 보내고, 모두 넣으라고 말한다', async () => {
    const whole = await start(true);
    expect(whole.preview).toHaveBeenCalledWith(expect.objectContaining({ preview: expect.objectContaining({ kind: 'reference' }) }));
    expect(whole.input.placeAll).toBe(true);
    const one = await start(false);
    expect(one.preview).not.toHaveBeenCalled();
    expect(one.context.live).toBeUndefined();
    expect(one.input.placeAll).toBeUndefined();
  });
  it('버튼이 쓰는 것과 같은 소식 통로와 같은 사진 줄을 쓴다', () => {
    const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    expect(read('main.ts')).toMatch(/setCollectPhotosPreviewSink\(info => mainWindow\?\.webContents\.send\('issue:collectProgress', info\)\)/);
    const mam = read('renderer/modules/multiAccountManager.ts').replace(/\r\n/g, '\n');
    const job = mam.slice(mam.indexOf('issueCollectGalleryReset();\n'), mam.indexOf('return collected;'));
    expect(job).toMatch(/onIssueCollectProgress\?\.\(\(info\) => \{ if \(info\?\.preview\) issueCollectGalleryShow\(info\.preview\); \}\)/);
    expect(job).toMatch(/\.finally\(\(\) => stopPreviews\?\.\(\)\)/);
  });
});
