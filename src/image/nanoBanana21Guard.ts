// src/image/nanoBanana21Guard.ts
// The saved Nano Banana engine now requests version 3. A model-only rejection permits the previous
// version: 3 → 2.1 → Gemini 3.1 Flash Image. Authentication, quota and billing failures never change
// the model. Callers display the version change; legacy exported names keep existing wiring intact.

// Legacy exported function names are retained; both current and previous versions are guarded.
export const NANO_BANANA_3_MODEL = 'gemini-nano-banana-3';
export const NANO_BANANA_21_MODEL = 'gemini-nano-banana-2.1';
export const NANO_BANANA_2_PREVIOUS_MODEL = 'gemini-3.1-flash-image';

let nanoBanana21Unavailable = false;
let nanoBanana3Unavailable = false;

/** Only versions rejected as models in this process are skipped. */
export function applyNanoBanana21Availability(model: string): string {
  const availableModel = model === NANO_BANANA_3_MODEL && nanoBanana3Unavailable ? NANO_BANANA_21_MODEL : model;
  return availableModel === NANO_BANANA_21_MODEL && nanoBanana21Unavailable ? NANO_BANANA_2_PREVIOUS_MODEL : availableModel;
}

/**
 * Marks the requested version unavailable when the failure is about the model itself.
 * Billing (402), quota (429), auth (401/403) and server (5xx) errors never switch the version.
 * Returns true only on the call that flips the switch.
 */
export function markNanoBanana21UnavailableIfModelError(
  model: string,
  statusCode: unknown,
  message: string,
): boolean {
  if (model !== NANO_BANANA_3_MODEL && model !== NANO_BANANA_21_MODEL) return false;
  if (model === NANO_BANANA_3_MODEL ? nanoBanana3Unavailable : nanoBanana21Unavailable) return false;
  const status = Number(statusCode);
  const text = String(message || '').toLowerCase();
  const modelError = status === 404
    || (status === 400 && text.includes('model')
      && /not found|not supported|unsupported|does not exist|not available/.test(text));
  if (!modelError) return false;
  if (model === NANO_BANANA_3_MODEL) nanoBanana3Unavailable = true;
  else nanoBanana21Unavailable = true;
  return true;
}

export const NANO_BANANA_21_FALLBACK_NOTICE =
  'ℹ️ Nano Banana 2.1 모델을 현재 API 키로 쓸 수 없어, 이전 버전 Gemini 3.1 Flash Image로 다시 시도합니다.';

export function nanoBananaVersionFallbackNotice(model: string): string {
  return model === NANO_BANANA_3_MODEL
    ? 'ℹ️ Nano Banana 3 모델을 현재 API 키로 쓸 수 없어, 이전 버전 Nano Banana 2.1로 다시 시도합니다.'
    : NANO_BANANA_21_FALLBACK_NOTICE;
}

/** Test-only reset. */
export function resetNanoBanana21AvailabilityForTest(): void {
  nanoBanana21Unavailable = false;
  nanoBanana3Unavailable = false;
}
