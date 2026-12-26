/**
 * Lines that add nothing (2026-12-26): what has been told is told again, or a question nobody asked is answered.
 *
 * GPT puts two facts side by side and then says both once more as a remark ("he came with heavy makeup, and at home he looked after his
 * skin"). A sentence counts when everything it names was named before it, numbers included, and it has nobody's words in it. In 212
 * ranked homefeed posts that is 0.4 an article and nine in ten carry one at most.
 */
const JOSA = /(?:으로|에서|에게|한테|까지|부터|처럼|이랑|이나|보다|에는|에도|은|는|이|가|을|를|의|에|로|와|과|도|만|랑)$/u;
const VERB_END = /(?:다|요|죠|네|까|지|고|서|면|데|게|던|한|할|된|될|인|는|은|을|며|자|려|니|럼)$/u;
const QUOTED = /["“”‘’']/u;
/** Money to pay, days to keep, heat and washing are repeated on purpose. */
const NEEDED = /마감|신청|접수|기한|까지\s*(?:내|신청|접수)|환불|반품|세탁|뜨거|화상|감전|주의|병원|신고|문의/u;
/** Anything said about guilt or rumour is there to be fair to somebody. */
const FAIRNESS = /혐의|의혹|논란|수사|재판|소송|고소|고발|부정|입증|폭로|루머|소문|열애|이혼|사실이\s*아/u;
/** The same names with a "not" are a new fact. */
const DENIED = /않|못\s*(?:했|하|한)|아니|아닙|안\s+[가-힣]/u;
const MIN_THINGS = 3;
const SENTENCE_END = /(?:다|요|죠|네|까|음|함|임|듯|지)[\s.!?~…ㅋㅎㅠㅜ;^]*$|[.!?…]\s*$/u;

const thingsIn = (text: string): string[] => [...new Set(text.replace(/[^가-힣A-Za-z0-9\s]/gu, ' ').split(/\s+/u)
  .map((word) => ({ word, stem: word.replace(JOSA, '') }))
  .filter(({ word, stem }) => stem.length >= 2 && (stem !== word || !VERB_END.test(word)))
  .map(({ stem }) => stem))];

/**
 * "It cannot be told from that alone", "that is not to say there was none". "I cannot conclude" and "this does not mean" are left out:
 * ranked posts use them to stay fair, and in a story about an accusation that line is the one that must not go.
 */
const UNASKED = /(?:없었던|아닌)\s*(?:건|것은)\s*아[니닙닌]|(?:만으로는|까지는|만\s*보고는?|만\s*가지고는?)[^"“”]{0,24}(?:수\s*(?:는|가)?\s*없|어렵|이르)|(?:장담할|짐작할)\s*수는?\s*없|두고\s*(?:볼|봐야)|지켜볼\s*일|(?:기록|말|이야기|숫자|집계)(?:이|가)\s*(?:서로\s*)?엇갈/u;

export const findUnasked = (lines: readonly string[]): string[] => sentencesOf(lines)
  .filter((sentence) => UNASKED.test(sentence) && !QUOTED.test(sentence) && !NEEDED.test(sentence) && !FAIRNESS.test(sentence));

/** Lines joined until one of them ends a sentence: phone posts break one sentence over two to four lines. */
function sentencesOf(lines: readonly string[]): readonly string[] {
  return lines.reduce<readonly string[]>((done, line) => {
    const last = done[done.length - 1];
    return last !== undefined && !SENTENCE_END.test(last) ? [...done.slice(0, -1), `${last}\n${line}`] : [...done, line];
  }, []);
}

/** `lines` of the body in reading order, without titles, tables and blank lines. */
export function findRepeats(lines: readonly string[]): string[] {
  const sentences = sentencesOf(lines);
  return sentences.filter((sentence, i) => {
    if (QUOTED.test(sentence) || NEEDED.test(sentence) || FAIRNESS.test(sentence) || DENIED.test(sentence) || /[?？]\s*$/u.test(sentence)) return false;
    const things = thingsIn(sentence);
    const before = sentences.slice(0, i).join(' ');
    return things.length >= MIN_THINGS && things.every((thing) => before.includes(thing));
  });
}
