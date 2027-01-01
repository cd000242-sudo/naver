/**
 * The cover of a photo post (2026-12-30, owner: "why is the thumbnail slot always empty after writing from my photos?").
 *
 * Nothing ever filled the slot, so publishing took the first photo of the article as its cover. That photo then left its own paragraph, the
 * photos of the first heading no longer matched its words one to one, and "before we touched it" stood under the picture of the opened floor.
 * The cover is therefore a picture of its own: a shop's work shows the same spot before and after; any other post gets one photo made square,
 * and never the one the reader meets first. The photos of the article stay where the words are.
 */
import { mkdtemp, readFile, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { composeBeforeAfter800 } from '../../image/director/beforeAfterComposer.js';
import { composeSquare800 } from '../../image/director/thumbnailComposer.js';
import type { InferenceResponse, NarrativePlan, PhotoWorkStage } from '../types.js';

export type CoverPick = { readonly kind: 'pair'; readonly before: string; readonly after: string } | { readonly kind: 'single'; readonly id: string };
export interface CoverSource { readonly imageId: string; readonly buffer: Buffer }

const squash = (part: string | undefined): string => (part ?? '').replace(/\s+/gu, '');
/** "욕실 바닥" and "욕실 바닥 배수구 둘레" are one spot; a photo without a named spot belongs to none. */
const sameSpot = (a: string, b: string): boolean => a !== '' && b !== '' && (a.includes(b) || b.includes(a));

/** `sections` are those of the finished article, so "first" means the first photo a reader meets. `chosen`: the photo the person picked. */
export function pickCover(plan: Pick<NarrativePlan, 'mode' | 'orderedResults'>, sections: ReadonlyArray<{ readonly imageRefs: readonly string[] }>, chosen?: string): CoverPick | null {
  if (chosen) return { kind: 'single', id: chosen };
  const byId = new Map(plan.orderedResults.map((item) => [item.imageId, item]));
  const placed = sections.flatMap(({ imageRefs }) => imageRefs).flatMap((id) => { const item = byId.get(id); return item ? [item] : []; });
  const photos = placed.length > 0 ? placed : plan.orderedResults;
  if (photos.length === 0) return null;
  const at = (stage: PhotoWorkStage): readonly InferenceResponse[] => photos.filter(({ result }) => result.work_stage === stage);
  if (plan.mode === 'work') {
    for (const before of at('before')) {
      // The last picture of a spot is the finished one.
      const after = at('after').filter(({ result }) => sameSpot(squash(before.result.work_part), squash(result.work_part))).at(-1);
      if (after) return { kind: 'pair', before: before.imageId, after: after.imageId };
    }
  }
  const later = photos.slice(1);
  const wanted: Partial<Record<NarrativePlan['mode'], (item: InferenceResponse) => boolean>> = {
    work: ({ result }) => result.work_stage === 'after',
    food: ({ result }) => result.food_items.length > 0,
    cafe: ({ result }) => result.food_items.length > 0,
  };
  // A flyer is its own cover: the first one carries the offer.
  if (plan.mode === 'promo') return { kind: 'single', id: photos[0]!.imageId };
  const best = later.find((item) => wanted[plan.mode]?.(item));
  const second = sections.filter(({ imageRefs }) => imageRefs.some((id) => byId.has(id)))[1]?.imageRefs.find((id) => byId.has(id));
  return { kind: 'single', id: best?.imageId ?? second ?? later[0]?.imageId ?? photos[0]!.imageId };
}

/** A data URL, or null: an article without a cover still goes out. */
export async function buildPhotoCover(pick: CoverPick | null, photos: readonly CoverSource[]): Promise<string | null> {
  if (!pick) return null;
  const folder = await mkdtemp(join(tmpdir(), 'bln-photo-cover-'));
  const saved = async (id: string): Promise<string> => {
    const photo = photos.find(({ imageId }) => imageId === id);
    if (!photo) throw new Error(`cover photo not found: ${id}`);
    const file = join(folder, `${photos.indexOf(photo)}.img`);
    await writeFile(file, photo.buffer);
    return file;
  };
  try {
    const cover = join(folder, 'cover.jpg');
    if (pick.kind === 'pair') await composeBeforeAfter800(await saved(pick.before), await saved(pick.after), cover);
    else await composeSquare800(await saved(pick.id), cover);
    return `data:image/jpeg;base64,${(await readFile(cover)).toString('base64')}`;
  } catch (error) {
    console.warn(`[PhotoCover] 대표 사진을 만들지 못했습니다(글은 그대로): ${(error as Error).message}`);
    return null;
  } finally {
    await rm(folder, { recursive: true, force: true }).catch(() => undefined);
  }
}
