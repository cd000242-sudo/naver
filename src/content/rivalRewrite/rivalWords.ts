/**
 * The words the first page is looked up with (2027-01-01 owner: the mend stopped at "첫 화면의 글을 읽지 못했습니다"). An article made without
 * a typed keyword carries its own title as the keyword, and nobody else wrote that sentence: Naver had no post for it, so the card stood the
 * article next to nothing (average 0) and the mend had nobody to read. When too few posts answer, what the article is about is looked up.
 */
import { isGenericSceneToken, relevanceTokens, stemKorean } from '../../crawler/issueHarness/relevanceVocabulary.js';
import { squash } from '../deskEdit/deskPatch.js';

/** Fewer posts than this are no first page: the average would be one or two blogs. */
const ENOUGH_POSTS = 3;
/** A word the text keeps coming back to is what the article is about; one that stands in the title alone is the hook. */
const KEPT_TIMES = 2;

export interface ArticleWords { readonly title: string; readonly text: string }

/** Two words of the title the text returns to most, in the order of the title, then the first of them alone. */
export function subjectPhrases({ title, text }: ArticleWords): string[] {
  const body = text.toLowerCase();
  const words = [...new Set(relevanceTokens(title.replace(/[“”‘’…]/gu, ' ')).filter((word) => !isGenericSceneToken(word)).map(stemKorean))];
  const ranked = words.map((word, place) => ({ word, place, times: body.split(word).length - 1 }))
    .filter(({ times }) => times >= KEPT_TIMES)
    .sort((a, b) => b.times - a.times || a.place - b.place);
  const pair = ranked.slice(0, 2).sort((a, b) => a.place - b.place).map(({ word }) => word).join(' ');
  return [...new Set([pair, ranked[0]?.word ?? ''])].filter(Boolean);
}

/** The given keyword stays whenever enough posts answer to it. `titlesFor` is one cheap search: no post is opened. */
export async function wordsForFirstPage(
  keyword: string, article: ArticleWords, titlesFor: (words: string) => Promise<readonly string[]>,
): Promise<string> {
  const given = keyword.trim();
  const phrases = subjectPhrases(article).filter((words) => squash(words) !== squash(given));
  for (const words of [given, ...phrases].filter(Boolean)) {
    if ((await titlesFor(words)).length >= ENOUGH_POSTS) return words;
  }
  return given || (phrases[0] ?? '');
}
