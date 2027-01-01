/**
 * The title of a business post names the place it is about (2026-12-31).
 *
 * The writer is told so (COMPACT_BUSINESS_TITLE) and later passes may still shorten it back to the city, so the finished title is read
 * once more: a district, a neighbourhood or the kind of place the person wrote and the title lost goes back in where it belongs. Nothing
 * is added that nobody wrote, and a title is not made longer than the search page shows.
 */
import { measureTitleWidth, resolveTitleLengthRange } from '../titleLengthPolicy.js';
import type { JobPlace } from './jobPlace.js';

const squash = (text: string): string => String(text ?? '').replace(/\s+/gu, '').toLowerCase();

/** Every word of the search is in the title, whatever the spacing. */
export function carriesWords(title: string, keyword: string): boolean {
  const said = squash(title);
  const parts = String(keyword ?? '').split(/\s+/u).map(squash).filter(Boolean);
  return parts.length > 0 && parts.every((part) => said.includes(part));
}

const CITY_TAIL = /^(?:특별자치시|특별시|광역시|시)(?=\s|,|$)/u;

/** `added` behind `prev`, or before `next`, or in front of everything. */
function insert(title: string, added: string, prev: string, next: string): string {
  if (prev) {
    const start = title.indexOf(prev) + prev.length;
    const end = start + (CITY_TAIL.exec(title.slice(start))?.[0].length ?? 0);
    const tail = title.slice(end);
    return `${title.slice(0, end)} ${added}${/^[\s,.?!]|^$/u.test(tail) ? '' : ' '}${tail}`;
  }
  const at = next ? title.indexOf(next) : 0;
  return `${title.slice(0, at)}${added} ${title.slice(at)}`;
}

/** The region names of the shop leave the title; a title that would be nothing without them stays. */
export function titleWithoutPlace(title: string, place: JobPlace): string {
  const names = [place.city, place.gu, place.dong, ...place.areas.flatMap((area) => area.split(/\s+/u))].filter((name) => name.length >= 2);
  const said = new Set(names.flatMap((name) => [name, `${name}시`, `${name}광역시`, `${name}특별시`]));
  const made = String(title ?? '').split(/\s+/u).filter((word) => !said.has(word.replace(/,$/u, ''))).join(' ').trim();
  return made.length >= 8 ? made : String(title ?? '').trim();
}

export function placeTitle(title: string, place: JobPlace): string {
  const start = String(title ?? '').trim();
  if (!start || !(place.city || place.gu || place.dong)) return start;
  const max = Math.max(resolveTitleLengthRange('business').max, measureTitleWidth(start));
  const order = [place.gu.startsWith(place.city) && place.gu ? '' : place.city, place.gu, place.dong, place.site];
  // "부산 하수구막힘" for a job in 부산진구: the district says the city as well.
  const cityOnly = place.gu && place.city && place.gu.startsWith(place.city) && !start.includes(place.gu) ? new RegExp(`${place.city}(?:광역시|시)?(?=\\s|,)`, 'u') : null;
  const swapped = cityOnly ? start.replace(cityOnly, place.gu) : start;
  let made = measureTitleWidth(swapped) <= max ? swapped : start;
  // What people search by comes first; the kind of place is the first to be left out when there is no room.
  for (const i of [1, 2, 0, 3]) {
    const word = order[i]!;
    if (!word || made.includes(word) || (i === 3 && place.complex && made.includes(place.complex))) continue;
    const prev = order.slice(0, i).reverse().find((one) => one && made.includes(one)) ?? '';
    const next = order.slice(i + 1).find((one) => one && made.includes(one)) ?? '';
    const longer = insert(made, word, prev, next);
    if (measureTitleWidth(longer) <= max) made = longer;
  }
  return made.replace(/\s{2,}/gu, ' ').trim();
}
