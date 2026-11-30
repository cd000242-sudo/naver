import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GeneratedImage, GenerateImagesOptions } from '../image/types.js';
import { runRealPhotoFirst } from '../main/services/realPhotoFirstRunner.js';
import {
  clearRealPhotoFields, lookupRealPhotoField, markRealPhotoAttempted, realPhotoAttempted, realPhotoNoticeOnce, rememberRealPhotoField,
} from '../main/services/realPhotoFirstRegistry.js';

const items = [
  { heading: '첫째 소제목', prompt: 'p1' },
  { heading: '둘째 소제목', prompt: 'p2' },
  { heading: '셋째 소제목', prompt: 'p3' },
];
const options = { provider: 'codex-image', items, postTitle: '글 제목' } as unknown as GenerateImagesOptions;
const image = (heading: string, provider: string, isThumbnail = false) =>
  ({ heading, provider, filePath: `C:/img/${heading}.jpg`, isThumbnail } as unknown as GeneratedImage);

describe('runRealPhotoFirst', () => {
  it('collects real photos for the headings first and asks the chosen AI engine only for the rest', async () => {
    const collect = vi.fn(async () => [image('첫째 소제목', 'collected'), image('셋째 소제목', 'collected')]);
    const generate = vi.fn(async (opts: GenerateImagesOptions) => opts.items.map(item => image(item.heading, 'codex-image')));
    const log = vi.fn();
    const result = await runRealPhotoFirst(options, { collect, generate, log });

    expect(collect).toHaveBeenCalledTimes(1);
    expect((collect.mock.calls[0] as unknown as [GenerateImagesOptions])[0]).toMatchObject({ provider: 'collect-photos' });
    expect((generate.mock.calls[0] as unknown as [GenerateImagesOptions])[0].items.map(item => item.heading)).toEqual(['둘째 소제목']);
    expect(result.images.map(img => `${img.heading}:${img.provider}`)).toEqual([
      '첫째 소제목:collected', '둘째 소제목:codex-image', '셋째 소제목:collected',
    ]);
    expect(result.attemptedHeadings).toEqual(['첫째 소제목', '둘째 소제목', '셋째 소제목']);
    expect(log).toHaveBeenCalledWith('📷 실사진 먼저(이슈 · 연예 · 스포츠): 3칸 중 2칸 채움, 나머지 AI');
  });

  it('a collection failure or zero photos leaves every slot to AI — the post still goes out', async () => {
    const generate = vi.fn(async (opts: GenerateImagesOptions) => opts.items.map(item => image(item.heading, 'codex-image')));
    const failed = await runRealPhotoFirst(options, { collect: async () => { throw new Error('사진 검사 엔진 한도'); }, generate, log: vi.fn() });
    expect(failed.images).toHaveLength(3);
    const empty = await runRealPhotoFirst(options, { collect: async () => [], generate, log: vi.fn() });
    expect(empty.images.every(img => img.provider === 'codex-image')).toBe(true);
  });

  it('a cancel during collection stops the run instead of drawing with AI', async () => {
    const cancel = Object.assign(new Error('PUBLISH_CANCELLED'), {});
    const generate = vi.fn(async () => []);
    await expect(runRealPhotoFirst(options, { collect: async () => { throw cancel; }, generate, log: vi.fn() })).rejects.toBe(cancel);
    expect(generate).not.toHaveBeenCalled();
  });

  it('keeps the thumbnail with the AI engine and skips headings already tried for this post', async () => {
    const withThumb = { ...options, items: [{ heading: '글 제목', prompt: 't', isThumbnail: true }, ...items] } as unknown as GenerateImagesOptions;
    const collect = vi.fn(async (opts: GenerateImagesOptions) => opts.items.map(item => image(item.heading, 'collected')));
    const generate = vi.fn(async (opts: GenerateImagesOptions) => opts.items.map(item => image(item.heading, 'codex-image', item.isThumbnail === true)));
    const result = await runRealPhotoFirst(withThumb, { collect, generate, log: vi.fn() }, new Set(['둘째 소제목']));
    expect((collect.mock.calls[0] as unknown as [GenerateImagesOptions])[0].items.map(item => item.heading)).toEqual(['첫째 소제목', '셋째 소제목']);
    expect((generate.mock.calls[0] as unknown as [GenerateImagesOptions])[0].items.map(item => item.heading)).toEqual(['글 제목', '둘째 소제목']);
    expect(result.images[0]).toMatchObject({ heading: '글 제목', isThumbnail: true });
  });

  it('with nothing to collect it is a plain engine call', async () => {
    const thumbOnly = { ...options, items: [{ heading: '글 제목', prompt: 't', isThumbnail: true }] } as unknown as GenerateImagesOptions;
    const collect = vi.fn(async () => []);
    const generate = vi.fn(async () => [image('글 제목', 'codex-image', true)]);
    await runRealPhotoFirst(thumbOnly, { collect, generate, log: vi.fn() });
    expect(collect).not.toHaveBeenCalled();
    expect(generate).toHaveBeenCalledWith(thumbOnly, undefined);
  });

  it('reports live previews at each slot of the original request', async () => {
    const onImage = vi.fn();
    await runRealPhotoFirst(options, {
      collect: async () => [image('셋째 소제목', 'collected')],
      generate: async (opts, cb) => opts.items.map((item, index) => { const made = image(item.heading, 'codex-image'); cb?.(made, index, opts.items.length); return made; }),
      log: vi.fn(), onImage,
    });
    expect(onImage.mock.calls.map(call => [call[0].heading, call[1], call[2]])).toEqual([
      ['셋째 소제목', 2, 3], ['첫째 소제목', 0, 3], ['둘째 소제목', 1, 3],
    ]);
  });
});

