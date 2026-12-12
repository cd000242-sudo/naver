import { describe, expect, it, vi, afterEach } from 'vitest';
import { resolveTextModelProfile, isAgentTextProvider } from '../runtime/modelRegistry.js';
import { getImageEngineSpec } from '../runtime/imageEngineCatalog.js';
import { assertProvider, type GeneratedImage } from '../image/types.js';
import { isAiGeneratedImage } from '../automation/imageProvenance.js';
import { generateWithMuseWebImage, type MuseImageRuntime } from '../image/museWebImageGenerator.js';
const bridgeImage = vi.hoisted(() => vi.fn());
const saveImage = vi.hoisted(() => vi.fn());
vi.mock('../museWeb/index.js', () => ({ generateMuseWebImage: bridgeImage }));
vi.mock('../image/imageUtils.js', () => ({ writeImageFile: saveImage }));

const images = [{ heading: '첫 소제목', prompt: '밝은 원목 책상', isThumbnail: true }, { heading: '두 번째', prompt: '작은 화분' }];
const bytes = Buffer.from('validated-image');
function runtime(): MuseImageRuntime {
  return {
    generate: vi.fn(async () => ({ bytes, mimeType: 'image/png' })),
    save: vi.fn(async (_bytes, _mime, item) => ({ heading: item.heading, provider: 'muse-web-image', filePath: `/images/${item.heading}.png`, previewDataUrl: 'data:image/png;base64,AA' })),
  };
}
afterEach(() => vi.useRealTimers());

describe('Muse consumer web provider registration', () => {
  it('keeps the selected web engine distinct from API and Code CLI', () => {
    expect(resolveTextModelProfile('muse-web')).toMatchObject({ vendor: 'web', model: 'muse-web', displayName: 'Muse 웹' });
    expect(isAgentTextProvider('muse-web')).toBe(false);
    expect(() => assertProvider('muse-web-image')).not.toThrow();
    expect(getImageEngineSpec('muse-web-image')).toMatchObject({ label: 'Muse 이미지', model: 'muse-web-image' });
    expect(getImageEngineSpec('muse-web-image')?.freeTierNote).toContain('한도');
    expect(isAiGeneratedImage({ provider: 'muse-web-image' })).toBe(true);
    expect(isAiGeneratedImage({ provider: 'muse-web-image', isCollected: true })).toBe(false);
  });
});

describe('Muse image generation', () => {
  it('generates serially, saves real returned bytes, and preserves heading order and provenance', async () => {
    const run = runtime();
    const progress: GeneratedImage[] = [];
    const result = await generateWithMuseWebImage(images, { postTitle: '책상 정리', postId: 'post-1', onImage: image => progress.push(image) }, run);
    expect(run.generate).toHaveBeenCalledTimes(2);
    expect(run.generate).toHaveBeenNthCalledWith(1, images[0].prompt, expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(run.save).toHaveBeenNthCalledWith(1, bytes, 'image/png', images[0], '책상 정리', 'post-1');
    expect(result.map(image => image.heading)).toEqual(images.map(image => image.heading));
    expect(result.map(image => image.originalIndex)).toEqual([0, 1]);
    expect(result[0].isThumbnail).toBe(true);
    expect(progress).toEqual(result);
  });

  it('does not retry or generate later slots after a quota or connection error', async () => {
    const run = runtime();
    vi.mocked(run.generate).mockRejectedValue(new Error('Muse 사용 한도 소진'));
    await expect(generateWithMuseWebImage(images, {}, run)).rejects.toThrow('[MUSE_GENERATION_FAILED]');
    expect(run.generate).toHaveBeenCalledTimes(1);
    expect(run.save).not.toHaveBeenCalled();
  });

  it('never submits when already stopped', async () => {
    const run = runtime();
    await expect(generateWithMuseWebImage(images, { stopCheck: () => true }, run)).rejects.toThrow('[MUSE_CANCELLED]');
    expect(run.generate).not.toHaveBeenCalled();
  });

  it('rejects reference photos before any generation instead of ignoring them', async () => {
    const run = runtime();
    await expect(generateWithMuseWebImage([{ ...images[0], referenceImageUrl: 'https://example.com/product.jpg' }], {}, run)).rejects.toThrow('[MUSE_UNSUPPORTED_REFERENCE]');
    expect(run.generate).not.toHaveBeenCalled();
  });

  it('aborts the active bridge request when the user stops and never saves a cancelled result', async () => {
    vi.useFakeTimers();
    const run = runtime();
    let stopped = false;
    vi.mocked(run.generate).mockImplementation(async (_prompt, options) => new Promise((_resolve, reject) => {
      options.signal.addEventListener('abort', () => reject(new Error('중지')), { once: true });
    }));
    const promise = generateWithMuseWebImage(images, { stopCheck: () => stopped }, run);
    const assertion = expect(promise).rejects.toThrow('[MUSE_CANCELLED]');
    stopped = true;
    await vi.advanceTimersByTimeAsync(500);
    await assertion;
    expect(run.save).not.toHaveBeenCalled();
    expect(run.generate).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('checks cancellation again after the provider returns', async () => {
    const run = runtime();
    let stopped = false;
    vi.mocked(run.generate).mockImplementation(async () => { stopped = true; return { bytes, mimeType: 'image/png' }; });
    await expect(generateWithMuseWebImage(images, { stopCheck: () => stopped }, run)).rejects.toThrow('중지');
    expect(run.save).not.toHaveBeenCalled();
  });

  it('the default adapter stores bridge bytes with the correct MIME extension and local preview', async () => {
    bridgeImage.mockResolvedValue({ bytes, mimeType: 'image/jpeg' });
    saveImage.mockResolvedValue({ filePath: '/blob/image.jpg', savedToLocal: '/article/image.jpg', previewDataUrl: 'data:image/jpeg;base64,AA', width: 800, height: 800 });
    const result = await generateWithMuseWebImage([images[0]], { postTitle: '책상', postId: 'post-2' });
    expect(saveImage).toHaveBeenCalledWith(bytes, 'jpg', images[0].heading, '책상', 'post-2');
    expect(result[0]).toMatchObject({ filePath: '/article/image.jpg', provider: 'muse-web-image', width: 800, height: 800 });
  });

  it('the default adapter rejects non-image MIME data', async () => {
    bridgeImage.mockResolvedValue({ bytes, mimeType: 'text/html' });
    saveImage.mockClear();
    await expect(generateWithMuseWebImage([images[0]])).rejects.toThrow('[MUSE_INVALID_RESULT]');
    expect(saveImage).not.toHaveBeenCalled();
  });

  it('preserves terminal bridge failures without changing their code or resending', async () => {
    const run = runtime();
    const error = new Error('[MUSE_TIMEOUT] 이미 보낸 작업의 결과를 확인해 주세요.');
    vi.mocked(run.generate).mockRejectedValue(error);
    await expect(generateWithMuseWebImage(images, {}, run)).rejects.toBe(error);
    expect(run.generate).toHaveBeenCalledTimes(1);
  });

  it('marks a post-generation storage failure terminal and never exposes filesystem details', async () => {
    bridgeImage.mockClear().mockResolvedValue({ bytes, mimeType: 'image/png' });
    saveImage.mockRejectedValue(new Error('EACCES secret-path/private-token.png'));
    const error = await generateWithMuseWebImage(images).catch(error => error as Error);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain('[MUSE_RESULT_FAILED]');
    expect((error as Error).message).not.toContain('secret-path');
    expect(bridgeImage).toHaveBeenCalledTimes(1);
  });
});
