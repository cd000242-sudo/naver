import type { GeneratedImage, ImageRequestItem } from './types.js';
import { asMuseWebFailure } from '../runtime/museWebFailure.js';

export interface MuseImageRuntime {
  generate(prompt: string, options: { signal: AbortSignal }): Promise<{ bytes: Buffer; mimeType: string }>;
  save(bytes: Buffer, mimeType: string, item: ImageRequestItem, postTitle?: string, postId?: string): Promise<GeneratedImage>;
}

export interface MuseImageOptions {
  postTitle?: string;
  postId?: string;
  stopCheck?: () => boolean;
  onImage?: (image: GeneratedImage, index: number, total: number) => void;
}

const defaultRuntime: MuseImageRuntime = {
  async generate(prompt, options) {
    return (await import('../museWeb/index.js')).generateMuseWebImage(prompt, options);
  },
  async save(bytes, mimeType, item, postTitle, postId) {
    const extensions: Readonly<Record<string, string>> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
    const extension = extensions[mimeType];
    if (!extension) throw new Error('[MUSE_INVALID_RESULT] Muse가 지원하지 않는 이미지 형식을 반환했습니다.');
    const { writeImageFile } = await import('./imageUtils.js');
    const saved = await writeImageFile(bytes, extension, item.heading, postTitle, postId);
    return { ...saved, heading: item.heading, provider: 'muse-web-image', filePath: saved.savedToLocal || saved.filePath };
  },
};

function assertRunning(stopCheck?: () => boolean): void {
  if (stopCheck?.()) throw new Error('[MUSE_CANCELLED] Muse 이미지 생성을 중지했습니다.');
}

/** One browser job at a time. A failed or cancelled job is never resubmitted. */
export async function generateWithMuseWebImage(
  items: readonly ImageRequestItem[],
  options: MuseImageOptions = {},
  runtime: MuseImageRuntime = defaultRuntime,
): Promise<GeneratedImage[]> {
  try {
    return await generateMuseImageItems(items, options, runtime);
  } catch (error) {
    throw asMuseWebFailure(error);
  }
}

async function generateMuseImageItems(
  items: readonly ImageRequestItem[], options: MuseImageOptions, runtime: MuseImageRuntime,
): Promise<GeneratedImage[]> {
  if (items.some(item => item.referenceImagePath || item.referenceImageUrl || item.referenceImageList?.length)) {
    throw new Error('[MUSE_UNSUPPORTED_REFERENCE] Muse 이미지는 아직 참고 사진을 지원하지 않습니다. 참고 사진을 제거하거나 지원하는 엔진을 선택해 주세요.');
  }
  let results: GeneratedImage[] = [];
  for (const [index, item] of items.entries()) {
    assertRunning(options.stopCheck);
    const controller = new AbortController();
    const timer = options.stopCheck ? setInterval(() => {
      if (options.stopCheck?.()) controller.abort(new Error('[MUSE_CANCELLED] Muse 이미지 생성을 중지했습니다.'));
    }, 250) : undefined;
    try {
      const image = await runtime.generate(item.prompt, { signal: controller.signal });
      assertRunning(options.stopCheck);
      const saved = await runtime.save(image.bytes, image.mimeType, item, options.postTitle, options.postId)
        .catch(error => { throw asMuseWebFailure(error, 'result'); });
      assertRunning(options.stopCheck);
      const result = { ...saved, originalIndex: index, isThumbnail: item.isThumbnail === true };
      results = [...results, result];
      options.onImage?.(result, index, items.length);
    } catch (error) {
      if (controller.signal.aborted) throw controller.signal.reason;
      throw error;
    } finally {
      if (timer !== undefined) clearInterval(timer);
    }
  }
  return results;
}
