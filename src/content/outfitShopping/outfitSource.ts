/**
 * Finds out what the clothes of a fashion post are, where they are sold and for how much, before the post is written (2027-01-02, owner:
 * "do not only describe the clothes; find where to buy them and what they cost"). Runs beside the study of the result page and never
 * stops an article: whatever could not be found is simply not told.
 */
import { parseShelfCards } from '../../crawler/shelf/shelfCards.js';
import type { ReadPage } from '../../crawler/shelf/shelfSection.js';
import { narrowSearchQueries } from '../searchQueryNarrowing.js';
import type { FoundDocument, StudyDeps } from '../searchStudy/searchStudy.js';
import { searchWith, type StudyWiring } from '../searchStudy/studySource.js';
import { outfitMaterial } from './outfitBlock.js';
import { alikeOffers, sameOffers } from './outfitOffers.js';
import { buildOutfitPrompt, outfitArticles, parseOutfit } from './outfitPrompt.js';
import { isOutfitPost } from './outfitTopic.js';
import { wonIn } from './outfitWords.js';
import type { OutfitFinds, OutfitPiece, WornPiece } from './outfitTypes.js';

const ASK_SUBSCRIPTION_MS = 150_000;
const ASK_API_MS = 45_000;
const ASK_MAX_TOKENS = 1_600;
const ARTICLE_SEARCH_MS = 35_000;
const ARTICLES_EACH = 3;
/** One computer opens only so many shopping pages for one post. */
const MAX_PAGES = 8;
const LANES = 2;
const GAP_MS = 400;
/** Somebody was seen in these clothes, so the product names are in the news. */
const SEEN_ON = /공항|출국|입국|사복|착장|시상식|레드\s?카펫|화보|(?:입은|신은|멘|든|쓴|착용)/u;

export interface OutfitDeps {
  readonly ask: (prompt: string) => Promise<string>;
  readonly search: StudyDeps['search'];
  readonly readPage: ReadPage;
  readonly now?: Date;
  readonly gapMs?: number;
  readonly log: (line: string) => void;
}

const dayOf = (now: Date): string => `${now.getFullYear()}년 ${now.getMonth() + 1}월 ${now.getDate()}일`;
export const articleQueries = (keyword: string): readonly string[] => (SEEN_ON.test(keyword) ? [`${keyword} 제품`, `${keyword} 브랜드 가격`] : [`${keyword} 브랜드 가격`]);

/** The brand is not said twice: "프라다" + "프라다 에메 백". */
const productQuery = (piece: WornPiece): string => (!piece.brand || !piece.name ? '' : piece.name.includes(piece.brand) ? piece.name : `${piece.brand} ${piece.name}`);

async function searchArticles(keyword: string, deps: OutfitDeps): Promise<string> {
  const deadlineAt = Date.now() + ARTICLE_SEARCH_MS;
  const found = await Promise.all(articleQueries(keyword).map((query) => deps.search(query, { max: ARTICLES_EACH, deadlineAt }).catch((): readonly FoundDocument[] => [])));
  return found.flat().map((doc, at) => `[더 찾아본 자료 ${at + 1}] ${doc.title}\n${doc.body}`).join('\n');
}

/** Each page once, the very products first, a few at a time. */
async function readPages(queries: readonly string[], deps: OutfitDeps): Promise<ReadonlyMap<string, string>> {
  const wanted = [...new Set(queries.filter(Boolean))].slice(0, MAX_PAGES);
  const lane = async (first: number): Promise<ReadonlyArray<readonly [string, string]>> => {
    const mine = wanted.filter((_, at) => at % LANES === first);
    return mine.reduce<Promise<ReadonlyArray<readonly [string, string]>>>(async (before, query) => {
      const read = await before;
      if (read.length > 0) await new Promise((resolve) => { setTimeout(resolve, deps.gapMs ?? GAP_MS); });
      return [...read, [query, await deps.readPage(query).catch(() => '')] as const];
    }, Promise.resolve([]));
  };
  return new Map((await Promise.all(Array.from({ length: LANES }, (_, first) => lane(first)))).flat());
}

