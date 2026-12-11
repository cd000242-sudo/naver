import { beforeEach, describe, expect, it } from 'vitest';
import { GEMINI_IMAGE_MODELS, NANO_BANANA_USER_KEY_TO_MODEL, isVerifiedImageModel } from '../runtime/modelRegistry';
import { NANO_BANANA_2 } from '../runtime/imageEngineCatalog';
import { resolveStylePreviewEngine } from '../image/stylePreviewEnginePolicy';
import { applyNanoBanana21Availability, markNanoBanana21UnavailableIfModelError, resetNanoBanana21AvailabilityForTest, nanoBananaVersionFallbackNotice } from '../image/nanoBanana21Guard';

const MODEL = 'gemini-nano-banana-3';
describe('Nano Banana 3 API upgrade with stored selection compatibility', () => {
  beforeEach(() => resetNanoBanana21AvailabilityForTest());
  it('routes the saved provider and slot to the verified Nano Banana 3 model', () => {
    expect(NANO_BANANA_2.value).toBe('nano-banana-2');
    expect(NANO_BANANA_2.label).toBe('나노바나나3');
    expect(NANO_BANANA_2.model).toBe(MODEL);
    expect(NANO_BANANA_2.costKrw).toBe(46);
    expect(NANO_BANANA_USER_KEY_TO_MODEL['gemini-3-1-flash']).toEqual({ model: MODEL, resolution: '1K' });
    expect(isVerifiedImageModel(MODEL)).toBe(true);
    expect(resolveStylePreviewEngine('nano-banana-2')?.model).toBe(MODEL);
    expect(resolveStylePreviewEngine('nano-banana-pro')?.model).toBe(MODEL);
  });
  it('downgrades Nano Banana 3 only after model rejection and preserves a working 2.1 route', () => {
    expect(applyNanoBanana21Availability(MODEL)).toBe(MODEL);
    expect(markNanoBanana21UnavailableIfModelError(MODEL, 404, 'Model not found')).toBe(true);
    expect(applyNanoBanana21Availability(MODEL)).toBe(GEMINI_IMAGE_MODELS.NANO_BANANA_2);
    expect(markNanoBanana21UnavailableIfModelError(MODEL, 404, 'Model not found')).toBe(false);
  });
  it.each([401, 402, 403, 429, 500, 503])('does not change models for status %s', status => {
    expect(markNanoBanana21UnavailableIfModelError(MODEL, status, 'model request failed')).toBe(false);
    expect(applyNanoBanana21Availability(MODEL)).toBe(MODEL);
  });
  it('does not downgrade for an unrelated invalid argument', () => {
    expect(markNanoBanana21UnavailableIfModelError(MODEL, 400, 'Invalid prompt argument')).toBe(false);
    expect(markNanoBanana21UnavailableIfModelError(MODEL, 400, 'Invalid imageSize argument for model gemini-nano-banana-3')).toBe(false);
    expect(applyNanoBanana21Availability(MODEL)).toBe(MODEL);
  });
  it('explains each rejected version and preserves the existing 2.1 fallback', () => {
    expect(nanoBananaVersionFallbackNotice(MODEL)).toContain('Nano Banana 2.1');
    expect(nanoBananaVersionFallbackNotice(GEMINI_IMAGE_MODELS.NANO_BANANA_2)).toContain('Gemini 3.1 Flash Image');
    markNanoBanana21UnavailableIfModelError(MODEL, 400, 'model is not supported');
    markNanoBanana21UnavailableIfModelError(GEMINI_IMAGE_MODELS.NANO_BANANA_2, 404, 'model not found');
    expect(applyNanoBanana21Availability(MODEL)).toBe(GEMINI_IMAGE_MODELS.NANO_BANANA_2_PREV);
  });
});
