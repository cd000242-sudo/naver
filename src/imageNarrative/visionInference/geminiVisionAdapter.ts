/**
 * Gemini Vision adapter for the image-narrative inference pipeline.
 *
 * Uses @google/generative-ai SDK (already installed).
 * Model: gemini-3.5-flash (VISION_MODELS.GEMINI_FLASH from modelRegistry).
 *
 * JSON output is enforced via responseSchema (structured output).
 * On JSON parse failure the adapter throws so the router can fall back.
 */

import { GoogleGenerativeAI, SchemaType } from '@google/generative-ai';
import { VISION_MODELS } from '../../runtime/modelRegistry.js';
import { runGeminiVisionQuotaProtected } from '../../runtime/geminiVisionQuotaGuard.js';
import { safeParseJson } from '../../jsonParser.js';
import { getSystemPrompt, getUserInstruction } from './inferencePrompts.js';
import { INFERENCE_MODES, isInferenceMode, PHOTO_DETAIL_FIELDS, readPhotoDetails, WORK_STAGES } from '../sceneModes.js';
import type {
  InferenceContext,
  InferenceOptions,
  ImageInferenceResult,
} from '../types.js';

// ---------------------------------------------------------------------------
// JSON response schema — mirrors ImageInferenceResult
// ---------------------------------------------------------------------------

const INFERENCE_RESPONSE_SCHEMA = {
  type: SchemaType.OBJECT,
  properties: {
    scene_type: {
      type: SchemaType.STRING,
      enum: [...INFERENCE_MODES],
    },
    location_hint: { type: SchemaType.STRING },
    food_items: {
      type: SchemaType.ARRAY,
      items: { type: SchemaType.STRING },
    },
    mood_keywords: {
      type: SchemaType.ARRAY,
      items: { type: SchemaType.STRING },
    },
    description_ko: { type: SchemaType.STRING },
    confidence: { type: SchemaType.NUMBER },
    visible_text: { type: SchemaType.STRING },
    work_stage: { type: SchemaType.STRING, enum: [...WORK_STAGES] },
    work_part: { type: SchemaType.STRING },
  },
  required: [
    'scene_type',
    'location_hint',
    'food_items',
    'mood_keywords',
    'description_ko',
    'confidence',
    ...PHOTO_DETAIL_FIELDS,
  ],
};

const GEMINI_VISION_TIMEOUT_MS = 30_000;
// 1,024 → 2,048: Gemini 2.5의 thinking 토큰이 출력 예산을 잠식해 한국어 JSON이
// finishReason=MAX_TOKENS로 description_ko 중간에서 잘리던 문제(2026-06 제보) 대응.
// thinkingBudget=0과 병행해 실제 JSON 출력 공간을 확보한다.
const GEMINI_VISION_MAX_OUTPUT_TOKENS = 2_048;
const GEMINI_VISION_FORMAT_ATTEMPTS = 2;

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Validates and coerces the raw parsed object into ImageInferenceResult.
 * Throws if any required field is missing or has wrong type.
 */
function validateResult(raw: unknown): ImageInferenceResult {
  if (typeof raw !== 'object' || raw === null) {
    throw new Error('Gemini response is not a JSON object');
  }

  const obj = raw as Record<string, unknown>;

  const scene_type = String(obj['scene_type'] ?? 'auto');
  if (!isInferenceMode(scene_type)) {
    throw new Error(`Invalid scene_type: ${scene_type}`);
  }

  if (typeof obj['location_hint'] !== 'string') {
    throw new Error('location_hint is missing or not a string');
  }
  if (!Array.isArray(obj['food_items'])) {
    throw new Error('food_items is missing or not an array');
  }
  if (!Array.isArray(obj['mood_keywords'])) {
    throw new Error('mood_keywords is missing or not an array');
  }
  if (
    typeof obj['description_ko'] !== 'string' ||
    obj['description_ko'].trim().length === 0
  ) {
    throw new Error('description_ko is missing or empty');
  }
  if (typeof obj['confidence'] !== 'number') {
    throw new Error('confidence is not a number');
  }
  const confidence = obj['confidence'];

  const food_items = (obj['food_items'] as unknown[]).map(String);

  const mood_keywords = (obj['mood_keywords'] as unknown[]).map(String);

  return {
    scene_type,
    location_hint: obj['location_hint'],
    food_items,
    mood_keywords,
    description_ko: obj['description_ko'].trim(),
    confidence: Math.max(0, Math.min(1, confidence)),
    ...readPhotoDetails(obj),
  };
}

