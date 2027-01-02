/**
 * One-page writing instruction (2026-12-25, owner approved: homefeed and shopping; 2026-12-27: every text mode).
 *
 * Order matters: everything before the "[원본 텍스트]" marker is the same for every article of a mode (cacheable system part,
 * promptSplitter), everything after it belongs to this article. What the person typed comes right after the marker and is
 * repeated once at the very end, because the material in between can be 30,000 characters long.
 *
 * Pure function: no Electron, no config, no network, so the comparison runs (old vs new) use exactly what the app sends.
 */
import { DAILY_EDITORIAL_MARKER, buildRequestChecklistBlock, userAuthoredPrompt } from '../../contentRequestSections.js';
import { buildRequestedLengthReminder, parseRequestedBodyLength } from '../../contentRequestedLength.js';
import { COMPACT_FACT_RULES, COMPACT_PUBLIC_INFO_RULE, COMPACT_SHOPPING_LAW_RULES, COMPACT_SPEC_ONLY_RULE } from './compactFactRules.js';
import { stripMaterialRules } from './compactMaterial.js';
import { COMPACT_BUSINESS_RULES } from './compactBusinessRules.js';
import { COMPACT_CUSTOM_NOTE, COMPACT_INFO_RULES } from './compactInfoRules.js';
import { buildCompactOutputContract, isInfoMode, type CompactMode } from './compactOutput.js';
import { batchTitlesBlock, hookBlock, structureBlock } from './compactPersonChoices.js';
import { compactPolicyContext } from './compactRecentPosts.js';
import { resolveSentenceEnding, type SentenceEnding } from '../sentenceEnding.js';
import { buildHookBlock, buildStudyBlock, screenTitles } from '../searchStudy/studyBlock.js';
import type { SearchStudy } from '../searchStudy/studyTypes.js';
import type { LivedStory } from '../livedStories/livedStories.js';
import { buildStoryBlock } from '../livedStories/storyBlock.js';
import { endingCards, endingLine } from './compactEndings.js';
import { buildShapeBlock } from './compactShapes.js';
import { buildSearchedWordsBlock, type TitleWords } from '../shoppingTitle/shoppingTitleRules.js';
import { buildOutfitBlock } from '../outfitShopping/outfitBlock.js';
import type { OutfitFinds } from '../outfitShopping/outfitTypes.js';
import { COMPACT_ANGLE_RULES } from './compactAngleRules.js';
import { buildTitleShapeBlock } from './compactTitleShape.js';
import { buildUsedAnglesBlock } from './compactUsedAngles.js';
import { COMPACT_HOMEFEED_RULES, COMPACT_MEMO_RULE, COMPACT_SHOPPING_RULES, compactToneLine } from './compactVoiceRules.js';

export interface CompactPromptInput {
  readonly mode: CompactMode;
  readonly rawText: string;
  readonly keyword?: string;
  /** The rest of the keyword box, after the main one. */
  readonly moreKeywords?: readonly string[];
  /** Blog category the person picked for this post. */
  readonly category?: string;
  /** Shopping: a short fact table after the opening (the person's checkbox). */
  readonly summaryTable?: boolean;
  /** Title of the source article or the product name: a hint about the subject, not a title to copy. */
  readonly originalTitle?: string;
  /** The title the person fixed: used as is. */
  readonly confirmedTitle?: string;
  readonly customPrompt?: string;
  /** The writer's own experience, typed by the person. */
  readonly memo?: string;
  /** One to three opening lines the person typed. */
  readonly hookHint?: string;
  /** Shape of a post the person picked as a model. */
  readonly structureGuideBlock?: string;
  /** Titles written earlier in the same batch. */
  readonly previousTitles?: readonly string[];
  /** Shopping: not one buyer review was collected. */
  readonly specOnly?: boolean;
  readonly toneStyle?: string;
  /** The person's own choice; empty = the field decides (sentenceEnding.ts). */
  readonly sentenceEnding?: SentenceEnding;
  readonly product?: { readonly name?: string; readonly price?: string; readonly spec?: string; readonly reviews?: readonly string[] };
  readonly policyPrompt?: string;
  readonly searchBrief?: string;
  readonly publicInfo?: boolean;
  /** Tool warnings and retry instructions of this attempt. */
  readonly extraInstruction?: string;
  /** What only this engine needs to be told (compactGptNote.ts). */
  readonly engineNote?: string;
  /** What the result page and the gap study said (content/searchStudy). */
  readonly study?: SearchStudy | null;
  /** What people going through this really wrote (content/livedStories); it stands at the end of rawText. */
  readonly stories?: readonly LivedStory[] | null;
  /** Business posts: the filled-in business form, rendered. */
  readonly businessInfo?: string;
  /** Shopping: what people type into the search box for this product (content/shoppingTitle). */
  readonly searched?: TitleWords | null;
  /** Fashion: what the clothes are, where they are sold and for how much; it stands at the end of rawText. */
  readonly outfit?: OutfitFinds | null;
  readonly now?: Date;
}

