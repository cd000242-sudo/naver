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

/** The pieces of `word` that start a word in the text, in order, chosen so that they spell as much of it as possible. */
function piecesIn(body: string, word: string): string[] {
  const text = ` ${body.replace(/[^가-힣A-Za-z0-9]+/gu, ' ')}`;
  const best: number[] = [0];
  const cut: (number | null)[] = [null];
  for (let end = 1; end <= word.length; end += 1) {
    let value = best[end - 1];
    let from: number | null = null;
    for (let start = 0; start <= end - MIN_PIECE; start += 1) {
      const candidate = best[start] + end - start;
      if (candidate > value && text.includes(` ${word.slice(start, end)}`)) { value = candidate; from = start; }
    }
    best.push(value);
    cut.push(from);
  }
  const pieces: string[] = [];
  for (let end = word.length; end > 0;) {
    const start = cut[end];
    if (start === null) { end -= 1; continue; }
    pieces.unshift(word.slice(start, end));
    end = start;
  }
  return pieces;
}

const isJoined = (word: string): boolean => word.length >= MIN_JOINED_LENGTH && /^[가-힣]+$/u.test(word);

/**
 * True when the text speaks of `word`: it holds the word as is, or, for a long joined word, it holds the
 * opening piece (the place, brand or person that makes the keyword specific) and more than half of the subject.
 */
export function mentionsTopicWord(body: string, word: string): boolean {
  if (!word) return false;
  if (body.includes(word)) return true;
  if (!isJoined(word)) return false;
  const subject = subjectOf(word);
  const pieces = piecesIn(body, subject);
  return pieces.length > 0 && subject.startsWith(pieces[0]) && pieces.join('').length * 2 > subject.length;
}

/**
 * The keyword spelled the way this text spells it: "태백눈꽃열차예약" → "태백 눈꽃열차 예약".
 * Words the text holds as is, or does not speak of at all, stay untouched.
 */
export function spellKeywordLike(body: string, keyword: string): string {
  return keyword.split(/\s+/u).map((word) => (
    !isJoined(word) || body.includes(word) || !mentionsTopicWord(body, word) ? word : piecesIn(body, word).join(' ')
  )).join(' ');
}
