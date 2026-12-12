import { beforeEach, describe, expect, it, vi } from 'vitest';
const muse = vi.hoisted(() => vi.fn());
const paid = vi.hoisted(() => vi.fn());
vi.mock('../image/museWebImageGenerator.js', () => ({ generateWithMuseWebImage: muse }));
vi.mock('../image/nanoBananaProGenerator.js', async original => ({ ...(await original<typeof import('../image/nanoBananaProGenerator.js')>()), generateWithNanoBananaPro: paid }));
import { generateImages } from '../imageGenerator.js';
import type { GenerateImagesOptions } from '../image/types.js';

const options: GenerateImagesOptions = {
  provider: 'muse-web-image', postTitle: '책상 정리', imageFallbackPolicy: 'guarantee',
  items: [{ heading: '작은 공간', prompt: '창가의 정리된 원목 책상', isThumbnail: false }],
};
beforeEach(() => { muse.mockReset(); paid.mockReset(); });

describe('generateImages Muse dispatch', () => {
  it('uses only the Muse web bridge and keeps AI provenance in the result', async () => {
    muse.mockResolvedValue([{ heading: '작은 공간', provider: 'muse-web-image', filePath: '/images/muse.png', previewDataUrl: 'data:image/png;base64,AA' }]);
    const images = await generateImages(options);
    expect(muse).toHaveBeenCalledTimes(1);
    expect(images[0]).toMatchObject({ provider: 'muse-web-image', actualProvider: 'muse-web-image', requestedProvider: 'muse-web-image', fallbackUsed: false });
    expect(paid).not.toHaveBeenCalled();
  });

  it('propagates Muse failure even under guarantee mode, without paid fallback', async () => {
    muse.mockRejectedValue(new Error('[MUSE_NOT_CONNECTED] Muse 연결을 확인해 주세요.'));
    await expect(generateImages(options)).rejects.toThrow('[MUSE_NOT_CONNECTED]');
    expect(muse).toHaveBeenCalledTimes(1);
    expect(paid).not.toHaveBeenCalled();
  });

  it('marks unexpected generation errors terminal without leaking raw detail', async () => {
    muse.mockRejectedValue(new Error('filesystem failed at private/path.png'));
    const error = await generateImages(options).catch(error => error as Error);
    expect((error as Error).message).toContain('[MUSE_RESULT_FAILED]');
    expect((error as Error).message).not.toContain('private/path');
    expect(muse).toHaveBeenCalledTimes(1);
    expect(paid).not.toHaveBeenCalled();
  });

  it('rejects top-level reference photos before reaching any provider', async () => {
    await expect(generateImages({ ...options, referenceImagePath: '/images/product.jpg' })).rejects.toThrow('참고 사진');
    expect(muse).not.toHaveBeenCalled();
    expect(paid).not.toHaveBeenCalled();
  });
});