const MATERIAL_MARKER = '[원본 텍스트]';
const MEMO_LIMIT = 4000;
const MORE_KEYWORDS_LIMIT = 6;
const clean = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
/** The marker splits the prompt in two; text from outside must not be able to add a second one. */
const defuse = (text: string): string => text.split(MATERIAL_MARKER).join('[원본]');

/** The editorial memo the homefeed pipeline appends: only its data line is kept, and only when it says something. */
function editorialMemo(customPrompt: string): string {
  const at = customPrompt.indexOf(DAILY_EDITORIAL_MARKER);
  if (at < 0) return '';
  const data = customPrompt.slice(at + DAILY_EDITORIAL_MARKER.length).split('\n').map((line) => line.trim()).filter((line) => /^\{.*\}$/u.test(line)).join('\n');
  return data && data !== '{}' ? data : '';
}

/** Reviews are about the option each buyer took, the price is one line for the whole page: without this note the post gave the
 *  page price to the option it recommended ("PRO is 64,000 won").
 *  [2026-12-31] The sum for two is worked out here: told only that the price "may not be for both", posts ended on "51,900 won may not
 *  be the price of two pairs", the line blind readers held against them most. */
const priceNote = (price: string): string => {
  const one = Number(price.replace(/[^\d]/gu, ''));
  return `(상품 페이지에 적힌 값. 어느 구성의 값인지는 적혀 있지 않다. 똑같은 것을 두 개 담으면 ${(one * 2).toLocaleString('ko-KR')}원)`;
};
const BARE_PRICE = /^[\d,]+\s*원$/u;
const BARE_PRICE_LINE = /^(가격:\s*)([\d,]+\s*원)[^\S\n]*$/gmu;
const priceLine = (price: string): string => `가격: ${price}${BARE_PRICE.test(price) ? ` ${priceNote(price)}` : ''}`;

function productBlock(product: CompactPromptInput['product'], rawText: string): string {
  if (!product) return '';
  // Reviews are listed only when the collected text does not already carry them.
  const reviews = (product.reviews ?? []).map(clean).filter((review) => review && !rawText.includes(review.slice(0, 40)));
  return [
    clean(product.name) && `상품: ${clean(product.name)}`,
    clean(product.price) && priceLine(clean(product.price)),
    clean(product.spec) && !rawText.includes(clean(product.spec).slice(0, 60)) && `상품 설명: ${clean(product.spec)}`,
    reviews.length && `산 사람들이 남긴 말:\n${reviews.map((review, index) => `${index + 1}. ${review}`).join('\n')}`,
  ].filter(Boolean).join('\n');
}

/** Everything the article may state: product facts and reviews that sit outside the collected text, then the text itself. */
export function compactMaterial(input: Pick<CompactPromptInput, 'product' | 'rawText'>): string {
  const collected = stripMaterialRules(clean(input.rawText));
  const rawText = input.product ? collected.replace(BARE_PRICE_LINE, (_, label: string, price: string) => `${label}${price} ${priceNote(price)}`) : collected;
  return [productBlock(input.product, rawText), rawText].filter(Boolean).join('\n\n');
}

function moreKeywordsLine(input: CompactPromptInput): string {
  const main = clean(input.keyword);
  const words = [...new Set((input.moreKeywords ?? []).map(clean))].filter((word) => word && word !== main).slice(0, MORE_KEYWORDS_LIMIT);
  return words.length === 0 ? '' : `[같이 찾는 말] ${words.join(', ')}\n이 이야기에 맞는 말만 본문에 한 번씩 자연스럽게 쓴다. 안 맞는 말은 버린다.`;
}

function requestBlock(input: CompactPromptInput): string {
  const custom = clean(input.customPrompt);
  const asked = userAuthoredPrompt(custom);
  const memo = editorialMemo(custom);
  return [
    asked && `[사용자가 직접 적은 부탁 — 사실 규칙만 빼고 위의 모든 규칙보다 먼저]\n${asked}`,
    memo && `[편집 메모 — 방향만 참고하고, 사실은 자료에서 확인한다]\n${memo}`,
  ].filter(Boolean).join('\n\n');
}

function closingBlock(input: CompactPromptInput): string {
  const custom = clean(input.customPrompt);
  const asked = userAuthoredPrompt(custom);
  const length = parseRequestedBodyLength(custom);
  return [
    asked && `[다시 확인 — 사용자가 직접 적은 부탁]\n${asked.slice(0, 2000)}`,
    asked && buildRequestChecklistBlock(custom),
    length && buildRequestedLengthReminder(length),
    clean(input.engineNote),
    clean(input.extraInstruction) && `[이번 글에만 해당하는 안내]\n${clean(input.extraInstruction)}`,
    // Nothing here may ask for a rewrite: "read it again and fix the line lengths" doubled the thinking time.
    '이제 바로 쓴다. JSON 하나만 낸다.',
  ].filter(Boolean).join('\n\n');
}

