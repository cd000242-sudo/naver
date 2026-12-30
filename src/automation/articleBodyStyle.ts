/**
 * [2026-11-29] Article body format switch (reference post v01~v05 measured on the same phone width).
 *
 * 'recommended' (the setting default since 2026-12-01): the format most home-feed posts use right now.
 *   Its switches come from one profile constant (recommendedFormatProfile.ts) and are turned into a per-post
 *   plan here; the editor reuses the existing input routes and only switches them on or off by that plan.
 * 'modern' (confirmed in the real NAVER editor by a draft save on 2026-12-01): coloured bold subheadings as plain paragraphs, NAVER quotation 1 for a remark,
 *   one coloured bold phrase instead of pastel highlights, the primary keyword bolded a few times,
 *   and the closing reader question in the accent colour.
 * 'classic': the previous format (quotation 2 subheadings + pastel highlights).
 * There is no screen control. 'modern' and 'classic' are hidden values written into settings.json by hand
 * (a way back if the recommended format misbehaves); 'mix', an empty value and an unknown value read as 'recommended'.
 * Shopping (affiliate) posts always stay classic — their underline quotation 4 is a separate decision.
 *
 * Line breaking is the same in every format (richTextPaste flow mode); paragraph alignment lives in paragraphAlign.ts.
 * The state is per post and replaced, never mutated, when a budget is spent.
 */
import { activeRecommendedFormatProfile } from './formatProfileRemote.js';
import {
  resolveBodyTextColor,
  type BodyTextColor,
  type RecommendedEmphasis,
  type RecommendedFormatProfile,
  type RecommendedSubheading,
} from './recommendedFormatProfile.js';

/** The format one post is actually typed in; also the values the setting can hold. */
export type ArticleBodyStyle = 'recommended' | 'modern' | 'classic';
export type ArticleBodyStyleSetting = ArticleBodyStyle;
export type BodyEmphasisSetting = 'important' | 'profile' | 'none';
export type ArticleFormatStage = 'body' | 'conclusion';
/** 'accent' = the new format's one coloured bold phrase per paste (not a profile choice). */
export type ArticleFormatEmphasis = RecommendedEmphasis | 'accent';
/** Quotation route handed to typeSubtitleWithRetry for a normal (non-shopping) subheading. */
export type SubheadingQuotationStyle = 'line' | 'bracket' | 'modern';

/** Glyph-core colour of the reference subheading (v01/v02/v03 all measured #9c5270). */
export const MODERN_ACCENT_COLOR = '#9c5270';
export const MODERN_EMPHASIS_PER_POST = 4;
export const MODERN_KEYWORD_BOLD_PER_POST = 6;
export const MODERN_PULL_QUOTES_PER_POST = 2;
/** Pastel highlights per paste in the classic format. */
export const CLASSIC_HIGHLIGHTS_PER_PASTE = 6;
/** configManager.applyConfigToEnv mirrors config.bodyStyle here; the automation reads it. */
export const BODY_STYLE_ENV_KEY = 'BLN_BODY_STYLE';
export const BODY_EMPHASIS_ENV_KEY = 'BLN_BODY_EMPHASIS';

const MAX_KEYWORD_CHARS = 20;

/** What one post is typed with: every switch the editor steps read. */
export interface ArticleFormatPlan {
  readonly subheading: RecommendedSubheading;
  readonly emphasis: ArticleFormatEmphasis;
  readonly divider: boolean;
  readonly closingQuestionColor: boolean;
  readonly pullQuote: boolean;
  /** Body text size in px (introduction, section bodies, conclusion). */
  readonly bodyFontSize: number;
  readonly bodyTextColor: BodyTextColor;
}

export interface ArticleFormatState {
  readonly style: ArticleBodyStyle;
  readonly emphasisSetting?: BodyEmphasisSetting;
  readonly plan: ArticleFormatPlan;
  readonly accentColor: string;
  readonly primaryKeyword: string;
  readonly emphasisLeft: number;
  readonly keywordBoldLeft: number;
  readonly pullQuoteLeft: number;
  readonly stage: ArticleFormatStage;
}

/** Options buildMobileRichHtml needs for the modern paste route (one paste call). */
export interface ModernRichFormat {
  readonly accentColor: string;
  readonly keyword: string;
  readonly emphasisLimit: number;
  readonly keywordBoldLimit: number;
  readonly closingQuestion: boolean;
}

/** The three buildMobileRichHtml options that decide how a paste is emphasised. */
export interface RichPasteOptions {
  readonly highlight: boolean;
  readonly maxHighlights: number;
  readonly modern: ModernRichFormat | null;
}

