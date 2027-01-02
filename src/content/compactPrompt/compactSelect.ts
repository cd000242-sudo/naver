/**
 * When the one-page instruction is used, and how the generator's source becomes its input (2026-12-25).
 *
 * Used in every text mode as a harmony session, because the packet the writer returns is what keeps the outer rewriting passes from
 * undoing the voice. Which engine writes which mode this way is MEASURED_PROVIDERS; the Gemini / Perplexity APIs and the expert
 * shopping analysis keep the long instruction.
 * [2026-12-27] An article made from an address uses it too: main.ts attaches a source analysis (paraphraseUpgradeBrief) to every one of
 * them, and turning the new way off for that brief had kept the owner's own posts on the long instruction. The analysis still picks the
 * main keyword; its "keep the original's outline" order is not passed on, the angle rules do that job (compactAngleRules.ts).
 * A mode and an engine are switched over only after a side-by-side run showed the new way is not behind the long instruction
 * (COMPACT_DEFAULTS, MEASURED_PROVIDERS).
 * config.compactPromptMode true / false overrides both; env COMPACT_PROMPT=1 / 0 wins over everything.
 */
import { homefeedSearchBrief } from '../homefeedSearchBrief.js';
import { shouldRequireFactTable } from '../publicInfoFactTable.js';
import { userAuthoredPrompt } from '../../contentRequestSections.js';
import { classifyAffiliateEvidence } from '../affiliateAuthenticity.js';
import { gptEngineNote } from './compactGptNote.js';
import { hookBlock } from './compactPersonChoices.js';
import { buildCompactPrompt, compactMaterial } from './buildCompactPrompt.js';
import type { CompactMode } from './compactOutput.js';
import { buildBusinessInfoBlock, type BusinessInfoPromptInput } from '../businessInfoPromptBlock.js';
import { businessPlaceOf } from '../businessLocal/businessArticle.js';
import { businessFacts } from './compactBusinessFacts.js';
import { voiceOnlyProfile } from './compactRecentPosts.js';
import type { SearchStudy } from '../searchStudy/studyTypes.js';
import { isSentenceEnding } from '../sentenceEnding.js';
import type { LivedStory } from '../livedStories/livedStories.js';
import type { TitleWords } from '../shoppingTitle/shoppingTitleRules.js';
import type { OutfitFinds } from '../outfitShopping/outfitTypes.js';

/** The part of ContentSource this module reads. Loose on purpose: contentGenerator.ts owns the real type. */
export interface CompactSource {
  readonly rawText?: string;
  readonly title?: string;
  readonly toneStyle?: string;
  /** haeyo | hamnida | da; anything else means automatic. */
  readonly sentenceEnding?: unknown;
  readonly customPrompt?: string;
  readonly personalExperience?: string;
  readonly articleType?: string;
  readonly homefeedSeo?: boolean;
  readonly productInfo?: { readonly name?: string; readonly price?: unknown } | null;
  readonly productSpec?: string;
  readonly productReviews?: readonly string[];
  readonly contentPolicyPrompt?: string;
  readonly categoryHint?: string;
  readonly metadata?: { readonly keywords?: unknown } | null;
  /** The "맨 앞 요약표" checkbox; on unless it says false. */
  readonly includeSummaryTable?: boolean;
  readonly hookHint?: string;
  readonly structureGuideBlock?: string;
  readonly previousTitles?: readonly string[];
  readonly businessInfo?: BusinessInfoPromptInput | null;
  /** Read before writing (content/searchStudy/studySource.ts). */
  readonly searchStudy?: SearchStudy | null;
  /** Read before writing (content/livedStories/livedSource.ts). */
  readonly livedStories?: readonly LivedStory[] | null;
  /** Asked before writing (content/shoppingTitle/searchedSource.ts). */
  readonly searchedWords?: TitleWords | null;
  /** Looked up before writing (content/outfitShopping/outfitSource.ts). */
  readonly outfit?: OutfitFinds | null;
}

const MIN_MATERIAL_CHARS = 200;
const OTHER_MODES: ReadonlySet<string> = new Set(['homefeed', 'seo', 'mate', 'business', 'custom']);

export const COMPACT_DEFAULTS: Readonly<Record<CompactMode, boolean>> = { homefeed: true, affiliate: true, seo: true, mate: true, business: true, custom: true };

/**
 * Engines whose articles were judged side by side with names hidden: Claude on 13 topics (2026-12-25), the Gemini subscription on three
 * (2026-12-26, its quota ended there), Codex and the OpenAI API on four homefeed topics each (2026-12-26): the new way was the less
 * machine-like one in every pair, with both judges. Both still read more like a machine than Claude does (86 against 73 of 100).
 *
 * Posts people search for, read blind in both orders on 2026-12-27: Claude on six topics (12 of 12 for the new way, usefulness 9.1 against
 * 7.3), Codex on four (8 of 8 with its own note, compactGptNote.ts). The OpenAI API and the Gemini subscription were not run on them.
 *
 * Shopping with Codex was behind on 2026-12-26 and ahead on 2026-12-31, after the shopping rules were rewritten: four products, blind in both
 * orders with both judges, 15 of 16 for the new way (wanting it 6.5 against 3.8, trust 7.6 against 6.1). With the long instruction it had
 * described the listing ("the product name says long sleeves") and used none of 23,000 reviews. The OpenAI API was not run on shopping.
 */
