/**
 * What a full answer holds: each wattage with its value, every paper by name (2026-12-30).
 *
 * The editor lists them from the briefing, the quoted posts and the material. An engine also fills lists from memory, so an item stays only
 * when its numbers and most of its words really stand together in one of those texts, and a value found in a single post alone is dropped:
 * nobody else confirms it, and the look-up can still bring it back.
 */
import type { CitedPost } from './citedStudy.js';

const MAX_NEEDS = 6;
const NEED_CHARS = 90;
/** How far apart the pieces of one item may stand in a text. */
const NEAR = 400;

const plain = (text: string): string => text.replace(/(\d),(?=\d{3})/gu, '$1').replace(/\s+/gu, ' ');
const numbersOf = (text: string): readonly string[] => plain(text).match(/\d+(?:\.\d+)?/gu) ?? [];
/** The stem is enough: endings change between texts. */
const wordsOf = (text: string): readonly string[] => (text.match(/[가-힣]{2,}|[A-Za-z]{2,}/gu) ?? []).map((word) => word.slice(0, 2));

function holdsNear(source: string, item: string): boolean {
  const [numbers, words] = [numbersOf(item), wordsOf(item)];
  const inside = (part: string): boolean => {
    const own = new Set(numbersOf(part));
    return numbers.every((number) => own.has(number)) && words.filter((word) => part.includes(word)).length * 2 >= words.length;
  };
  if (numbers.length === 0) return words.length > 0 && inside(source);
  const [longest] = [...numbers].sort((a, b) => b.length - a.length);
  for (let at = source.indexOf(longest); at >= 0; at = source.indexOf(longest, at + 1)) {
    if (inside(source.slice(Math.max(0, at - NEAR), at + NEAR))) return true;
  }
  return false;
}

export function needsWithSource(raw: unknown, posts: readonly CitedPost[], others: { readonly briefing: readonly string[]; readonly material: string }): readonly string[] {
  const items = (Array.isArray(raw) ? raw : []).map((item) => (typeof item === 'string' ? item.replace(/\s+/gu, ' ').trim().slice(0, NEED_CHARS) : '')).filter(Boolean);
  const known = [others.briefing.join('\n'), others.material].map(plain);
  const bodies = posts.map(({ body }) => plain(body));
  return items.filter((item) => known.some((text) => holdsNear(text, item)) || bodies.filter((body) => holdsNear(body, item)).length >= (numbersOf(item).length > 0 ? 2 : 1)).slice(0, MAX_NEEDS);
}

/** Items the collected material does not hold yet: the checks after writing compare the article with the material, and only with that. */
export function needsMaterial(lines: ReadonlyArray<{ readonly question: string; readonly needs: readonly string[] }>, material: string): string {
  const own = plain(material);
  const added = lines.flatMap(({ question, needs }) => {
    const fresh = needs.filter((item) => !holdsNear(own, item));
    return fresh.length > 0 ? [`"${question}" — ${fresh.join(' / ')}`] : [];
  });
  return added.length > 0 ? `[검색 화면의 AI 답과 거기 뽑힌 글들이 같이 말하는 사실]\n${added.join('\n')}` : '';
}
