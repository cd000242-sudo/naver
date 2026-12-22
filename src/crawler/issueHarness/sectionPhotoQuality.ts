import type { VisionSubjectContext } from './visionGate.js';

const MIN_SECTION_SCORE = 70;
const COVER = /^(?:🖼️?\s*)?(?:썸네일|대표\s*(?:이미지|사진)|표지|thumbnail)$/iu;

export const isCoverSlot = (heading: string): boolean => COVER.test(heading.trim());

export function meetsSectionMinimum(photo: { relevanceScore?: number }): boolean {
  const score = photo.relevanceScore;
  return typeof score === 'number' && Number.isFinite(score) && score >= MIN_SECTION_SCORE && score <= 100;
}

/** Only the representative image follows a separate selection rule. */
export function belowSectionMinimum(ctx: VisionSubjectContext, photo: { relevanceScore?: number }): boolean {
  return !isCoverSlot(ctx.heading) && photo.relevanceScore !== undefined && !meetsSectionMinimum(photo);
}

export function shouldInspectMore(ctx: VisionSubjectContext, photos: readonly {
  relevanceScore?: number;
  evidenceLevel?: string;
}[]): boolean {
  if (ctx.subjectType === 'entity' || COVER.test(ctx.heading.trim())) return false;
  if (!ctx.sceneNeed?.trim()) return photos.length > 0 && photos.every(photo => belowSectionMinimum(ctx, photo));
  return !photos.some(photo => (photo.relevanceScore ?? 0) >= MIN_SECTION_SCORE &&
    (photo.evidenceLevel === 'direct' || photo.evidenceLevel === 'context'));
}
