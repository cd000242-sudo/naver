/**
 * Pet phrases, counted (2026-12-26, owner: "it must never look like AI, whatever model wrote it").
 *
 * One person keeps one way of ending a sentence: in 208 ranked homefeed posts the main ending covers 84 lines in 100, in ours 64. The
 * instruction itself had asked for the mixture, so "~거든요" stood in 21 of our 24 articles against one ranked post in five, and blind
 * judges tied articles on eight subjects to one hand by that word alone. The limits below are what nine ranked posts in ten stay under.
 */
const TAIL = String.raw`[\s.!?~…ㅋㅎㅠㅜㄷ;,^]*$`;

interface Habit { readonly name: string; readonly pattern: RegExp; readonly kept: number; readonly advice: string }

const SPEAK_PLAIN = '나머지는 이 글에서 제일 많이 쓴 말끝으로 바꾼다. 줄의 뜻은 그대로 둔다(말맛)';
const HABITS: readonly Habit[] = [
  { name: '"~거든요"', pattern: /거든요/u, kept: 1, advice: SPEAK_PLAIN },
  { name: '"~고요"로 끊은 줄', pattern: new RegExp(`[가-힣]고요${TAIL}`, 'u'), kept: 3, advice: SPEAK_PLAIN },
  { name: '"~거예요"', pattern: new RegExp(`거예요${TAIL}`, 'u'), kept: 1, advice: SPEAK_PLAIN },
  { name: '"~는데요"로 끊은 줄', pattern: new RegExp(`데요${TAIL}`, 'u'), kept: 4, advice: SPEAK_PLAIN },
  { name: '"~네요"', pattern: new RegExp(`네요${TAIL}`, 'u'), kept: 4, advice: SPEAK_PLAIN },
  { name: '"~죠"', pattern: new RegExp(`죠${TAIL}`, 'u'), kept: 5, advice: SPEAK_PLAIN },
  { name: '"~더라고요"', pattern: new RegExp(`더라[고구]요${TAIL}`, 'u'), kept: 3, advice: SPEAK_PLAIN },
  { name: '"그런데", "근데"로 뒤집는 줄', pattern: /^(?:그런데|근데)(?=[\s,])/u, kept: 2, advice: '나머지는 그 말만 떼고 그냥 이어 말한다(말맛)' },
  { name: '"아니 ~"로 시작하는 농담', pattern: /^아니[\s,]/u, kept: 1, advice: '나머지는 다른 말로 바꾼다(말맛)' },
];
const DATE = /\d+월\s*\d+일/gu;
const DATES_KEPT = 4;
const LINES_SHOWN = 7;

const spoken = (line: string): string => line.replace(/["“][^"”]*["”]/gu, '');
const shown = (lines: readonly string[]): string => lines.slice(0, LINES_SHOWN).map((line) => `"${line.slice(0, 50)}"`).join(', ');

/** Hints for the desk; empty when the article stays inside what people do. Words inside quotation marks are somebody else's and never count. */
export function findHabitHints(article: string): string[] {
  const lines = String(article || '').split('\n').map((line) => line.trim()).filter((line) => line && !line.startsWith('#'));
  const habits = HABITS.flatMap(({ name, pattern, kept, advice }) => {
    const hits = lines.filter((line) => pattern.test(spoken(line)));
    return hits.length > kept ? [`${name}: ${hits.length}번 나온다. ${kept === 1 ? '하나만' : `${kept}번까지만`} 두고 ${advice}: ${shown(hits)}`] : [];
  });
  const dated = lines.filter((line) => spoken(line).match(DATE));
  const dates = dated.length > DATES_KEPT
    ? [`"몇 월 며칠"이 ${dated.length}줄에 나온다. 일이 벌어진 날과 꼭 필요한 날만 두고, 나머지는 날짜를 떼거나 "그날", "이틀 뒤"로 잇는다. 셈이 틀릴 것 같으면 날짜만 뗀다(말맛): ${shown(dated)}`] : [];
  return [...habits, ...dates];
}
