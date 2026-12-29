/**
 * What code can count and a reader only feels: the same line ending over and over, reviews read out one after another, one name
 * repeated in every line. The writer is told NOT to count (it doubles the thinking time), so the app counts the finished article and
 * hands the desk the exact lines. Pure functions, no I/O. A hint is a suggestion: the desk still decides, deskPatch.ts still checks.
 */
import type { DeskMode } from './deskPrompt.js';
import { findShopTells, withoutStory } from './deskShopTells.js';
import { findMachineTells } from './deskTells.js';

/** Ending → how many of it a whole article can carry before it is heard as a tic. */
const ENDING_LIMITS: ReadonlyArray<readonly [name: string, ending: RegExp, limit: number]> = [
  ['~거든요', /거든요$/, 3],
  ['~더라고요', /더라고요$/, 2],
  ['~잖아요', /잖아요$/, 2],
  ['~네요', /네요$/, 4],
  ['~셈이죠', /셈(?:이죠|이네요|이에요|입니다|이고요|이라)$/, 2],
];
/** "They say …": what someone else told, read out. A shopping article carries a few besides the one buyer's story, not more. */
export const RELAY_LINE = /(?:대요|래요|답니다|다네요|다고\s*(?:해요|하네요|합니다|하더라고요)|(?:다|라)는\s*(?:분|말|평|후기)[^\n]*|분(?:이|도)\s*(?:있|계)[^\n]*)$/;
const RELAY_LIMIT: Readonly<Record<DeskMode, number>> = { affiliate: 3, homefeed: 4, seo: 2, mate: 2, business: 1, custom: 3 };
/**
 * Lines one article can carry and a blog cannot: written side by side, six of eight homefeed posts announced their opinion with the
 * same line, five named "a blog" as the source, and all five shopping posts closed on "just right for you" (blind judges, 2026-12-26).
 */
const TICS: ReadonlyArray<readonly [pattern: RegExp, advice: string, mode?: DeskMode]> = [
  [/생각은\s*(?:이렇|이래)|저는\s*이렇게\s*(?:봐|봅|생각)/, '의견을 예고만 하는 줄이다. 그 줄을 빼고 생각부터 바로 말한다'],
  [/(?:한|어느|어떤)\s*(?:블로그|기사)(?:가|는|에서|에는)(?=\s|$)|(?:적은|적어\s*둔|본)\s*(?:글|기사)(?:도|이|가)?\s*(?:하나\s*)?있/, '어디서 읽었는지 말하는 줄이다. 내용만 말하고, 어림한 값이면 "누가 어림해 본 값"이라고만 한다'],
  [/솔직(?:히|하게)\s*말|딱\s*맞는\s*(?:물건|옷|제품|상품|분)|딱인\s*(?:게|물건|제품)|이\s*글은\s*그런/, '파는 글마다 나오는 말이다. 그 사람의 처지나 이 물건만의 까닭으로 바꿔 말한다', 'affiliate'],
];
/** One buyer's complaint stays in the article, but "someone said" three to five times a post turns it into a reading of reviews. */
const ONE_PERSON: Readonly<Record<DeskMode, string>> = {
  affiliate: '한 사람만 말한 흠은 "~대요"로 짧게 둔다',
  homefeed: '한 사람만 말했거나 걸리는 점을 알리는 줄은 둔다',
  ...Object.fromEntries((['seo', 'mate', 'business', 'custom'] as const).map((mode) => [mode, '한 사람만 말한 값이면 어림한 값이라고 밝힌다'])) as Record<'seo' | 'mate' | 'business' | 'custom', string>,
};
const NAME_LIMIT = 5;
const MAX_LISTED = 6;
const MAX_HINTS = 9;

const bare = (line: string): string => line.replace(/[\s.!?~…ㅋㅎㅠㅜ"”'’)]+$/u, '');
const listed = (lines: readonly string[]): string => lines.slice(0, MAX_LISTED).map((line) => `"${line.slice(0, 40)}"`).join(', ');

/** Two words in a row that come back again and again ("그린 스트라이프"): a person would say "이 색" the second time. */
function repeatedName(lines: readonly string[]): readonly [string, number] | null {
  const counts = new Map<string, number>();
  for (const line of lines) {
    const words = line.replace(/["“”'‘’.,!?~…]/gu, ' ').split(/\s+/).filter(Boolean);
    words.slice(0, -1).forEach((word, i) => {
      const next = String(words[i + 1]).replace(/(?:으로|에서|이에요|예요|은|는|이|가|을|를|의|에|로|와|과|도|만|라)$/u, '');
      if (!/^[가-힣A-Za-z]{2,}$/u.test(word) || !/^[가-힣A-Za-z]{2,}$/u.test(next)) return;
      const pair = `${word} ${next}`;
      counts.set(pair, (counts.get(pair) ?? 0) + 1);
    });
  }
  const [top] = [...counts].sort((a, b) => b[1] - a[1]);
  return top && top[1] >= NAME_LIMIT ? top : null;
}

export function findDeskHints(article: string, mode: DeskMode): string[] {
  const lines = String(article || '').split('\n').map((line) => line.trim()).filter((line) => line && !line.startsWith('#'));
  const endings = ENDING_LIMITS.flatMap(([name, ending, limit]) => {
    const hits = lines.filter((line) => ending.test(bare(line)));
    return hits.length > limit ? [`"${name}"로 끝나는 줄이 ${hits.length}개다. ${limit}개쯤 남기고 다른 말끝으로 바꾼다: ${listed(hits)}`] : [];
  });
  const heard = mode === 'affiliate' ? withoutStory(article).split('\n').map((line) => line.trim()).filter((line) => line && !line.startsWith('#')) : lines;
  const relays = heard.filter((line) => RELAY_LINE.test(bare(line)));
  const relay = relays.length > RELAY_LIMIT[mode]
    ? [`남의 말을 옮기는 줄이 ${relays.length}개다. 확인된 일이거나 여럿이 말한 것은 바로 말하는 줄로 바꾼다. ${ONE_PERSON[mode]}: ${listed(relays)}`] : [];
  const tics = TICS.flatMap(([pattern, advice, only]) => {
    const hits = only && only !== mode ? [] : lines.filter((line) => pattern.test(line));
    return hits.length ? [`${advice}: ${listed(hits)}`] : [];
  });
  const name = repeatedName(lines);
  const repeated = name ? [`"${name[0]}"이 ${name[1]}번 나온다. 처음과 꼭 필요한 곳만 남기고 "이 색", "그 말"처럼 바꿔 부른다`] : [];
  const shop = mode === 'affiliate' ? findShopTells(article) : [];
  return [...shop, ...findMachineTells(article, mode).hints, ...relay, ...tics, ...endings, ...repeated].slice(0, MAX_HINTS);
}