const SEARCHED_FOR: ReadonlySet<string> = new Set(['agent-claude', 'claude', 'agent-codex']);
const MEASURED_PROVIDERS: Readonly<Record<CompactMode, ReadonlySet<string>>> = {
  homefeed: new Set(['agent-claude', 'claude', 'agent-gemini', 'openai', 'agent-codex']),
  affiliate: new Set(['agent-claude', 'claude', 'agent-gemini', 'agent-codex']),
  seo: SEARCHED_FOR, mate: SEARCHED_FOR, business: SEARCHED_FOR, custom: SEARCHED_FOR,
};

export function compactPromptEnabled(mode: CompactMode, provider: string, config: { readonly compactPromptMode?: unknown } | null | undefined, env: NodeJS.ProcessEnv = process.env): boolean {
  const value = String(env.COMPACT_PROMPT ?? '').trim().toLowerCase();
  if (value === '0' || value === 'false' || value === 'off') return false;
  if (value === '1' || value === 'true' || value === 'on') return true;
  return typeof config?.compactPromptMode === 'boolean' ? config.compactPromptMode : COMPACT_DEFAULTS[mode] && MEASURED_PROVIDERS[mode].has(provider);
}

export function resolveCompactMode(args: {
  readonly harmony: unknown;
  readonly provider: string;
  readonly mode: string;
  readonly source: CompactSource;
  readonly config?: { readonly compactPromptMode?: unknown } | null;
  readonly env?: NodeJS.ProcessEnv;
  /** Asked before the study (searchStudy/studySource.ts) looks for more: thin material is then a reason to search, not to give up. */
  readonly beforeStudy?: boolean;
}): CompactMode | null {
  const { mode, source } = args;
  const target: CompactMode | null = mode === 'affiliate'
    ? ((source.articleType || 'shopping_review') === 'shopping_review' ? 'affiliate' : null)
    : OTHER_MODES.has(mode) ? mode as CompactMode : null;
  if (!target || !args.harmony || !compactPromptEnabled(target, args.provider, args.config, args.env)) return null;
  // Without material there is nothing to choose facts from; the long instruction has its own guard for that case.
  if (!args.beforeStudy && String(source.rawText || '').trim().length < MIN_MATERIAL_CHARS) return null;
  return target;
}

const productOf = (source: CompactSource, mode: CompactMode, price?: string) => (mode === 'affiliate'
  ? { name: source.productInfo?.name || source.title, price, spec: source.productSpec, reviews: source.productReviews } : undefined);

/** What the desk edit checks the finished article against: the same material, the writer's memo and the person's own request. */
export function deskContextFromSource(source: CompactSource, mode: CompactMode, price?: string): { readonly material: string; readonly memo: string; readonly request: string } {
  return {
    material: [mode === 'business' ? businessFacts(source.businessInfo) : '', compactMaterial({ rawText: String(source.rawText || ''), product: productOf(source, mode, price) })].filter(Boolean).join('\n\n'),
    memo: String(source.personalExperience ?? '').trim().slice(0, 4000),
    request: [userAuthoredPrompt(String(source.customPrompt ?? '').trim()).slice(0, 2000), hookBlock(source.hookHint)].filter(Boolean).join('\n\n'),
  };
}

export function buildCompactPromptFromSource(source: CompactSource, mode: CompactMode, extra: {
  readonly keyword?: string;
  readonly confirmedTitle?: string;
  readonly price?: string;
  readonly retryInstruction?: string;
  readonly provider?: string;
}): string {
  return buildCompactPrompt({
    mode,
    rawText: String(source.rawText || ''),
    keyword: extra.keyword,
    moreKeywords: Array.isArray(source.metadata?.keywords) ? source.metadata.keywords.slice(1).map(String) : [],
    category: source.categoryHint,
    summaryTable: source.includeSummaryTable !== false,
    originalTitle: source.title === extra.keyword ? '' : source.title,
    confirmedTitle: extra.confirmedTitle,
    customPrompt: source.customPrompt,
    memo: source.personalExperience,
    hookHint: source.hookHint,
    structureGuideBlock: source.structureGuideBlock,
    previousTitles: source.previousTitles,
    specOnly: mode === 'affiliate' && classifyAffiliateEvidence({ productReviews: source.productReviews }).reviewCount === 0 && !/실제 구매자 리뷰/.test(String(source.rawText || '')),
    toneStyle: source.toneStyle,
    sentenceEnding: isSentenceEnding(source.sentenceEnding) ? source.sentenceEnding : undefined,
    product: productOf(source, mode, extra.price),
    policyPrompt: mode === 'affiliate' ? voiceOnlyProfile(source.contentPolicyPrompt) : source.contentPolicyPrompt,
    searchBrief: homefeedSearchBrief(mode, source.homefeedSeo),
    publicInfo: shouldRequireFactTable({ ...source } as never),
    extraInstruction: extra.retryInstruction,
    engineNote: gptEngineNote(mode, extra.provider),
    study: source.searchStudy,
    stories: source.livedStories,
    searched: source.searchedWords,
    outfit: source.outfit,
    businessInfo: mode === 'business' ? buildBusinessInfoBlock(source.businessInfo ?? undefined, { title: source.title, primaryKeyword: extra.keyword, place: businessPlaceOf(source, extra.keyword) }) : '',
  });
}
