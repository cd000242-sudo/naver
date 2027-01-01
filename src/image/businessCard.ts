// src/image/businessCard.ts
// [2026-12-30] The shop's contact card in its article. [2027-01-01, owner: "make the card like this one - one in the middle, one at the
// end"] It was a table under a headline; it is now a dark card of the usual business-card shape.
//
// Only what the owner typed in the shop form is shown. The card is 960px wide and a phone shows it at about 0.4 of that size, so every
// letter is drawn two and a half times as large as it should be on a phone. The markup: businessCardHtml.ts.
import type { BusinessInfoPromptInput } from '../content/businessInfoPromptBlock.js';
import { visitArea, visitsCustomers } from '../content/businessVisit.js';

export interface BusinessCardRow { readonly label: string; readonly value: string; readonly main?: boolean }
/** Data URLs. A JPEG has a background of its own, a PNG is a cut-out (renderer/modules/businessCardPicture.ts). */
export interface BusinessCardPictures { readonly face?: string; readonly logo?: string }
export interface BusinessCard {
  readonly name: string;
  /** What the shop does, and where. */
  readonly lines: readonly string[];
  /** "대표 김한결" as title and name; null when nobody is named. */
  readonly manager: { readonly title: string; readonly name: string } | null;
  readonly rows: readonly BusinessCardRow[];
  readonly call: string;
  readonly ask: string;
}
export type CardPlace = 'middle' | 'end';

const LONG_ADDRESS = 34;
/** Longer than this breaks over two lines in the big letters of the main row. */
const LONG_FOR_MAIN = 18;

const textOf = (value: unknown): string => (typeof value === 'string' || typeof value === 'number' ? String(value).replace(/\s+/gu, ' ').trim() : '');

/** Digits typed in one go get their dashes. A number the owner already divided stays as it is. */
export function phoneWithDashes(value: string): string {
  if (!/^\d+$/u.test(value)) return value;
  const shapes: ReadonlyArray<readonly [RegExp, string]> = [
    [/^(02)(\d{3,4})(\d{4})$/u, '$1-$2-$3'],
    [/^(050\d)(\d{3,4})(\d{4})$/u, '$1-$2-$3'],
    [/^(1[568]\d{2})(\d{4})$/u, '$1-$2'],
    [/^(0\d{2})(\d{3,4})(\d{4})$/u, '$1-$2-$3'],
  ];
  const shape = shapes.find(([pattern]) => pattern.test(value));
  return shape ? value.replace(shape[0], shape[1]) : value;
}

/** An address as people say it: no "https://", and only the site when the rest is long. */
function shortUrl(value: string): string {
  const bare = value.replace(/^https?:\/\/(?:www\.)?/iu, '').replace(/\/+$/u, '');
  return /^https?:/iu.test(value) && bare.length > LONG_ADDRESS ? bare.split(/[/?#]/u)[0] : bare;
}

/** The last word is the name, whatever stands before it the title. */
function managerOf(text: string): BusinessCard['manager'] {
  const words = text.split(' ').filter(Boolean);
  return words.length === 0 ? null : { title: words.slice(0, -1).join(' '), name: words[words.length - 1]! };
}

/** After which heading the card in the middle stands; -1 = the article is too short for two, or the owner wants one at the end only. */
export function middleCardAfter(headings: number, info: unknown): number {
  const onlyEnd = (info as { readonly cardPlaces?: unknown } | null | undefined)?.cardPlaces === 'end';
  return onlyEnd || headings < 3 ? -1 : Math.ceil(headings / 2) - 1;
}

/** Null when there is no way to reach the shop: a card without a contact is of no use. */
export function businessCardOf(info: unknown): BusinessCard | null {
  if (!info || typeof info !== 'object') return null;
  const own = info as Readonly<Record<string, unknown>>;
  const name = textOf(own.name);
  const phone = phoneWithDashes(textOf(own.phone));
  const kakao = shortUrl(textOf(own.kakao));
  if (!phone && !kakao) return null;
  const rows: BusinessCardRow[] = [
    { label: '전화', value: phone, main: true },
    { label: '카카오톡', value: kakao, main: !phone && kakao.length <= LONG_FOR_MAIN },
    { label: '운영시간', value: textOf(own.hours) },
    { label: '주소', value: textOf(own.address) },
    { label: '팩스', value: phoneWithDashes(textOf(own.fax)) },
    { label: '메일', value: textOf(own.email) },
    { label: '홈페이지', value: shortUrl(textOf(own.researchUrl)) },
  ].filter((row) => row.value);
  const ways = [phone && '전화', kakao && '카카오톡'].filter(Boolean).join('나 ');
  const region = own.serviceArea === 'nationwide' ? '' : textOf(own.region);
  const shop = info as BusinessInfoPromptInput;
  const call = visitsCustomers(shop) ? `${visitArea(shop) || '계신 곳으로'} 달려갑니다` : '';
  return { name: name || '문의 안내', manager: managerOf(textOf(own.manager)), call, lines: [textOf(own.industry), region].filter(Boolean), rows, ask: `${call ? '' : '궁금한 점은 '}${ways}${phone && !kakao ? '' : '으'}로 편하게 ${call ? '문의' : '연락'} 주세요` };
}