const worthTelling = (piece: OutfitPiece): boolean => piece.same.length > 0 || piece.alike.length > 0 || piece.price !== '' || (piece.brand !== '' && piece.name !== '');

export async function findOutfit({ keyword, material }: { readonly keyword: string; readonly material: string }, deps: OutfitDeps): Promise<OutfitFinds | null> {
  const today = dayOf(deps.now ?? new Date());
  const more = await searchArticles(keyword, deps);
  const all = [material, more].filter(Boolean).join('\n');
  const articles = outfitArticles(all, keyword);
  if (!articles) return null;
  const answer = parseOutfit(await deps.ask(buildOutfitPrompt({ keyword, articles, today })), all);
  if (!answer) return null;
  const pages = await readPages([...answer.pieces.map(productQuery), ...answer.pieces.map(({ like }) => like)], deps);
  const pieces = answer.pieces.map((piece): OutfitPiece => {
    const same = sameOffers(parseShelfCards(pages.get(productQuery(piece)) ?? '', { oversea: true }), piece);
    const ownPrice = Math.min(...wonIn(piece.price), ...same.map(({ price }) => price));
    return { ...piece, same, alike: alikeOffers(parseShelfCards(pages.get(piece.like) ?? ''), piece, Number.isFinite(ownPrice) ? ownPrice : 0) };
  }).filter(worthTelling);
  deps.log(`[옷 정보] 옷 ${answer.pieces.length}가지, 같은 제품 ${pieces.filter(({ same }) => same.length > 0).length}가지, 비슷한 옷 ${pieces.filter(({ alike }) => alike.length > 0).length}가지의 값과 파는 곳을 찾았습니다`);
  return pieces.length > 0 ? { look: answer.look, readOn: today, pieces } : null;
}

interface OutfitSource {
  readonly rawText?: string;
  readonly title?: string;
  readonly contentMode?: unknown;
  readonly categoryHint?: string;
  readonly outfit?: OutfitFinds | null;
}

const realPage: ReadPage = async (query) => (await import('../../crawler/shelf/shelfSection.js')).readSearchPage(query);

export async function outfitFor(source: OutfitSource, wiring: StudyWiring, given: Partial<OutfitDeps> = {}): Promise<OutfitFinds | null> {
  if (source.outfit !== undefined || process.env.BLN_OUTFIT_SHOP === '0') return source.outfit ?? null;
  const log = wiring.log ?? console.log;
  const mode = String(source.contentMode ?? '');
  if (!isOutfitPost({ mode, keyword: wiring.keyword, title: source.title, category: source.categoryHint })) return null;
  try {
    const route = given.ask ? null : await wiring.resolveRoute();
    const ask = given.ask ?? (route ? (prompt: string) => route.callModel(prompt, { maxTokens: ASK_MAX_TOKENS, timeoutMs: route.subscription ? ASK_SUBSCRIPTION_MS : ASK_API_MS, signal: wiring.signal }) : null);
    if (!ask) return null;
    log('[옷 정보] 브랜드, 제품 이름, 값, 파는 곳을 찾습니다');
    const queries = narrowSearchQueries(wiring.keyword);
    const keyword = queries[1] || queries[0] || wiring.keyword.trim() || String(source.title ?? '');
    return await findOutfit({ keyword, material: String(source.rawText ?? '') }, {
      search: searchWith({ mode: wiring.mode, credentials: wiring.credentials }, log), readPage: realPage, log, ...given, ask,
    });
  } catch (error) {
    log(`[옷 정보] 건너뜁니다: ${String((error as Error)?.message || error).split('\n')[0].slice(0, 100)}`);
    return null;
  }
}

/** What was found stands in the material as well: the guards that check names and prices read only that. */
export const withOutfit = <T extends OutfitSource>(source: T, outfit: OutfitFinds | null): T =>
  (!outfit || source.outfit ? source : { ...source, outfit, rawText: [String(source.rawText ?? '').trim(), outfitMaterial(outfit)].filter(Boolean).join('\n\n') });
