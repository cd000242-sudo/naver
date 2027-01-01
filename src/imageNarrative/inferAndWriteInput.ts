import { normalizeImageNarrativeContext } from './context.js';
import type { ImageNarrativeContext, InferenceMode, NarrativePlan } from './types.js';
import type { NarrativeReviewEditsById } from './reviewEdits.js';
import { normalizePhotoArrange, type PhotoArrange } from './photoArrange.js';
import { isInferenceMode } from './sceneModes.js';
import type { BusinessInfoPromptInput } from '../content/businessInfoPromptBlock.js';
import { splitToneStyle, type SentenceEnding } from '../content/sentenceEnding.js';

export type SupportedVisionProvider = 'gemini' | 'openai';

export interface InferAndWriteImagePayload {
  readonly imageId: string;
  readonly imageBase64: string;
  readonly mimeType: string;
}

export interface NormalizedInferAndWriteImagePayload extends InferAndWriteImagePayload {
  readonly byteLength: number;
}

export interface NormalizedInferAndWritePayload {
  readonly images: readonly NormalizedInferAndWriteImagePayload[];
  readonly provider: SupportedVisionProvider;
  readonly mode: InferenceMode;
  readonly targetChars?: number;
  readonly toneStyle?: 'friendly' | 'formal' | 'casual';
  /** Arrives inside toneStyle ("friendly+da"). */
  readonly sentenceEnding?: SentenceEnding;
  readonly context?: ImageNarrativeContext;
  readonly plan?: NarrativePlan;
  readonly reviewEdits?: NarrativeReviewEditsById;
  /** Look at the photos only; the article is written when the person asks for it. */
  readonly planOnly?: boolean;
  /** The saved shop form. Used for work and promotional photos only. */
  readonly businessInfo?: BusinessInfoPromptInput;
  /** What customers type; '' = named from the photos. Used for work and promotional photos only. */
  readonly searchWord?: string;
  /** The order and the thumbnail the person set on the screen; absent = the app decides. */
  readonly arrange?: PhotoArrange;
}

const MIN_IMAGES = 3;
const MAX_IMAGES = 30;
const MAX_BYTES_PER_IMAGE = 10 * 1024 * 1024;
const VALID_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);
export function normalizeInferAndWritePayload(
  payload: unknown,
): NormalizedInferAndWritePayload {
  if (!isRecord(payload)) {
    throw new Error('Image narrative payload is invalid.');
  }

  const rawImages = payload['images'];
  if (!Array.isArray(rawImages)) {
    throw new Error('Image narrative payload must include an images array.');
  }
  if (rawImages.length < MIN_IMAGES) {
    throw new Error(`Image narrative mode needs at least ${MIN_IMAGES} images.`);
  }
  if (rawImages.length > MAX_IMAGES) {
    throw new Error(`Image narrative mode supports up to ${MAX_IMAGES} images.`);
  }

  const images = rawImages.map((image, index) => normalizeImagePayload(image, index));
  const { toneStyle, sentenceEnding } = splitToneStyle(payload['toneStyle']);
  const arrange = normalizePhotoArrange(payload['arrange'], images.map(({ imageId }) => imageId));

  return {
    images,
    provider: normalizeVisionProvider(payload['provider']),
    mode: normalizeMode(payload['mode']),
    targetChars: normalizeTargetChars(payload['targetChars']),
    toneStyle: normalizeToneStyle(toneStyle),
    ...(sentenceEnding ? { sentenceEnding } : {}),
    context: normalizeImageNarrativeContext(payload['context']),
    plan: normalizePlan(payload['plan']),
    reviewEdits: normalizeReviewEdits(payload['reviewEdits']),
    ...(payload['planOnly'] === true ? { planOnly: true } : {}),
    ...normalizeBusinessInfo(payload['businessInfo']),
    searchWord: readString(payload, 'searchWord')?.replace(/\s+/g, ' ').slice(0, 40),
    ...(arrange ? { arrange } : {}),
  };
}

export function normalizeVisionProvider(value: unknown): SupportedVisionProvider {
  return value === 'openai' ? 'openai' : 'gemini';
}

function normalizeMode(value: unknown): InferenceMode {
  return isInferenceMode(value) ? value : 'auto';
}

