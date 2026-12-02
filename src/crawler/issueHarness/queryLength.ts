// src/crawler/issueHarness/queryLength.ts
// A search query the length a person types: the subject plus one or two keywords. Pure.
// [2026-12-02 measured, Daum image search] the five heading queries of one post found 1 · 0 · 0 · 0 · 1 pictures at
// eight to ten words and 10 · 4 · 10 · 0 · 6 at four to six. Image search matches every word, so each extra word
// removes results.

/** Words kept in one query, subject included. */
export const ISSUE_QUERY_MAX_WORDS = 5;

const wordsOf = (text: string): string[] => String(text || '').split(/\s+/).map((word) => word.trim()).filter(Boolean);

/**
 * Puts the subject in front when the query does not hold it, drops repeated words, and cuts to five words.
 * Subject words are never dropped; of the others the first ones stay (one-letter words go first), at least one.
 */
export function shortenIssueQuery(query: string, subject: string, maxWords: number = ISSUE_QUERY_MAX_WORDS): string {
  const queryText = wordsOf(query).join(' ');
  if (!queryText) return '';
  const subjectWords = wordsOf(subject);
  const anchored = !subjectWords.length || queryText.includes(subjectWords.join(' '));
  const ordered = anchored ? wordsOf(queryText) : [...subjectWords, ...wordsOf(queryText)];
  const unique = ordered.filter((word, index) => ordered.indexOf(word) === index);
  if (unique.length <= maxWords) return unique.join(' ');

  const isSubjectWord = (word: string): boolean => subjectWords.includes(word);
  const room = Math.max(1, maxWords - unique.filter(isSubjectWord).length);
  const extras = unique.filter((word) => !isSubjectWord(word));
  const substantial = extras.filter((word) => word.length >= 2);
  const kept = new Set((substantial.length ? substantial : extras).slice(0, room));
  return unique.filter((word) => isSubjectWord(word) || kept.has(word)).join(' ');
}
