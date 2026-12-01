/**
 * [2026-11-29] Article body format switch (reference post v01~v05 measured on the same phone width).
 *
 * 'modern' (confirmed in the real NAVER editor by a draft save on 2026-12-01): coloured bold subheadings as plain paragraphs, NAVER quotation 1 for a remark,
 *   one coloured bold phrase instead of pastel highlights, the primary keyword bolded a few times,
 *   and the closing reader question in the accent colour.
 * 'classic': the previous format (quotation 2 subheadings + pastel highlights).
 * 'mix' (the setting default since 2026-12-01): every post rolls once at its start and gets 'modern' or 'classic'
 *   with equal odds, then keeps it to the end. The roll source is injectable (default Math.random) so tests can pin it.
 * Shopping (affiliate) posts always stay classic — their underline quotation 4 is a separate decision.
 *
 * Line breaking and left alignment are unchanged in both formats (richTextPaste flow mode).
 * The state is per post and replaced, never mutated, when a budget is spent.
 */

/** The format one post is actually typed in. */
export type ArticleBodyStyle = 'modern' | 'classic';
/** What the user picks: one fixed format, or 'mix' to let each post roll. */
export type ArticleBodyStyleSetting = ArticleBodyStyle | 'mix';
/** Roll source returning a number in [0, 1). */
export type ArticleStyleRandom = () => number;
export type ArticleFormatStage = 'body' | 'conclusion';

/** Glyph-core colour of the reference subheading (v01/v02/v03 all measured #9c5270). */
export const MODERN_ACCENT_COLOR = '#9c5270';
export const MODERN_EMPHASIS_PER_POST = 4;
export const MODERN_KEYWORD_BOLD_PER_POST = 6;
export const MODERN_PULL_QUOTES_PER_POST = 2;
/** configManager.applyConfigToEnv mirrors config.bodyStyle here; the automation reads it. */
export const BODY_STYLE_ENV_KEY = 'BLN_BODY_STYLE';

const MAX_KEYWORD_CHARS = 20;

export interface ArticleFormatState {
  readonly style: ArticleBodyStyle;
  /** True when 'mix' picked the style for this post (so the log can say so). */
  readonly pickedFromMix: boolean;
  readonly accentColor: string;
  readonly primaryKeyword: string;
  readonly emphasisLeft: number;
  readonly keywordBoldLeft: number;
  readonly pullQuoteLeft: number;
  readonly stage: ArticleFormatStage;
}

/** Options buildMobileRichHtml needs for the modern format (one paste call). */
export interface ModernRichFormat {
  readonly accentColor: string;
  readonly keyword: string;
  readonly emphasisLimit: number;
  readonly keywordBoldLimit: number;
  readonly closingQuestion: boolean;
}

/** A missing or unknown value means 'mix'. */
export function normalizeBodyStyleSetting(value: unknown): ArticleBodyStyleSetting {
  const text = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return text === 'modern' || text === 'classic' ? text : 'mix';
}

export function bodyStyleEnvValue(config: { bodyStyle?: unknown } | null | undefined): ArticleBodyStyleSetting {
  return normalizeBodyStyleSetting(config?.bodyStyle);
}

/** Even odds; a roll that is not a number falls back to the new format. */
function rollMixedStyle(random: ArticleStyleRandom): ArticleBodyStyle {
  const roll = random();
  return Number.isFinite(roll) && roll >= 0.5 ? 'classic' : 'modern';
}

export function resolveArticleBodyStyleChoice(input: {
  contentMode?: string;
  affiliateLink?: string;
  setting?: unknown;
  random?: ArticleStyleRandom;
}): { readonly style: ArticleBodyStyle; readonly pickedFromMix: boolean } {
  if (input.contentMode === 'affiliate' || Boolean(input.affiliateLink)) return { style: 'classic', pickedFromMix: false };
  const setting = normalizeBodyStyleSetting(input.setting);
  if (setting !== 'mix') return { style: setting, pickedFromMix: false };
  return { style: rollMixedStyle(input.random ?? Math.random), pickedFromMix: true };
}