function normalizeImagePayload(
  value: unknown,
  index: number,
): NormalizedInferAndWriteImagePayload {
  if (!isRecord(value)) {
    throw new Error(`Image ${index + 1} is invalid.`);
  }

  const imageId = String(value['imageId'] ?? '').trim();
  if (!imageId) {
    throw new Error(`Image ${index + 1} is missing imageId.`);
  }

  const mimeType = normalizeMimeType(value['mimeType']);
  const imageBase64 = normalizeBase64(value['imageBase64']);
  const byteLength = Buffer.from(imageBase64, 'base64').length;

  if (byteLength === 0) {
    throw new Error(`Image "${imageId}" is empty.`);
  }
  if (byteLength > MAX_BYTES_PER_IMAGE) {
    throw new Error(`Image "${imageId}" exceeds the 10MB limit.`);
  }

  return {
    imageId: imageId.slice(0, 240),
    imageBase64,
    mimeType,
    byteLength,
  };
}

function normalizeMimeType(value: unknown): string {
  const mimeType = String(value ?? '').trim().toLowerCase();
  if (mimeType === 'image/heic' || mimeType === 'image/heif') {
    throw new Error('HEIC images must be converted to JPG before inference.');
  }
  if (!VALID_MIME_TYPES.has(mimeType)) {
    throw new Error(`Unsupported image MIME type: ${mimeType || '(empty)'}.`);
  }
  return mimeType === 'image/jpg' ? 'image/jpeg' : mimeType;
}

function normalizeBase64(value: unknown): string {
  const raw = String(value ?? '').trim();
  const stripped = raw.startsWith('data:image/')
    ? raw.slice(raw.indexOf(',') + 1)
    : raw;
  const compact = stripped.replace(/\s+/g, '');

  if (
    compact.length === 0 ||
    compact.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(compact)
  ) {
    throw new Error('Image base64 payload is invalid.');
  }

  return compact;
}

function normalizeTargetChars(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return undefined;
  return Math.max(800, Math.min(8000, Math.round(parsed)));
}

function normalizeToneStyle(value: unknown): 'friendly' | 'formal' | 'casual' | undefined {
  if (value === 'formal' || value === 'casual' || value === 'friendly') return value;
  return undefined;
}

function normalizePlan(value: unknown): NarrativePlan | undefined {
  if (!isRecord(value)) return undefined;
  if (!Array.isArray(value['sections']) || !Array.isArray(value['orderedResults'])) {
    return undefined;
  }
  if (!isInferenceMode(value['mode'])) return undefined;
  return value as unknown as NarrativePlan;
}

function normalizeReviewEdits(value: unknown): NarrativeReviewEditsById | undefined {
  if (!isRecord(value)) return undefined;

  const entries: Array<readonly [string, NarrativeReviewEditsById[string]]> = [];
  for (const [imageId, edit] of Object.entries(value)) {
    if (!isRecord(edit)) continue;
    entries.push([
      imageId,
      {
        caption: readString(edit, 'caption'),
        category: isInferenceMode(edit['category'])
          ? edit['category']
          : undefined,
        locationHint: readString(edit, 'locationHint'),
        takenAt: readString(edit, 'takenAt'),
        userDescription: readString(edit, 'userDescription'),
      },
    ]);
  }

  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
}

const BUSINESS_FIELDS: ReadonlyArray<keyof BusinessInfoPromptInput> = [
  'name', 'phone', 'kakao', 'address', 'hours', 'serviceArea', 'region', 'extra', 'promoTarget', 'industry', 'faq', 'blogOwner', 'researchUrl',
  'price', 'noCall', 'checkFirst', 'aftercare',
];

/** Text fields only; a form without a name or an industry is an empty form. */
function normalizeBusinessInfo(value: unknown): { readonly businessInfo?: BusinessInfoPromptInput } {
  if (!isRecord(value)) return {};
  const businessInfo: BusinessInfoPromptInput = Object.fromEntries(
    BUSINESS_FIELDS.flatMap((key) => { const text = readString(value, key, 4000); return text ? [[key, text]] : []; }),
  );
  return businessInfo.name || businessInfo.industry ? { businessInfo } : {};
}

function readString(obj: Record<string, unknown>, key: string, max = 1500): string | undefined {
  const value = obj[key];
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
