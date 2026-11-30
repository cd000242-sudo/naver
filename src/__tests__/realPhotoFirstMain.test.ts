import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GeneratedImage, GenerateImagesOptions } from '../image/types.js';

const collected = vi.hoisted(() => ({ fn: vi.fn() }));
vi.mock('../main/services/collectPhotosEngine.js', () => ({
  generateCollectedPhotos: collected.fn,
  emitCollectPhotosLog: vi.fn(),
}));

import { buildImageCollectConsent } from '../runtime/collectPhotosPolicy.js';
import {
  dailyRealPhotoLine, generateImagesRealPhotoFirst, rememberPostRealPhotoField, resolveDailyRealPhotoMode,
} from '../main/services/realPhotoFirstMain.js';
import { clearRealPhotoFields } from '../main/services/realPhotoFirstRegistry.js';

const consent = buildImageCollectConsent(new Date('2026-12-01T00:00:00Z'));
const items = [{ heading: '복귀 무대', prompt: 'p1' }, { heading: '팬 반응', prompt: 'p2' }];
const options = { provider: 'codex-image', items, postTitle: '배우 A 복귀' } as unknown as GenerateImagesOptions;
const made = (heading: string, provider: string) => ({ heading, provider, filePath: `C:/img/${heading}.jpg` } as unknown as GeneratedImage);

function context(overrides: Record<string, unknown> = {}) {
  return {
    config: { imageCollectConsent: consent },
    passthrough: vi.fn(async () => items.map(item => made(item.heading, 'codex-image'))),
    generate: vi.fn(async (opts: GenerateImagesOptions) => opts.items.map(item => made(item.heading, 'codex-image'))),
    eligible: true, engineChosen: false, log: vi.fn(),
    ...overrides,
  };
}

describe('generateImagesRealPhotoFirst (main glue)', () => {
  beforeEach(() => {
    clearRealPhotoFields();
    collected.fn.mockReset();
    collected.fn.mockImplementation(async () => [made('복귀 무대', 'collected')]);
  });

  it('an entertainment post written in this app takes real photos first, the rest from the engine', async () => {
    rememberPostRealPhotoField({ title: '배우 A 복귀', headings: [{ title: '복귀 무대' }, { title: '팬 반응' }], articleType: 'celebrity' });
    const ctx = context();
    const images = await generateImagesRealPhotoFirst(options, ctx);
    expect(images.map(image => image.provider)).toEqual(['collected', 'codex-image']);
    expect(ctx.passthrough).not.toHaveBeenCalled();
    expect(ctx.log).toHaveBeenCalledWith('📷 실사진 먼저(이슈 · 연예 · 스포츠): 2칸 중 1칸 채움, 나머지 AI');
  });

  it('a retry for the same post does not search again for headings already tried', async () => {
    rememberPostRealPhotoField({ title: '배우 A 복귀', headings: ['복귀 무대', '팬 반응'], articleType: 'celebrity' });
    await generateImagesRealPhotoFirst(options, context());
    const ctx = context();
    await generateImagesRealPhotoFirst({ ...options, items: [items[1]] } as unknown as GenerateImagesOptions, ctx);
    expect(collected.fn).toHaveBeenCalledTimes(1);
    expect(ctx.generate).toHaveBeenCalledTimes(1);
  });

  it('other posts, unknown posts, hand-picked engines and other callers run exactly as before', async () => {
    rememberPostRealPhotoField({ title: '건강 정보', headings: ['식단'], articleType: 'health' });
    for (const [opts, extra] of [
      [{ ...options, postTitle: '건강 정보', items: [{ heading: '식단', prompt: 'p' }] }, {}],
      [{ ...options, postTitle: '처음 보는 글', items: [{ heading: '처음 소제목', prompt: 'p' }] }, {}],
    ] as const) {
      const ctx = context(extra);
      await generateImagesRealPhotoFirst(opts as unknown as GenerateImagesOptions, ctx);
      expect(ctx.passthrough).toHaveBeenCalledTimes(1);
    }
    rememberPostRealPhotoField({ title: '배우 A 복귀', headings: ['복귀 무대'], articleType: 'celebrity' });
    for (const extra of [{ engineChosen: true }, { eligible: false }]) {
      const ctx = context(extra);
      await generateImagesRealPhotoFirst(options, ctx);
      expect(ctx.passthrough).toHaveBeenCalledTimes(1);
    }
    expect(collected.fn).not.toHaveBeenCalled();
  });

  it('without collection consent: no collection, AI as before, one notice per post', async () => {
    rememberPostRealPhotoField({ title: '배우 A 복귀', headings: ['복귀 무대'], articleType: 'celebrity' });
    const ctx = context({ config: {} });
    await generateImagesRealPhotoFirst(options, ctx);
    await generateImagesRealPhotoFirst(options, ctx);
    expect(collected.fn).not.toHaveBeenCalled();
    expect(ctx.passthrough).toHaveBeenCalledTimes(2);
    expect(ctx.log).toHaveBeenCalledTimes(1);
    expect(ctx.log.mock.calls[0][0]).toContain('수집 동의가 없어 AI 이미지로 진행합니다');
  });

  it('a field passed by the caller (main multi-account) is used without a lookup', async () => {
    const ctx = context({ field: 'sports' });
    const images = await generateImagesRealPhotoFirst({ ...options, postTitle: '모르는 제목' } as unknown as GenerateImagesOptions, ctx);
    expect(images[0].provider).toBe('collected');
  });
});

describe('daily helpers', () => {
  it('accepts either the plan consent or the app-wide collect consent', () => {
    const base = { mode: 'ai-first' as const, chosen: false, field: 'issue' as const };
    expect(resolveDailyRealPhotoMode({ ...base, planConsent: true, config: {} }).mode).toBe('collect-first');
    expect(resolveDailyRealPhotoMode({ ...base, planConsent: false, config: { imageCollectConsent: consent } }).mode).toBe('collect-first');
    expect(resolveDailyRealPhotoMode({ ...base, planConsent: false, config: {} })).toMatchObject({ mode: 'ai-first', applied: false });
  });

  it('counts heading slots holding a collected photo', () => {
    const images = [
      { isThumbnail: true, provider: 'collected' }, { provider: 'collected' }, { provider: 'flow' }, { isCollected: true, provider: 'x' },
    ];
    expect(dailyRealPhotoLine(images, 4)).toBe('📷 실사진 먼저(이슈 · 연예 · 스포츠): 4칸 중 2칸 채움, 나머지 AI');
  });
});