export function resolveArticleBodyStyle(input: {
  contentMode?: string;
  affiliateLink?: string;
  setting?: unknown;
  random?: ArticleStyleRandom;
}): ArticleBodyStyle {
  return resolveArticleBodyStyleChoice(input).style;
}

const squash = (value: unknown): string => String(value ?? '').replace(/\s+/g, '').toLowerCase();

function keywordCandidates(structured: unknown): unknown[] {
  if (!structured || typeof structured !== 'object') return [];
  const content = structured as Record<string, any>;
  const context = content.contentPolicyContext && typeof content.contentPolicyContext === 'object'
    ? content.contentPolicyContext as Record<string, any>
    : {};
  return [
    context.input?.primary_keyword,
    context.input?.primaryKeyword,
    context.trackingKeyword?.value,
    content.primaryKeyword,
    content.keyword,
  ];
}

/** The keyword to bold. A title-length value is not a keyword (the renderer falls back to the title). */
export function resolvePrimaryKeyword(structured: unknown, title?: string): string {
  for (const candidate of keywordCandidates(structured)) {
    const value = String(candidate ?? '').replace(/\s+/g, ' ').trim();
    if (value.length < 2 || value.length > MAX_KEYWORD_CHARS) continue;
    if (title && squash(value) === squash(title)) continue;
    return value;
  }
  return '';
}

export function createArticleFormatState(input: {
  contentMode?: string;
  affiliateLink?: string;
  setting?: unknown;
  random?: ArticleStyleRandom;
  structured?: unknown;
  title?: string;
}): ArticleFormatState {
  const choice = resolveArticleBodyStyleChoice(input);
  return Object.freeze({
    style: choice.style,
    pickedFromMix: choice.pickedFromMix,
    accentColor: MODERN_ACCENT_COLOR,
    primaryKeyword: resolvePrimaryKeyword(input.structured, input.title),
    emphasisLeft: MODERN_EMPHASIS_PER_POST,
    keywordBoldLeft: MODERN_KEYWORD_BOLD_PER_POST,
    pullQuoteLeft: MODERN_PULL_QUOTES_PER_POST,
    stage: 'body' as const,
  });
}

/** The per-post log line; says when 'mix' made the pick. */
export function describeArticleFormat(state: ArticleFormatState): string {
  const label = state.style === 'modern'
    ? '새 서식(색 소제목 · 따옴표 인용구 · 색 강조)'
    : '기존 서식(인용구 소제목 · 형광펜)';
  return `🎨 글 서식: ${label}${state.pickedFromMix ? ' — 섞기에서 고름' : ''}`;
}

/** One paste gets at most one emphasis and one keyword bold, so the budget spreads over the post. */
export function modernRichFormatFor(state: ArticleFormatState | null | undefined): ModernRichFormat | null {
  if (!state || state.style !== 'modern') return null;
  return {
    accentColor: state.accentColor,
    keyword: state.primaryKeyword,
    emphasisLimit: Math.min(1, Math.max(0, state.emphasisLeft)),
    keywordBoldLimit: Math.min(1, Math.max(0, state.keywordBoldLeft)),
    closingQuestion: state.stage === 'conclusion',
  };
}

export function consumeRichUsage(
  state: ArticleFormatState,
  usage: { emphasisCount?: number; keywordBoldCount?: number },
): ArticleFormatState {
  return Object.freeze({
    ...state,
    emphasisLeft: Math.max(0, state.emphasisLeft - Math.max(0, usage.emphasisCount ?? 0)),
    keywordBoldLeft: Math.max(0, state.keywordBoldLeft - Math.max(0, usage.keywordBoldCount ?? 0)),
  });
}

export function consumePullQuote(state: ArticleFormatState): ArticleFormatState {
  return Object.freeze({ ...state, pullQuoteLeft: Math.max(0, state.pullQuoteLeft - 1) });
}

export function withFormatStage(state: ArticleFormatState, stage: ArticleFormatStage): ArticleFormatState {
  return Object.freeze({ ...state, stage });
}
