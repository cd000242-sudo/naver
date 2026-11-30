/**
 * [2026-12-01] Real photos first for issue · entertainment · sports posts: the heading slots are filled by the existing
 * "관련 사진 찾기" collector (same free search, same picture check route, no paid vision), then only the slots it left
 * empty — and the thumbnail — go to the engine the user has. A failed or empty collection never costs the post:
 * every slot then goes to the engine exactly as before.
 */
import type { GeneratedImage, GenerateImagesOptions, ImageRequestItem } from '../../image/types.js';
import { formatRealPhotoFirstLine } from '../../image/realPhotoFirst/realPhotoDecision.js';

type OnImage = (image: GeneratedImage, index: number, total: number) => void;

export interface RealPhotoFirstRunDeps {
  /** The collect-photos engine (generateCollectedPhotos) for the given heading items. */
  collect(options: GenerateImagesOptions): Promise<GeneratedImage[]>;
  /** The user's engine, called exactly as the request would have been without this rule. */
  generate(options: GenerateImagesOptions, onImage?: OnImage): Promise<GeneratedImage[]>;
  log(message: string): void;
  onImage?: OnImage;
}

export interface RealPhotoFirstRunResult {
  readonly images: GeneratedImage[];
  /** Headings searched in this run (a retry of the same post skips them). */
  readonly attemptedHeadings: string[];
}

const isCancel = (error: unknown): boolean =>
  (error as Error)?.name === 'AbortError' || (error as Error)?.message === 'PUBLISH_CANCELLED';
const sameSlot = (item: ImageRequestItem, image: GeneratedImage): boolean =>
  item.heading === image.heading && (item.isThumbnail === true) === (image.isThumbnail === true);

export async function runRealPhotoFirst(
  options: GenerateImagesOptions,
  deps: RealPhotoFirstRunDeps,
  skipHeadings: ReadonlySet<string> = new Set(),
): Promise<RealPhotoFirstRunResult> {
  const items = options.items;
  const targets = items.filter(item => item.isThumbnail !== true && !skipHeadings.has(item.heading));
  if (!targets.length) return { images: await deps.generate(options, deps.onImage), attemptedHeadings: [] };

  const slotOf = (image: GeneratedImage): number => {
    const index = items.findIndex(item => sameSlot(item, image));
    return index < 0 ? items.length : index;
  };
  const emit = (image: GeneratedImage): void => {
    try { deps.onImage?.(image, Math.min(slotOf(image), items.length - 1), items.length); } catch { /* preview only */ }
  };

  let found: GeneratedImage[] = [];
  try {
    found = await deps.collect({ ...options, provider: 'collect-photos', items: targets } as GenerateImagesOptions);
  } catch (error) {
    if (isCancel(error)) throw error;
    deps.log(`📷 실사진 수집 실패 → AI 이미지로 채웁니다: ${(error as Error)?.message || error}`);
  }
  const photos = targets
    .map(item => found.find(image => image.heading === item.heading && image.isThumbnail !== true && (image.filePath || image.url)))
    .filter((image): image is GeneratedImage => Boolean(image));
  photos.forEach(emit);
  const filled = new Set(photos.map(photo => photo.heading));
  const remaining = items.filter(item => item.isThumbnail === true || !filled.has(item.heading));
  const drawn = remaining.length
    ? await deps.generate({ ...options, items: remaining } as GenerateImagesOptions, image => emit(image))
    : [];
  deps.log(formatRealPhotoFirstLine(targets.length, photos.length));
  const images = [...photos, ...drawn]
    .map((image, order) => ({ image, order, slot: slotOf(image) }))
    .sort((a, b) => a.slot - b.slot || a.order - b.order)
    .map(entry => entry.image);
  return { images, attemptedHeadings: targets.map(item => item.heading) };
}
