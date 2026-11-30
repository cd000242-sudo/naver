/**
 * [2026-12-01] main-process glue for "real photos first" on issue · entertainment · sports posts.
 * Content generation remembers each post's field; the image request then decides with decideRealPhotoFirst and,
 * when it applies, runs runRealPhotoFirst with the existing collect-photos engine and the user's engine.
 */
import type { GeneratedImage, GenerateImagesOptions } from '../../image/types.js';
import { resolveRealPhotoField, type RealPhotoField, type RealPhotoFieldInput } from '../../image/realPhotoFirst/realPhotoField.js';
import {
  decideRealPhotoFirst, formatRealPhotoFirstLine, resolveDailyImageModeForField, type DailyModeForFieldInput,
} from '../../image/realPhotoFirst/realPhotoDecision.js';
import { isImageCollectConsentValid } from '../../runtime/collectPhotosPolicy.js';
import { emitCollectPhotosLog, generateCollectedPhotos } from './collectPhotosEngine.js';
import { runRealPhotoFirst } from './realPhotoFirstRunner.js';
import {
  lookupRealPhotoField, markRealPhotoAttempted, realPhotoAttempted, realPhotoNoticeOnce, rememberRealPhotoField,
} from './realPhotoFirstRegistry.js';

type OnImage = (image: GeneratedImage, index: number, total: number) => void;

const headingTexts = (headings: unknown): string[] => (Array.isArray(headings) ? headings : [])
  .map(heading => String((heading && typeof heading === 'object' ? (heading as { title?: unknown }).title : heading) ?? '').trim())
  .filter(Boolean);

/** Called once a post is written: resolves and remembers its field. */
export function rememberPostRealPhotoField(input: RealPhotoFieldInput & { title: unknown; headings: unknown }): RealPhotoField | null {
  const field = resolveRealPhotoField(input);
  rememberRealPhotoField({ title: String(input.title ?? ''), headings: headingTexts(input.headings), field });
  return field;
}

export interface RealPhotoFirstContext {
  readonly config: { imageCollectConsent?: unknown };
  /** The request exactly as it would run without this rule. */
  readonly passthrough: () => Promise<GeneratedImage[]>;
  /** The user's engine for the slots left after collection (no thumbnail director: a batch never had one). */
  readonly generate: (options: GenerateImagesOptions, onImage?: OnImage) => Promise<GeneratedImage[]>;
  readonly onImage?: OnImage;
  readonly eligible: boolean;
  readonly engineChosen: boolean;
  /** Known field (main multi-account path); otherwise the post is looked up by its title / headings. */
  readonly field?: RealPhotoField | null;
  readonly log?: (message: string) => void;
}

export async function generateImagesRealPhotoFirst(options: GenerateImagesOptions, ctx: RealPhotoFirstContext): Promise<GeneratedImage[]> {
  const items = Array.isArray(options.items) ? options.items : [];
  const headings = items.filter(item => item.isThumbnail !== true).map(item => item.heading);
  if (!ctx.eligible || !headings.length) return ctx.passthrough();
  const found = lookupRealPhotoField({ title: String(options.articleTitle || options.postTitle || ''), headings });
  const field = ctx.field !== undefined ? ctx.field : found?.field ?? null;
  const decision = decideRealPhotoFirst({
    field, provider: String(options.provider || ''), engineChosen: ctx.engineChosen,
    consent: isImageCollectConsentValid(ctx.config.imageCollectConsent), eligible: true,
  });
  const log = ctx.log || emitCollectPhotosLog;
  if (!decision.apply) {
    if (decision.reason === 'no-consent' && (!found || realPhotoNoticeOnce(found.key))) log(decision.notice);
    return ctx.passthrough();
  }
  const result = await runRealPhotoFirst(options, {
    collect: collectOptions => generateCollectedPhotos(collectOptions),
    generate: ctx.generate, onImage: ctx.onImage, log,
  }, found ? realPhotoAttempted(found.key) : new Set());
  if (found) markRealPhotoAttempted(found.key, result.attemptedHeadings);
  return result.images;
}

/** Daily plan: the image mode this post runs with, and an optional log line. */
export function resolveDailyRealPhotoMode(input: Omit<DailyModeForFieldInput, 'consent'> & {
  planConsent: boolean; config: { imageCollectConsent?: unknown };
}): { mode: DailyModeForFieldInput['mode']; applied: boolean; notice?: string } {
  const consent = input.planConsent || isImageCollectConsentValid(input.config.imageCollectConsent);
  return resolveDailyImageModeForField({ mode: input.mode, chosen: input.chosen, field: input.field, consent });
}

/** Daily progress line once the images are complete: heading slots holding a collected photo. */
export function dailyRealPhotoLine(images: readonly { isThumbnail?: boolean; provider?: string; isCollected?: boolean }[], headingCount: number): string {
  const filled = images.filter(image => image.isThumbnail !== true && (image.provider === 'collected' || image.isCollected === true)).length;
  return formatRealPhotoFirstLine(headingCount, Math.min(filled, headingCount));
}
