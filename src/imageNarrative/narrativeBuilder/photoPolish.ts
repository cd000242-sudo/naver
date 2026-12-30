/**
 * The last reading of a photo post: code finds the lines that read as a machine's or leave something out, the engine writes only those again,
 * and what comes back is read once more (2026-12-30; moved out of builder.ts).
 *
 * One round left two of five lines as they were: an answer that carries the same habit is refused, and the bad line stayed. Now the refused
 * ones are asked for a second time, and a sentence that still only describes the picture simply goes when its neighbours say something.
 */
import { businessFacts } from '../../content/compactPrompt/compactBusinessFacts.js';
import type { BusinessInfoPromptInput } from '../../content/businessInfoPromptBlock.js';
import { endingLineRule, endingToKeep, type SentenceEnding } from '../../content/sentenceEnding.js';
import { hasImageNarrativeContext } from '../context.js';
import { isBusinessMode } from '../sceneModes.js';
import type { ImageNarrativeContext, NarrativePlan } from '../types.js';
import { addMissingSentences, findMissing } from './photoAdd.js';
import { mendPhotoLines } from './photoMend.js';
import { closingWords, findWeakClosing, inviteOf, keepContact, withInvite } from './photoClosing.js';
import { findBorrowed, findCaptions, findMissingNotes, findMissingVoice, findOpenQuestions, toldBy, withoutCaptions } from './photoNotes.js';
import { photoNumbers, type PlacedArticle } from './photoPlacement.js';
import { describePhoto, koreanDate } from './photoPrompt.js';
import type { PhotoStudy } from './photoStudy.js';
import { findFlatLines } from './photoTails.js';
import { findEchoes, findMissingOffers, findOutsidePrices, findPhotoTells, sayWe, withoutLectures, withoutMeta, type PhotoLine, type PhotoTell } from './photoTells.js';

const ROUNDS = 2;

export interface PolishOptions {
  readonly toneStyle?: 'friendly' | 'formal' | 'casual';
  readonly sentenceEnding?: SentenceEnding;
  readonly context?: ImageNarrativeContext;
  readonly businessInfo?: BusinessInfoPromptInput;
  readonly photoOrder?: readonly string[];
  readonly signal?: AbortSignal;
}

export interface PhotoDraft {
  readonly introduction: string;
  readonly conclusion: string;
  readonly article: PlacedArticle;
}

/** The article line by line, in the words the repair call speaks: "2-1" is the first photo under the second heading. */
function linesOf({ introduction, conclusion, article }: PhotoDraft): PhotoLine[] {
  const body = article.sections.flatMap((section, s) => section.paragraphs.map(({ text }, p) => ({ key: `${s + 1}-${p + 1}`, text })));
  return [{ key: 'intro', text: introduction }, ...body, { key: 'end', text: conclusion }].filter(({ text }) => text);
}

const withLines = (draft: PhotoDraft, textOf: (key: string, before: string) => string): PhotoDraft => ({
  introduction: textOf('intro', draft.introduction),
  conclusion: textOf('end', draft.conclusion),
  article: { ...draft.article, sections: draft.article.sections.map((section, s) => ({ ...section, paragraphs: section.paragraphs.map((paragraph, p) => ({ ...paragraph, text: textOf(`${s + 1}-${p + 1}`, paragraph.text) })) })) },
});

const notesOf = (options: PolishOptions, between: string): string => (hasImageNarrativeContext(options.context) ? Object.values(options.context).filter(Boolean).join(between) : '');

/** Everything the article may say about the shop and the job, for the check and for the repair. */
export function factsOf(plan: NarrativePlan, options: PolishOptions): string {
  const numbers = photoNumbers(plan, options.photoOrder);
  return [notesOf(options, '\n'), isBusinessMode(plan.mode) ? businessFacts(options.businessInfo) : '', ...plan.orderedResults.map((item) => describePhoto(item, numbers.get(item.imageId)))].filter(Boolean).join('\n');
}

/** Notes, shop form and printed words only: a caption of the vision step is no licence to write "~하는 모습". */
export const factsWithoutCaptions = (plan: NarrativePlan, options: PolishOptions): string =>
  [notesOf(options, ' '), isBusinessMode(plan.mode) ? businessFacts(options.businessInfo) : '', ...plan.orderedResults.map((item) => item.result.visible_text ?? '')].join(' ');

/** One line, one entry, with every reason it was found for. */
function joinTells(tells: readonly PhotoTell[]): PhotoTell[] {
  const keys = [...new Set(tells.map(({ key }) => key))];
  return keys.map((key) => {
    const own = tells.filter((tell) => tell.key === key);
    return { key, why: own.map(({ why }) => why).join('. '), ...(own.some(({ grow }) => grow) ? { grow: true } : {}) };
  });
}

/** Line by line: the picture that stands above it, seen through `read`. */
const perPhoto = (article: PlacedArticle, plan: NarrativePlan, read: (result: NarrativePlan['orderedResults'][number]['result']) => string | undefined): ReadonlyMap<string, string> =>
  new Map(article.sections.flatMap((section, s) => section.paragraphs.flatMap(({ imageRef }, p) => {
    const item = plan.orderedResults.find(({ imageId }) => imageId === imageRef);
    const text = item ? read(item.result) : undefined;
    return text ? [[`${s + 1}-${p + 1}`, text] as const] : [];
  })));

