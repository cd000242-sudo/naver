/**
 * [2026-12-01] When a post of the three fields (see realPhotoField) actually takes real photos first.
 * Pure rules shared by the image IPC, the multi-account image step and the daily plan.
 */
import type { RealPhotoField } from './realPhotoField.js';

export const REAL_PHOTO_FIRST_LABEL = '이슈 · 연예 · 스포츠';
export const REAL_PHOTO_NO_CONSENT_NOTICE =
  `📷 ${REAL_PHOTO_FIRST_LABEL} 글은 실사진을 먼저 쓸 수 있습니다 — 수집 동의가 없어 AI 이미지로 진행합니다`;

/** Engines that are not AI drawing: real photos already, the user's own folder, or no image at all. */
const NOT_AI_ENGINES = new Set(['', 'collect-photos', 'local-folder', 'saved', 'skip', 'none']);

export interface RealPhotoFirstInput {
  readonly field: RealPhotoField | null;
  readonly provider: string;
  /** The user picked this engine by hand on an engine screen (not a default that was saved). */
  readonly engineChosen: boolean;
  /** imageCollectConsent (collected photos are the owner's own responsibility). */
  readonly consent: boolean;
  /** The caller is an automatic or single-post generation that may take the rule. */
  readonly eligible: boolean;
}

export type RealPhotoFirstDecision =
  | { readonly apply: true; readonly field: RealPhotoField }
  | { readonly apply: false; readonly reason: 'not-eligible' | 'not-field' | 'chosen' }
  | { readonly apply: false; readonly reason: 'no-consent'; readonly notice: string };

export function decideRealPhotoFirst(input: RealPhotoFirstInput): RealPhotoFirstDecision {
  if (!input.eligible || NOT_AI_ENGINES.has(String(input.provider ?? '').trim())) return { apply: false, reason: 'not-eligible' };
  if (!input.field) return { apply: false, reason: 'not-field' };
  if (input.engineChosen) return { apply: false, reason: 'chosen' };
  if (!input.consent) return { apply: false, reason: 'no-consent', notice: REAL_PHOTO_NO_CONSENT_NOTICE };
  return { apply: true, field: input.field };
}

type DailyMode = 'official-capture' | 'ai-generated' | 'ai-first' | 'collect-first';

export interface DailyModeForFieldInput {
  readonly mode: DailyMode;
  /** The plan's image mode was picked by hand (imageModeChosen). */
  readonly chosen: boolean;
  readonly field: RealPhotoField | null;
  readonly consent: boolean;
}

/** A default daily image mode becomes collect-first (real photos, then the plan's AI engine) for the three fields. */
export function resolveDailyImageModeForField(input: DailyModeForFieldInput): { mode: DailyMode; applied: boolean; notice?: string } {
  if (input.mode === 'official-capture' || input.chosen || !input.field) return { mode: input.mode, applied: false };
  if (input.mode === 'collect-first') return { mode: 'collect-first', applied: true };
  if (!input.consent) return { mode: input.mode, applied: false, notice: REAL_PHOTO_NO_CONSENT_NOTICE };
  return { mode: 'collect-first', applied: true };
}

export function formatRealPhotoFirstLine(total: number, filled: number): string {
  return `📷 실사진 먼저(${REAL_PHOTO_FIRST_LABEL}): ${total}칸 중 ${filled}칸 채움${filled < total ? ', 나머지 AI' : ''}`;
}
