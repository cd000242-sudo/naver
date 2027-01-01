/**
 * 「손님이 찾는 글감」: what the customers of a trade type and ask, as topics that can be written at once (2027-01-01).
 *
 * Measured the same day with two posts of one drain shop, 16 blind readings: a customer still working it out alone chose the helpful post
 * 8 of 8 times, one who needs somebody today chose the shop post 8 of 8. So both kinds are offered and the card says which it is.
 * A word that does not stand in the search box and a sentence that does not stand in the question are dropped, never shown.
 */
import type { AskedPost } from '../../crawler/livedStories/askedPosts.js';
import { squash } from '../deskEdit/deskPatch.js';
import { buildCardPrompt, buildLookupPrompt, ASKS, HELP_CARDS, HIRE_CARDS, type NeedsShop, type TypedWords } from './needsPrompts.js';
import { needsRequest } from './needsRequest.js';

export interface NeedsQuote { readonly said: string; readonly url: string }
export interface NeedsCard {
  readonly kind: 'help' | 'hire';
  readonly trouble: string;
  readonly who: string;
  readonly typed: readonly string[];
  readonly quotes: readonly NeedsQuote[];
  readonly fear: string;
  readonly tips: readonly string[];
  readonly shop: string;
  readonly askShop: string;
  readonly keyword: string;
  readonly title: string;
  readonly photo: string;
  /** Goes into the request box as it is. */
  readonly request: string;
  /** Searches a month, only with the person's own search-ad key. */
  readonly monthly?: number;
}
export interface NeedsDeps {
  readonly ask: (prompt: string) => Promise<string>;
  readonly typedFor: (name: string) => Promise<readonly string[]>;
  readonly readPosts: (word: string) => Promise<readonly AskedPost[]>;
  readonly monthlyOf?: (word: string) => Promise<number | null>;
  /** 0 words, 1 search box, 2 questions, 3 topics. */
  readonly onStep?: (step: number, note: string) => void;
  readonly signal?: AbortSignal;
  readonly log?: (line: string) => void;
}
export interface NeedsResult { readonly cards: readonly NeedsCard[]; readonly words: number; readonly questions: number }

const TAG = '[손님이 찾는 글감]';
const PERSONAL = /https?:|www\.|\d{2,4}-\d{3,4}-\d{4}|01\d{9}|@/u;
const SAID = { min: 6, max: 110 } as const;

function readJson(reply: string): Record<string, unknown> {
  const text = String(reply || '');
  const [start, end] = [text.indexOf('{'), text.lastIndexOf('}')];
  if (start < 0 || end <= start) return {};
  try { return JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>; } catch { return {}; }
}
const line = (value: unknown, max = 160): string => (typeof value === 'string' ? value : '').replace(/\s+/gu, ' ').trim().slice(0, max);
const lines = (value: unknown, count: number, max?: number): string[] => (Array.isArray(value) ? value : []).map((item) => line(item, max)).filter(Boolean).slice(0, count);

