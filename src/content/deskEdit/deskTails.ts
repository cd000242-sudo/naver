/**
 * The same ending line after line (2026-12-30). In 474 ranked "~요" posts the same ending stands three times in a row at most in the middle
 * post, and nine in ten stay within seven; in 241 "~습니다" posts the nine-in-ten line is 21. Ours ran ten to fifteen. The run is counted
 * here, because told to count while writing the engine takes twice as long, and only lines past what people do are pointed out.
 */
import type { SentenceEnding } from '../sentenceEnding.js';

const TAIL_MARKS = /[\s.!?~…ㅋㅎㅠㅜㄷ;,^)\]]+$/u;
const KINDS: ReadonlyArray<readonly [name: string, pattern: RegExp]> = [
  ['~잖아요', /잖아요$/u], ['~거든요', /거든요$/u], ['~더라고요', /더라[고구]요$/u], ['~는데요', /[은는던한인운른큰진긴든린쁜된]데요$/u], ['~고요', /[고구]요$/u],
  ['~까요', /(?:까요|나요)$/u], ['~네요', /네요$/u], ['~죠', /(?:죠|지요)$/u], ['~대요', /(?:대요|래요)$/u], ['~세요', /세요$/u], ['~어요', /요$/u], ['~습니다', /니다$/u], ['~다', /다$/u],
];
/** The longest run nine ranked posts in ten stay within. Plain style is one ending by nature. */
const LONGEST: Readonly<Record<string, number>> = { '~어요': 7, '~습니다': 21 };
const SHOWN = 14;

export const longestRunOf = (tail: string): number => LONGEST[tail] ?? Infinity;

/** The small family of a sentence's ending; null when the words are somebody else's or the line breaks off in the middle. */
export function tailOf(sentence: string): string | null {
  const text = sentence.trim().replace(TAIL_MARKS, '');
  return !text || /["”'’]$/u.test(text) ? null : KINDS.find(([, pattern]) => pattern.test(text))?.[0] ?? null;
}

interface Run { readonly tail: string; readonly lines: readonly string[] }

/** Neighbouring sentences with one ending, headings and tables left out. A line that ends in nothing known does not break a run. */
export function tailRuns(article: string): readonly Run[] {
  const sentences = String(article || '').split('\n').map((line) => line.trim()).filter((line) => line && !/^[#|]/u.test(line)).flatMap((line) => line.split(/(?<=[.!?])\s+/u));
  return sentences.reduce<readonly Run[]>((runs, sentence) => {
    const tail = tailOf(sentence);
    if (!tail) return runs;
    const last = runs.at(-1);
    return last?.tail === tail ? [...runs.slice(0, -1), { tail, lines: [...last.lines, sentence] }] : [...runs, { tail, lines: [sentence] }];
  }, []);
}

export function findTailRunHints(article: string, ending?: SentenceEnding): string[] {
  if (ending === 'da') return [];
  return tailRuns(article).filter(({ tail, lines }) => lines.length > longestRunOf(tail)).map(({ tail, lines }) => {
    const other = ending === 'hamnida' ? '당연한 말은 "~죠"' : '당연한 말은 "~죠", 덧붙이는 말은 "~고요", 다음 줄을 깔아 두는 말은 "~는데요"';
    return `"${tail}"로 끝나는 문장이 ${lines.length}개 잇달아 나와 책 읽는 소리가 난다. 이 안에서 서너 곳만 바꾼다. 두 줄을 한 문장으로 잇거나, ${other}로 끝낸다. 직접 본 일이 아니면 "~더라고요"로 바꾸지 않는다. 뜻과 숫자는 그대로 둔다(말맛): ${lines.slice(0, SHOWN).map((line) => `"${line.slice(-32)}"`).join(', ')}`;
  });
}
