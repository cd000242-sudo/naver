/**
 * What the writer of a shopping post is told about the words people type, and how a finished title is read for them (2027-01-01).
 *
 * The words have to be there; where they stand is left to the sentence. Measured the same day on 169 first-page titles: the upper half opens
 * with the searched words no more often than the lower half (42 and 47 in 100). A first version that forced them to the front lost to the
 * older titles in a blind comparison (clicked 14 of 90, called awkward 43 times against 11).
 */
import { squash, type SearchedWords } from './searchedWords.js';

export interface TitleWords extends SearchedWords {
  /** Titles shown for the first word right now; the new title stands among them. */
  readonly titles?: readonly string[];
}

const TITLES_SHOWN = 8;
const TITLE_CHARS = 60;

/** Every part of one of the words is in the title, whatever the spacing. */
export function carriesWords(title: string, words: readonly string[]): boolean {
  const said = squash(title);
  return words.some((word) => {
    const parts = word.split(/\s+/u).map(squash).filter(Boolean);
    return parts.length > 0 && parts.every((part) => said.includes(part));
  });
}

export function buildSearchedWordsBlock(found: TitleWords | null | undefined): string {
  if (!found || found.words.length === 0) return '';
  const titles = (found.titles ?? []).map((title) => title.replace(/\s+/gu, ' ').trim().slice(0, TITLE_CHARS)).filter(Boolean).slice(0, TITLES_SHOWN);
  return [
    `[검색창에서 사람들이 치는 말 — 오늘 네이버 검색창에서 확인한 것]\n${found.words.map((word) => `- ${word}`).join('\n')}`,
    '제목 후보 셋은 저마다 이 가운데 하나를 이어진 그대로 품는다. 자리는 말이 가장 자연스러운 곳이고, 조사를 살려 문장 안에 녹인다(낱말만 앞에 툭 붙이지 않는다). 장면과 궁금한 것이 먼저고 이 말은 그 장면의 물건 이름이다. 이 상품과 안 맞는 말, 이 글이 답해 주지 않는 말은 고르지 않는다. 고른 제목의 그 말은 글 첫머리에도 한 번 자연스럽게 나온다.',
    found.unknownBrand && `"${found.unknownBrand}"은(는) 검색창에서 이 물건과 같이 치는 사람이 없는 이름이다. 제목에는 넣지 않고 본문에서 알려 준다.`,
    titles.length >= 3 && `지금 "${found.words[0]}"(으)로 떠 있는 제목들이다. 네 제목은 이 사이에 섞여 뜬다.\n${titles.map((title) => `- ${title}`).join('\n')}\n같은 말을 품고도 저 제목들에는 없는 장면이나 물음이 보이는 것을 고른다. 저 제목의 문장이나 값, 사연은 가져오지 않는다.`,
  ].filter(Boolean).join('\n');
}
