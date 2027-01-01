/**
 * Reads a keyword that people type without spaces ("태백눈꽃열차예약") the way a document writes it
 * ("태백산 눈꽃 열차 … 예약").
 *
 * [2027-01-01] LEWORD hands such keywords over exactly as they were searched. Every relevance gate
 * looked for the whole string, so all 60 search results for "태백눈꽃열차예약" were thrown away as
 * 0% relevant and the article was written from a 2017 answer. Across six such keywords only 0 to 2
 * of 60 results contained the joined form.
 */

/** Shorter words are ordinary nouns and are matched whole. */
const MIN_JOINED_LENGTH = 5;
const MIN_PIECE = 2;
/** What people append to any subject. "예약" or "기본정보" in a document says nothing about its subject. */
const GENERIC_TAIL =
  /(?:기본정보|정보|예약|예매|신청|접수|지원|방법|기간|일정|시간표?|대상|자격|조건|금액|가격|비용|요금|후기|추천|코스|순위|비교|정리|조회|발표|확인)$/u;
/** A subject shorter than this is left alone: cutting it would leave an everyday word. */
const MIN_SUBJECT_LENGTH = 4;

/** "재혼황후기본정보" → "재혼황후", "청년월세지원신청" → "청년월세". */
function subjectOf(word: string): string {
  let subject = word;
  for (;;) {
    const shorter = subject.replace(GENERIC_TAIL, '');
    if (shorter === subject || shorter.length < MIN_SUBJECT_LENGTH) return subject;
    subject = shorter;
  }
}

/** Longest non-overlapping pieces of `word` that start a word in the text; `lead` = the first piece opens the keyword. */
function coverage(body: string, word: string): { ratio: number; lead: boolean } {
  const text = ` ${body.replace(/[^가-힣A-Za-z0-9]+/gu, ' ')}`;
  const starts = (from: number, to: number): boolean => text.includes(` ${word.slice(from, to)}`);
  const lead = starts(0, MIN_PIECE);
  const best: number[] = [0];
  for (let end = 1; end <= word.length; end += 1) {
    let value = best[end - 1];
    for (let from = 0; from <= end - MIN_PIECE; from += 1) {
      const candidate = best[from] + end - from;
      if (candidate > value && starts(from, end)) value = candidate;
    }
    best.push(value);
  }
  return { ratio: best[word.length] / word.length, lead };
}

/**
 * True when the text speaks of `word`: it holds the word as is, or, for a long joined word, it holds the
 * opening piece (the place, brand or person that makes the keyword specific) and more than half of the subject.
 */
export function mentionsTopicWord(body: string, word: string): boolean {
  if (!word) return false;
  if (body.includes(word)) return true;
  if (word.length < MIN_JOINED_LENGTH || !/^[가-힣]+$/u.test(word)) return false;
  const { ratio, lead } = coverage(body, subjectOf(word));
  return lead && ratio > 0.5;
}