function findTells(draft: PhotoDraft, plan: NarrativePlan, options: PolishOptions, study: PhotoStudy | null, own: string): PhotoTell[] {
  const business = isBusinessMode(plan.mode);
  const lines = linesOf(draft);
  const given = factsWithoutCaptions(plan, options);
  const shop = (): PhotoTell[] => [
    ...findOutside(lines, plan, options, study, own, draft.article),
    ...findMissingOffers([...perPhoto(draft.article, plan, ({ visible_text }) => visible_text)].map(([key, printed]) => ({ key, printed })), lines.map(({ text }) => text).join('\n'), koreanDate(new Date())),
    ...findMissingNotes([options.context?.notes, options.context?.hardPart, options.context?.lessNeeded, options.context?.paid && `든 돈 ${options.context.paid}`].filter(Boolean).join('\n'), lines),
    ...findMissingVoice(options.context, lines),
    ...findWeakClosing(lines, given, inviteOf(options.businessInfo, given, plan.mode === 'work')),
    ...findOpenQuestions(study?.questions ?? [], lines),
  ];
  return [...findPhotoTells(lines, given, business), ...findEchoes(lines.map((line) => (business && line.key === 'end' ? { ...line, text: closingWords(line.text) } : line)), given), ...(business ? shop() : [])];
}

/** What no answer may bring back in: another firm's price or sentence, a caption of the picture. */
function findOutside(lines: readonly PhotoLine[], plan: NarrativePlan, options: PolishOptions, study: PhotoStudy | null, own: string, article: PlacedArticle): PhotoTell[] {
  if (!isBusinessMode(plan.mode)) return [];
  const seen = perPhoto(article, plan, ({ description_ko }) => description_ko);
  return [...(study?.material ? findOutsidePrices(lines, own) : []), ...findCaptions(lines, seen, toldBy(options.context)), ...findBorrowed(study?.questions ?? [], lines)];
}

async function addMissing(draft: PhotoDraft, plan: NarrativePlan, options: PolishOptions, study: PhotoStudy | null, own: string, ending: string, ask: (prompt: string) => Promise<string>): Promise<PhotoDraft> {
  const lines = linesOf(draft);
  const missing = findMissing(lines, { mode: plan.mode, context: options.context, businessInfo: options.businessInfo });
  if (missing.length === 0) return draft;
  const given = factsWithoutCaptions(plan, options);
  const refuse = (line: PhotoLine): boolean => [...findOutside([line], plan, options, study, own, draft.article), ...findPhotoTells([line], given, true)].length > 0;
  const added = await addMissingSentences({ lines, missing, facts: own, ending, ask, refuse });
  console.log(`[NarrativeBuilder] 빠진 말 ${missing.length}가지 가운데 ${added.size}곳에 덧붙였습니다.`);
  return withLines(draft, (key, before) => added.get(key) ?? before);
}

export async function polishPhotoDraft(first: PhotoDraft, plan: NarrativePlan, options: PolishOptions, study: PhotoStudy | null, ask: (prompt: string) => Promise<string>): Promise<PhotoDraft> {
  const business = isBusinessMode(plan.mode);
  const own = factsOf(plan, options);
  const facts = [own, study?.material].filter(Boolean).join('\n\n');
  const ending = endingLineRule(endingToKeep({ chosen: options.sentenceEnding, article: linesOf(first).map(({ text }) => text).join('\n'), toneStyle: options.toneStyle }));
  // The camera's own words are in the facts; a line that is nothing else has to be written.
  const borrowed = first.article.sections.flatMap((section, s) => section.paragraphs.flatMap(({ imageRef }, p) =>
    (imageRef && first.article.borrowed.includes(imageRef) ? [{ key: `${s + 1}-${p + 1}`, why: '빠뜨린 사진이라 설명문만 있다. 이 사진 밑에 놓일 글을 한두 문장으로 쓴다' }] : [])));
  const shop = options.businessInfo;
  let draft = business ? { ...first, conclusion: keepContact(first.conclusion, shop) } : first;
  try {
    for (let round = 0; round < ROUNDS; round += 1) {
      const tells = joinTells([...(round === 0 ? [...borrowed, ...findFlatLines(linesOf(draft), options.sentenceEnding)] : []), ...findTells(draft, plan, options, study, own)]);
      if (tells.length === 0) break;
      const { article } = draft;
      const mended = await mendPhotoLines({ lines: linesOf(draft), tells, facts, ending, business, ask, refuse: (line) => findOutside([line], plan, options, study, own, article).length > 0 || (business && findWeakClosing([line], factsWithoutCaptions(plan, options)).length > 0) });
      console.log(`[NarrativeBuilder] 어색한 줄 ${tells.length}곳 가운데 ${mended.size}곳을 다시 썼습니다.`);
      if (mended.size === 0) break;
      draft = withLines(draft, (key, before) => mended.get(key) ?? before);
    }
    if (business) draft = await addMissing(draft, plan, options, study, own, ending, ask);
  } catch (error) {
    if (options.signal?.aborted) throw error;
    // The article is already written; a failed polish must not cost it.
    console.warn(`[NarrativeBuilder] 다듬기를 건너뜁니다(글은 그대로): ${(error as Error).message}`);
  }
  draft = withLines(draft, (_key, before) => withoutMeta(before));
  if (!business) return draft;
  const seen = perPhoto(draft.article, plan, ({ description_ko }) => description_ko);
  const name = options.businessInfo?.blogOwner === 'agency' ? undefined : options.businessInfo?.name;
  const [told, given] = [toldBy(options.context), factsWithoutCaptions(plan, options)];
  return withLines(draft, (key, before) => (key === 'end' ? keepContact(withInvite(sayWe(before, name), inviteOf(shop, given, plan.mode === 'work')), shop) : sayWe(withoutLectures(withoutCaptions({ key, text: before }, seen, told), given), name)));
}
