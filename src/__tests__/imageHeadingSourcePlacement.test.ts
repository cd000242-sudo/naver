import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyImageToHeading } from '../renderer/modules/imageDisplayGrid';

const setImage = vi.fn();
beforeEach(() => {
  setImage.mockReset();
  vi.stubGlobal('window', { currentStructuredContent: { headings: [] } });
  vi.stubGlobal('appendLog', vi.fn());
  vi.stubGlobal('alert', vi.fn());
  vi.stubGlobal('ImageManager', { setImage, getAllImages: () => [] });
  vi.stubGlobal('syncGlobalImagesFromImageManager', vi.fn());
  vi.stubGlobal('updateUnifiedImagePreview', vi.fn());
});
afterEach(() => vi.unstubAllGlobals());

describe('image reassignment source preservation', () => {
  it('keeps photo credit and collection provenance while honoring the newly selected heading', async () => {
    const image = Object.freeze({
      heading: '이전 소제목', headingIndex: 4, isThumbnail: true, originalIndex: 99,
      filePath: 'C:/photos/photo.jpg', provider: 'local', caption: '사진 제공: 작가', captionTouched: true,
      sourceUrl: 'https://publisher.test/story', originalUrl: 'https://publisher.test/photo.jpg',
      source: 'collected-image', isCollected: true, isCollectedImage: true, aiGenerated: false,
      requestedProvider: 'collect-photos', actualProvider: 'collected-image', fallbackUsed: false,
      accessToken: 'must-not-copy', unrelated: { enabled: true },
    });
    await applyImageToHeading(image, '사용자가 고른 소제목', 1);
    const [heading, candidate] = setImage.mock.calls[0];
    expect(heading).toBe('사용자가 고른 소제목');
    expect(candidate).toMatchObject({ heading, headingIndex: 1, caption: image.caption, captionTouched: true,
      sourceUrl: image.sourceUrl, originalUrl: image.originalUrl, source: image.source,
      isCollected: true, isCollectedImage: true, aiGenerated: false,
      requestedProvider: 'collect-photos', actualProvider: 'collected-image', fallbackUsed: false });
    for (const key of ['isThumbnail', 'originalIndex', 'accessToken', 'unrelated']) expect(candidate).not.toHaveProperty(key);
    expect(image.heading).toBe('이전 소제목');
  });

  it('retains an explicitly cleared credit and rejects malformed provenance values', async () => {
    await applyImageToHeading({ url: 'https://images.test/photo.jpg', caption: '', captionTouched: true,
      sourceUrl: { href: 'unsafe' }, originalUrl: 123, source: () => 'unsafe', isCollected: 'true',
      aiGenerated: false, fallbackReason: '사용자 선택 사진', imageFallbackPolicy: 'engine-only' }, '본문', 0);
    const candidate = setImage.mock.calls[0][1];
    expect(candidate).toMatchObject({ caption: '', captionTouched: true, aiGenerated: false,
      fallbackReason: '사용자 선택 사진', imageFallbackPolicy: 'engine-only' });
    for (const key of ['sourceUrl', 'originalUrl', 'source', 'isCollected']) expect(candidate).not.toHaveProperty(key);
  });
});