const DEFAULT_BODY_FONT_SIZE = 19;
/** Sizes the NAVER editor offers; a profile value outside this list falls back to the default. */
const EDITOR_FONT_SIZES: readonly number[] = Object.freeze([11, 13, 15, 16, 19, 24, 28, 30]);

const CLASSIC_PLAN: ArticleFormatPlan = Object.freeze({
  subheading: 'quotation-line',
  emphasis: 'highlight',
  divider: true,
  closingQuestionColor: false,
  pullQuote: false,
  bodyFontSize: DEFAULT_BODY_FONT_SIZE,
  bodyTextColor: 'legacy',
});

const MODERN_PLAN: ArticleFormatPlan = Object.freeze({
  subheading: 'styled-text',
  emphasis: 'accent',
  divider: true,
  closingQuestionColor: true,
  pullQuote: true,
  bodyFontSize: DEFAULT_BODY_FONT_SIZE,
  bodyTextColor: 'legacy',
});

/** A missing, retired ('mix') or unknown value means 'recommended'. */
export function normalizeBodyStyleSetting(value: unknown): ArticleBodyStyleSetting {
  const text = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return text === 'modern' || text === 'classic' ? text : 'recommended';
}

export function bodyStyleEnvValue(config: { bodyStyle?: unknown } | null | undefined): ArticleBodyStyleSetting {
  return normalizeBodyStyleSetting(config?.bodyStyle);
}

/** User emphasis is independent from the daily measured recommendation. */
export function normalizeBodyEmphasis(value: unknown): BodyEmphasisSetting {
  const text = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return text === 'profile' || text === 'none' ? text : 'important';
}

export function bodyEmphasisEnvValue(config: { bodyEmphasis?: unknown } | null | undefined): BodyEmphasisSetting {
  return normalizeBodyEmphasis(config?.bodyEmphasis);
}

export function resolveArticleBodyStyle(input: {
  contentMode?: string;
  affiliateLink?: string;
  setting?: unknown;
}): ArticleBodyStyle {
  if (input.contentMode === 'affiliate' || Boolean(input.affiliateLink)) return 'classic';
  return normalizeBodyStyleSetting(input.setting);
}

/**
 * The recommended plan, one field per profile switch. The coloured closing question only exists inside the
 * coloured-phrase paste route, which replaces pastel highlights, so it is off when the profile keeps highlights.
 */
export function planFromProfile(profile: RecommendedFormatProfile): ArticleFormatPlan {
  return Object.freeze({
    subheading: profile.subheading,
    emphasis: profile.emphasis,
    divider: profile.divider,
    closingQuestionColor: profile.closingQuestionColor && profile.emphasis !== 'highlight',
    pullQuote: profile.pullQuote,
    bodyFontSize: EDITOR_FONT_SIZES.includes(profile.bodyFontSize) ? profile.bodyFontSize : DEFAULT_BODY_FONT_SIZE,
    bodyTextColor: resolveBodyTextColor(profile.bodyTextColor),
  });
}

/** Body text size for this post; 19 when no format state exists (the size the app always used). */
export function bodyFontSizeFor(state: ArticleFormatState | null | undefined): number {
  return state ? state.plan.bodyFontSize : DEFAULT_BODY_FONT_SIZE;
}

export function bodyTextColorFor(state: ArticleFormatState | null | undefined): BodyTextColor {
  return state ? state.plan.bodyTextColor : 'legacy';
}

function planFor(style: ArticleBodyStyle, profile: RecommendedFormatProfile): ArticleFormatPlan {
  if (style === 'classic') return CLASSIC_PLAN;
  if (style === 'modern') return MODERN_PLAN;
  return planFromProfile(profile);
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
  /** Omitted by legacy pure callers; the publishing entry passes the normalized user preference. */
  emphasisSetting?: unknown;
  structured?: unknown;
  title?: string;
  /** Tests only; production reads the active profile (the daily measurement when received, else the built-in one). */
  profile?: RecommendedFormatProfile;
}): ArticleFormatState {
  const style = resolveArticleBodyStyle(input);
  const emphasisSetting = input.emphasisSetting === undefined ? 'profile' : normalizeBodyEmphasis(input.emphasisSetting);
  const basePlan = planFor(style, input.profile ?? activeRecommendedFormatProfile());
  const plan = emphasisSetting === 'profile' ? basePlan : Object.freeze({
    ...basePlan, emphasis: emphasisSetting === 'important' ? 'highlight' as const : 'none' as const,
    closingQuestionColor: false,
  });
  return Object.freeze({
    style,
    emphasisSetting,
    plan,
    accentColor: MODERN_ACCENT_COLOR,
    primaryKeyword: resolvePrimaryKeyword(input.structured, input.title),
    emphasisLeft: MODERN_EMPHASIS_PER_POST,
    keywordBoldLeft: MODERN_KEYWORD_BOLD_PER_POST,
    pullQuoteLeft: MODERN_PULL_QUOTES_PER_POST,
    stage: 'body' as const,
  });
}

