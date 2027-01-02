/**
 * Which of several prices for one product holds (2027-01-02). One article read 2,850,000 won on the brand's own site and another 3,000,000 nine
 * days later; asked three times, the engine gave now one and now the other, and the list under the post contradicted the post. The day each
 * article was written is in the material, so the code settles it.
 */
import { wonIn } from './outfitWords.js';

/** "[2026-12-31 작성 · 1개월 전]" stands before the body it belongs to, in collected articles and in search snippets alike. */
const WRITTEN_ON = /\[(\d{4}-\d{2}-\d{2}) 작성/gu;
/** As far behind the name as its price is told. */
const REACH = 90;
/** A price further off than this belongs to something else, or to a part of it. */
const NEAR = 0.4;

const plain = (word: string): string => word.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
/** "이 코트는 국내 브랜드\n\n실리언레일의": spaces and broken lines are one. */
const spotsOf = (material: string, name: string): readonly number[] => {
  const words = name.split(/\s+/u).filter(Boolean).map(plain);
  return words.length > 0 ? [...material.matchAll(new RegExp(words.join('\\s*'), 'giu'))].map((spot) => (spot.index ?? 0) + spot[0].length) : [];
};

/** The price the latest dated article gives right after the product's name; `given` when no article does. */
export function latestPrice(material: string, name: string, given: number): number {
  if (given <= 0 || name.trim().length < 4) return given;
  const days = [...material.matchAll(WRITTEN_ON)].map((found) => ({ at: found.index ?? 0, day: found[1] }));
  const told = spotsOf(material, name).flatMap((at) => {
    const day = days.filter((one) => one.at < at).pop()?.day;
    const sum = wonIn(material.slice(at, at + REACH).replace(/\s+/gu, ' ')).find((one) => Math.abs(one - given) <= given * NEAR);
    return day && sum ? [{ day, sum }] : [];
  });
  return told.reduce<{ day: string; sum: number } | null>((last, one) => (!last || one.day > last.day ? one : last), null)?.sum ?? given;
}