export function readLookup(reply: string): { readonly names: readonly string[]; readonly asks: readonly string[] } {
  const raw = readJson(reply);
  const tidy = (value: unknown, count: number): string[] => [...new Set(lines(value, count * 2, 40).map((word) => word.replace(/["'“”?#]/gu, '').trim()))].filter((word) => word.length >= 2).slice(0, count);
  return { names: tidy(raw.names, 12), asks: tidy(raw.asks, ASKS) };
}

/** Cards whose every "typed" and "said" stands in the source. A topic nobody types is no topic. */
export function readCards(reply: string, words: ReadonlySet<string>, posts: readonly AskedPost[]): readonly NeedsCard[] {
  const { cards } = readJson(reply);
  return (Array.isArray(cards) ? cards : []).flatMap((item: Record<string, unknown> | null) => {
    const typed = lines(item?.typed, 4, 60).filter((word) => words.has(word));
    const [trouble, title, tips] = [line(item?.trouble), line(item?.title, 80), lines(item?.tips, 4)];
    if (typed.length === 0 || !trouble || !title || tips.length === 0) return [];
    const wanted = line(item?.keyword, 60);
    const quotes = (Array.isArray(item?.quotes) ? item.quotes : []).flatMap((quote: Record<string, unknown> | null) => {
      const post = posts[Number(quote?.post) - 1];
      const said = line(quote?.said, 400);
      const stands = post && said.length >= SAID.min && said.length <= SAID.max && !PERSONAL.test(said) && squash(`${post.title} ${post.body}`).includes(squash(said));
      return stands ? [{ said, url: post.url }] : [];
    }).slice(0, 2);
    const card = {
      kind: item?.kind === 'hire' ? 'hire' as const : 'help' as const, trouble, title, tips, typed, quotes, who: line(item?.who), fear: line(item?.fear), shop: line(item?.shop),
      askShop: line(item?.askShop), photo: line(item?.photo), keyword: typed.includes(wanted) ? wanted : typed[0]!,
    };
    return [{ ...card, request: needsRequest(card) }];
  }).slice(0, HELP_CARDS + HIRE_CARDS);
}

/** Two at a time: thirty-two at once were cut off by the server (askedPosts.ts). */
async function inPairs<T, R>(items: readonly T[], work: (item: T) => Promise<R>, signal?: AbortSignal): Promise<R[]> {
  const done: R[] = [];
  for (let at = 0; at < items.length; at += 2) {
    signal?.throwIfAborted();
    done.push(...await Promise.all(items.slice(at, at + 2).map(work)));
  }
  signal?.throwIfAborted();
  return done;
}

/** Throws with words for the screen when there is nothing to show. */
export async function findCustomerNeeds(shop: NeedsShop, deps: NeedsDeps, shown: readonly string[] = []): Promise<NeedsResult> {
  const { signal, onStep = () => undefined, log = console.log } = deps;
  onStep(0, '');
  const { names, asks } = readLookup(await deps.ask(buildLookupPrompt(shop)));
  signal?.throwIfAborted();
  if (names.length === 0) throw new Error('찾아볼 말을 고르지 못했습니다. 하는 일을 조금 더 풀어 적고 다시 눌러 주세요.');
  onStep(1, '');
  const typed: TypedWords[] = await inPairs(names, async (name) => ({ name, list: await deps.typedFor(name).catch(() => []) }), signal);
  const words = new Set(typed.flatMap(({ list }) => list));
  if (words.size === 0) throw new Error('네이버 검색창 말을 읽지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.');
  onStep(2, `검색창에 치는 말 ${words.size}개를 모았습니다`);
  const read = (await inPairs(asks, (word) => deps.readPosts(word).catch(() => [] as readonly AskedPost[]), signal)).flat();
  // The same question is often posted twice, word for word.
  const posts = read.filter(({ url, body }, i) => read.findIndex((other) => other.url === url || other.body === body) === i);
  onStep(3, `지식인 질문 ${posts.length}개를 읽었습니다`);
  const cards = readCards(await deps.ask(buildCardPrompt(shop, typed.filter(({ list }) => list.length > 0), posts, shown)), words, posts);
  signal?.throwIfAborted();
  if (cards.length === 0) throw new Error('글감을 고르지 못했습니다. 잠시 뒤 다시 눌러 주세요.');
  log(`${TAG} 검색창 말 ${words.size}개, 지식인 질문 ${posts.length}개에서 글감 ${cards.length}개를 골랐습니다.`);
  const { monthlyOf } = deps;
  if (!monthlyOf) return { cards, words: words.size, questions: posts.length };
  const counts = await inPairs(cards, ({ keyword }) => monthlyOf(keyword).catch(() => null), signal);
  return { cards: cards.map((card, i) => (counts[i] ? { ...card, monthly: counts[i]! } : card)), words: words.size, questions: posts.length };
}