const SUBHEADING_LABEL: Readonly<Record<RecommendedSubheading, string>> = {
  'quotation-line': '인용구 소제목',
  'quotation-default': '따옴표 인용구 소제목',
  'styled-text': '색 글씨 소제목',
};
const EMPHASIS_LABEL: Readonly<Record<ArticleFormatEmphasis, string>> = {
  none: '강조 없음',
  bold: '굵은 키워드만',
  highlight: '형광펜',
  accent: '색 강조',
};

/** The per-post log line; the recommended format spells out what its profile switches on and off. */
export function describeArticleFormat(state: ArticleFormatState): string {
  if (state.emphasisSetting === 'important') return '🎨 글 서식: 중요 문장 강조(굵게·형광펜, 글당 최대 4곳)';
  if (state.emphasisSetting === 'none') return '🎨 글 서식: 자동 강조 없음(직접 지정한 굵게는 유지)';
  if (state.style === 'modern') return '🎨 글 서식: 새 서식(색 소제목 · 따옴표 인용구 · 색 강조)';
  if (state.style === 'classic') return '🎨 글 서식: 기존 서식(인용구 소제목 · 형광펜)';
  const { plan } = state;
  const parts = [
    SUBHEADING_LABEL[plan.subheading],
    EMPHASIS_LABEL[plan.emphasis],
    plan.divider ? '구분선 있음' : '구분선 없음',
    ...(plan.bodyFontSize !== DEFAULT_BODY_FONT_SIZE ? [`본문 ${plan.bodyFontSize}`] : []),
    ...(plan.closingQuestionColor ? ['끝 질문 색 글씨'] : []),
    ...(plan.pullQuote ? ['말 한마디 인용구'] : []),
  ];
  return `🎨 글 서식: 추천 서식(${parts.join(' · ')})`;
}

/** The quotation route for a normal subheading (shopping posts override it with quotation 4 in the caller). */
export function subheadingQuotationStyleFor(state: ArticleFormatState | null | undefined): SubheadingQuotationStyle {
  switch (state?.plan.subheading) {
    case 'styled-text': return 'modern';
    case 'quotation-default': return 'bracket';
    default: return 'line';
  }
}

/** True when no state exists, so a path that never built a state keeps its old divider behaviour. */
export function dividerEnabledFor(state: ArticleFormatState | null | undefined): boolean {
  return state ? state.plan.divider : true;
}

/**
 * The coloured-phrase paste route is used when the plan colours a phrase, bolds the keyword or colours the
 * closing question. One paste gets at most one emphasis and one keyword bold, so the budget spreads over the post.
 */
export function modernRichFormatFor(state: ArticleFormatState | null | undefined): ModernRichFormat | null {
  if (!state) return null;
  const { plan } = state;
  const colourPhrase = plan.emphasis === 'accent';
  const boldKeyword = colourPhrase || plan.emphasis === 'bold';
  if (!boldKeyword && !plan.closingQuestionColor) return null;
  return {
    accentColor: state.accentColor,
    keyword: state.primaryKeyword,
    emphasisLimit: colourPhrase ? Math.min(1, Math.max(0, state.emphasisLeft)) : 0,
    keywordBoldLimit: boldKeyword ? Math.min(1, Math.max(0, state.keywordBoldLeft)) : 0,
    closingQuestion: plan.closingQuestionColor && state.stage === 'conclusion',
  };
}

/** Pastel highlights stay on only for the classic route (no state also means classic, as before). */
export function richPasteOptionsFor(state: ArticleFormatState | null | undefined): RichPasteOptions {
  if (state?.emphasisSetting === 'important') return {
    highlight: state.emphasisLeft > 0,
    maxHighlights: Math.min(1, Math.max(0, state.emphasisLeft)), modern: null,
  };
  const modern = modernRichFormatFor(state);
  if (modern) return { highlight: true, maxHighlights: modern.emphasisLimit, modern };
  return {
    highlight: !state || state.plan.emphasis === 'highlight',
    maxHighlights: CLASSIC_HIGHLIGHTS_PER_PASTE,
    modern: null,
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