describe('realPhotoFirstRegistry', () => {
  beforeEach(() => clearRealPhotoFields());

  it('finds the field of a generated post by its title or by one of its headings', () => {
    const key = rememberRealPhotoField({ title: '배우 A 복귀', headings: ['복귀 무대', '팬 반응'], field: 'entertainment' });
    expect(lookupRealPhotoField({ title: ' 배우 A  복귀 ', headings: [] })).toEqual({ key, field: 'entertainment' });
    expect(lookupRealPhotoField({ title: '바뀐 제목', headings: ['팬 반응'] })).toEqual({ key, field: 'entertainment' });
    expect(lookupRealPhotoField({ title: '모르는 글', headings: ['다른 소제목'] })).toBeUndefined();
  });

  it('the newest post with the same title wins, including a post outside the fields', () => {
    rememberRealPhotoField({ title: '같은 제목', headings: ['가'], field: 'sports' });
    const key = rememberRealPhotoField({ title: '같은 제목', headings: ['나'], field: null });
    expect(lookupRealPhotoField({ title: '같은 제목', headings: [] })).toEqual({ key, field: null });
  });

  it('remembers tried headings and gives a notice once per post', () => {
    const key = rememberRealPhotoField({ title: '글', headings: ['가', '나'], field: 'issue' });
    markRealPhotoAttempted(key, ['가']);
    markRealPhotoAttempted(key, ['나']);
    expect([...realPhotoAttempted(key)].sort()).toEqual(['가', '나']);
    expect(realPhotoNoticeOnce(key)).toBe(true);
    expect(realPhotoNoticeOnce(key)).toBe(false);
  });

  it('keeps a bounded number of posts', () => {
    for (let i = 0; i < 60; i++) rememberRealPhotoField({ title: `글 ${i}`, headings: [`소제목 ${i}`], field: 'issue' });
    expect(lookupRealPhotoField({ title: '글 0', headings: [] })).toBeUndefined();
    expect(lookupRealPhotoField({ title: '글 59', headings: [] })?.field).toBe('issue');
  });
});