async function withGeminiVisionTimeout<T>(
  requestFactory: () => Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  const internal = new AbortController();
  const timer = setTimeout(
    () => internal.abort(new Error('Gemini Vision timeout (30s)')),
    GEMINI_VISION_TIMEOUT_MS,
  );
  const onAbort = () => internal.abort(signal?.reason);
  signal?.addEventListener('abort', onAbort, { once: true });

  try {
    return await Promise.race([
      requestFactory(),
      new Promise<never>((_, reject) => {
        internal.signal.addEventListener('abort', () => {
          reject(internal.signal.reason ?? new Error('Gemini Vision timeout (30s)'));
        }, { once: true });
      }),
    ]);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

// ---------------------------------------------------------------------------
// Public adapter function
// ---------------------------------------------------------------------------

/**
 * Runs Gemini Vision inference on a single image context.
 *
 * @throws {Error} On API failure, JSON parse failure, or validation error.
 *   The caller (visionRouter) is responsible for catching and triggering fallback.
 */
export async function runGeminiVision(
  context: InferenceContext,
  options: InferenceOptions,
  apiKey: string,
): Promise<ImageInferenceResult> {
  const mode = options.mode ?? 'auto';
  const systemPrompt = getSystemPrompt(mode);
  const userInstruction = getUserInstruction(mode, options.context);

  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({
    model: VISION_MODELS.GEMINI_FLASH,
    systemInstruction: systemPrompt,
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: INFERENCE_RESPONSE_SCHEMA as Parameters<
        typeof genAI.getGenerativeModel
      >[0]['generationConfig'] extends { responseSchema?: infer S } ? S : never,
      temperature: 0.2,
      maxOutputTokens: GEMINI_VISION_MAX_OUTPUT_TOKENS,
      // Flash는 구조화 추출에 thinking이 불필요 — 비활성해 출력 예산 확보 + 비용 절감.
      // (contentGenerator의 2.5-flash 처리와 동일 패턴. Pro로 바뀌면 자동 미적용)
      ...(/2\.5-flash/i.test(VISION_MODELS.GEMINI_FLASH)
        ? { thinkingConfig: { thinkingBudget: 0 } }
        : {}),
    } as any,
  });

  const imagePart = {
    inlineData: {
      mimeType: context.mimeType,
      data: context.imageBase64,
    },
  };

  let lastFormatError: Error | null = null;

  for (let attempt = 1; attempt <= GEMINI_VISION_FORMAT_ATTEMPTS; attempt += 1) {
    const result = await runGeminiVisionQuotaProtected(
      VISION_MODELS.GEMINI_FLASH,
      options.signal,
      () => withGeminiVisionTimeout(
        () => model.generateContent({
          contents: [
            {
              role: 'user',
              parts: [imagePart, { text: userInstruction }],
            },
          ],
        }),
        options.signal,
      ),
    );

    const text = result.response.text();
    const finishReason = result.response.candidates?.[0]?.finishReason;
    try {
      if (!text || text.trim() === '') {
        throw new Error('Gemini returned empty response text');
      }

      const parsed = safeParseJson<unknown>(text);
      return validateResult(parsed);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      lastFormatError = new Error(
        `Gemini response is not JSON (finishReason=${finishReason ?? 'unknown'}): ` +
        `${text.slice(0, 200)}. Parse error: ${detail}`,
      );
      if (attempt < GEMINI_VISION_FORMAT_ATTEMPTS) {
        console.warn(
          `[GeminiVision] Structured response parse failed; retrying with Gemini only ` +
          `(${attempt}/${GEMINI_VISION_FORMAT_ATTEMPTS - 1}). ${lastFormatError.message}`,
        );
      }
    }
  }

  throw lastFormatError ?? new Error('Gemini response could not be parsed');
}