export function buildCompactPrompt(input: CompactPromptInput): string {
  const now = input.now ?? new Date();
  const today = `${now.getFullYear()}년 ${now.getMonth() + 1}월 ${now.getDate()}일`;
  const shopping = input.mode === 'affiliate';
  const homefeed = input.mode === 'homefeed';
  const info = isInfoMode(input.mode);
  // In the custom mode the person's own instruction decides the shape; dealt cards would argue with it.
  const ownRules = input.mode === 'custom' && Boolean(userAuthoredPrompt(clean(input.customPrompt)));
  const policy = compactPolicyContext(input.policyPrompt);
  const memo = clean(input.memo).slice(0, MEMO_LIMIT);
  const summaryTable = !homefeed && input.summaryTable !== false;
  const ending = resolveSentenceEnding({ chosen: input.sentenceEnding, toneStyle: input.toneStyle, category: input.category });
  const seed = [clean(input.keyword), clean(input.originalTitle), today, policy.recent].join('|');
  const system = [
    shopping ? COMPACT_SHOPPING_RULES : info ? COMPACT_INFO_RULES : `${COMPACT_HOMEFEED_RULES}\n\n${COMPACT_ANGLE_RULES}`,
    input.mode === 'business' && COMPACT_BUSINESS_RULES,
    COMPACT_FACT_RULES,
    shopping && COMPACT_SHOPPING_LAW_RULES,
    buildCompactOutputContract(input.mode, summaryTable),
  ].filter(Boolean).join('\n\n');
  const user = [
    `오늘은 ${today}이다.`,
    compactToneLine(input.toneStyle),
    ownRules && COMPACT_CUSTOM_NOTE,
    requestBlock(input),
    clean(input.confirmedTitle) && `[정해진 제목] "${clean(input.confirmedTitle)}"\n사용자가 정한 제목이다. selectedTitle 에 그대로 쓰고, 글 전체가 이 제목에 답한다. 후보 하나는 이 제목으로 둔다.`,
    clean(input.keyword) && `[찾는 말] ${clean(input.keyword)}\n글은 이 이야기 하나만 다룬다. 자료에 섞여 있는 다른 사건, 다른 상품은 쓰지 않는다${shopping ? '(견주려고 모아 둔 [같은 종류로 같이 뜨는 상품]만 예외)' : ''}. ${info ? '이 말로 찾아온 사람이 자기 이야기인 줄 알게 제목 앞쪽에 자연스럽게 넣고, 본문에서는 억지로 되풀이하지 않는다.' : shopping ? '' : '이 말로 찾아온 사람이 알아볼 이름은 제목에 남기고, 검색어를 그대로 베낀 제목은 쓰지 않는다.'}`,
    shopping && !clean(input.confirmedTitle) && buildSearchedWordsBlock(input.searched),
    moreKeywordsLine(input),
    clean(input.category) && `[블로그 카테고리] ${clean(input.category)}`,
    clean(input.originalTitle) && !clean(input.confirmedTitle) && `[원래 제목] ${clean(input.originalTitle)}`,
    hookBlock(input.hookHint),
    memo && `[글쓴이 메모]\n${COMPACT_MEMO_RULE}\n${JSON.stringify(memo)}`,
    clean(input.businessInfo),
    buildStoryBlock(input.stories, shopping ? 'shopping' : input.mode === 'business' ? 'shop' : info ? 'search' : 'feed', { hasMemo: Boolean(memo), inMaterial: true }),
    info ? buildStudyBlock(input.study, today) : homefeed && buildHookBlock(input.study),
    buildOutfitBlock(input.outfit),
    clean(input.searchBrief),
    input.publicInfo && COMPACT_PUBLIC_INFO_RULE,
    shopping && input.specOnly && COMPACT_SPEC_ONLY_RULE,
    policy.recent,
    batchTitlesBlock(input.previousTitles, policy.recent),
    structureBlock(input.structureGuideBlock),
    ownRules ? input.sentenceEnding && endingLine(ending, endingCards(ending, input.mode)[0]) : buildShapeBlock(input.mode, seed, summaryTable, ending, Boolean(input.sentenceEnding)),
    homefeed && !clean(input.confirmedTitle) && buildTitleShapeBlock(seed, String(input.rawText || ''), policy.recent, input.previousTitles),
    // A searched-for post sees the result page in its study block; without one, the collected titles have to do.
    (homefeed || (info && !input.study?.screen)) && buildUsedAnglesBlock(input.rawText, screenTitles(input.study)),
    policy.rest,
    `[자료 — 표시(✔ ⚠)와 번호(S01)는 읽을 때만 참고하고 글에 옮기지 않는다. ⚠ 는 한 곳만 말한 값이다]\n${compactMaterial(input)}\n[자료 끝]`,
    closingBlock(input),
  ].filter((block): block is string => Boolean(block)).map(defuse).join('\n\n');
  return `${system}\n\n${MATERIAL_MARKER}\n${user}`;
}
