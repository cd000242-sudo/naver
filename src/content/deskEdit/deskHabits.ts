/**
 * Pet phrases, counted (2026-12-26, owner: "it must never look like AI, whatever model wrote it").
 *
 * One person keeps one way of ending a sentence: in 208 ranked homefeed posts the main ending covers 84 lines in 100, in ours 64. The
 * instruction itself had asked for the mixture, so "~거든요" stood in 21 of our 24 articles against one ranked post in five, and blind
 * judges tied articles on eight subjects to one hand by that word alone. The limits below are what nine ranked posts in ten stay under.
 *
 * 2026-12-30: measured again on 960 ranked posts, sentence by sentence. "84 in 100" was the whole "~요" family; inside it people move
 * between 어요, 죠, 는데요 and 더라고요. The limits of those follow the new count and grow with the article (they are per 30 lines).
 */
const TAIL = String.raw`[\s.!?~…ㅋㅎㅠㅜㄷ;,^]*$`;

interface Habit { readonly name: string; readonly pattern: RegExp; readonly kept: number; readonly advice: string; /** The limit is for 30 lines and grows with a longer article. */ readonly grows?: true }

const SPEAK_PLAIN = '나머지는 이 글에서 제일 많이 쓴 말끝으로 바꾼다. 줄의 뜻은 그대로 둔다(말맛)';
const HABITS: readonly Habit[] = [
  { name: '"~거든요"', pattern: /거든요/u, kept: 2, advice: SPEAK_PLAIN, grows: true },
  { name: '"~고요"로 끊은 줄', pattern: new RegExp(`(?<!더라)(?<=[가-힣])고요${TAIL}`, 'u'), kept: 3, advice: SPEAK_PLAIN, grows: true },
  { name: '"~잖아요"', pattern: new RegExp(`잖아요${TAIL}`, 'u'), kept: 3, advice: SPEAK_PLAIN, grows: true },
  { name: '"~거예요"', pattern: new RegExp(`거예요${TAIL}`, 'u'), kept: 1, advice: SPEAK_PLAIN },
  { name: '"~는데요"로 끊은 줄', pattern: new RegExp(`데요${TAIL}`, 'u'), kept: 5, advice: SPEAK_PLAIN, grows: true },
  { name: '"~네요"', pattern: new RegExp(`네요${TAIL}`, 'u'), kept: 4, advice: SPEAK_PLAIN, grows: true },
  { name: '"~죠"', pattern: new RegExp(`죠${TAIL}`, 'u'), kept: 6, advice: SPEAK_PLAIN, grows: true },
  { name: '"~더라고요"', pattern: new RegExp(`더라[고구]요${TAIL}`, 'u'), kept: 5, advice: SPEAK_PLAIN, grows: true },
  { name: '"그런데", "근데"로 뒤집는 줄', pattern: /^(?:그런데|근데)(?=[\s,])/u, kept: 4, advice: '나머지는 그 말만 떼고 그냥 이어 말한다(말맛)' },
  // Allowing an open question made "I am not sure" the new closing line: five times in the first two articles (2026-12-26).
  { name: '"잘 모르겠다"', pattern: /모르겠(?:습니다|어요|네요|다|음|고|는데)/u, kept: 1, advice: '나머지는 그 말을 빼고 앞줄에서 그냥 다음 이야기로 간다(말맛)' },
  // Thinking in front of the fact has its own shortcut: four "if it were me" lines in one article (2026-12-26).
  { name: '"나라면", "나 같으면", "나라도"', pattern: /(?<![가-힣])(?:나|저)(?:라면|라도|였으면|였다면|\s같으면)(?=[\s,])/u, kept: 1, advice: '나머지는 그 말을 떼고 느낀 것을 바로 말한다(말맛)' },
  { name: '"~하면 됩니다"', pattern: /면\s*(?:됩니다|돼요|되죠|되고요)/u, kept: 2, advice: '설명서 말투다. 나머지는 그냥 그렇게 한다고 말한다(말맛)' },
  // Shopping: a flaw, then straight back to the sale, 2.6 times an article; real product posts and 212 homefeed posts have none.
  { name: '"저라면", "골라 드리면", "권해요", "그래도 저는"', pattern: /골라\s*드(?:리면|려요|릴게요)|저라면|권(?:해요|합니다)|그래도\s*저는|이쪽(?:이에요|입니다)/u, kept: 2, advice: '흠은 흠으로 두고, 나머지는 물건 이야기로 바로 말한다(말맛)' },
  { name: '"~마다 달라요", "다를 수 있어요"', pattern: /마다\s*(?:다르|달라|다를)|다를\s*수\s*있/u, kept: 1, advice: '뜨거움, 다칠 일, 세탁, 값에 붙은 것은 남기고 나머지는 그 토막만 떼고 말한다(말맛)' },
  { name: '까닭 없는 감상("마음에 남아요", "눈에 들어와요", "반가워요")', pattern: /눈에\s*(?:들어|띄)(?:와요|옵니다|온다|었어요|었습니다|어요)|(?:마음|기억|머리|귀)에\s*(?:자꾸\s*)?남(?:아요|습니다|는다|네요|죠)|반가(?:워요|웠)|인상(?:적|\s*깊)/u, kept: 1, advice: '나머지는 왜 그런지를 앞뒤 사실로 말한다(말맛)' },
  { name: '"아니 ~"로 시작하는 농담', pattern: /^아니[\s,]/u, kept: 1, advice: '나머지는 다른 말로 바꾼다(말맛)' },
];
const DATE = /\d+월\s*\d+일/gu;
const DATES_KEPT = 4;
const LIMIT_LINES = 30;
const LINES_SHOWN = 7;

const spoken = (line: string): string => line.replace(/["“][^"”]*["”]/gu, '');
const shown = (lines: readonly string[]): string => lines.slice(0, LINES_SHOWN).map((line) => `"${line.slice(0, 50)}"`).join(', ');

const RELAY_END = new RegExp(`(?:말했|답했|물었|전했|밝혔|덧붙였|고\\s?했)(?:어요|습니다|다|고요|죠)${TAIL}`, 'u');
/** Lines that only report who said what, quotation marks aside. */
export const countRelayEnds = (text: string): number => text.split('\n').filter((line) => RELAY_END.test(spoken(line.trim()))).length;
/** The second and later of neighbouring lines that only report who said what: 0.02 an article among the ranked, 0.3 in GPT's. */
const relayRuns = (lines: readonly string[]): string[] => lines.filter((line, i) => i > 0 && RELAY_END.test(spoken(line)) && RELAY_END.test(spoken(lines[i - 1] ?? '')));

/** Hints for the desk; empty when the article stays inside what people do. Words inside quotation marks are somebody else's and never count. */
export function findHabitHints(article: string): string[] {
  const lines = String(article || '').split('\n').map((line) => line.trim()).filter((line) => line && !/^[#|]/u.test(line));
  const habits = HABITS.flatMap(({ name, pattern, kept: base, advice, grows }) => {
    const kept = grows ? Math.max(base, Math.round((base * lines.length) / LIMIT_LINES)) : base;
    const hits = lines.filter((line) => pattern.test(spoken(line)));
    return hits.length > kept ? [`${name}: ${hits.length}번 나온다. ${kept === 1 ? '하나만' : `${kept}번까지만`} 두고 ${advice}: ${shown(hits)}`] : [];
  });
  const dated = lines.filter((line) => spoken(line).match(DATE));
  const dates = dated.length > DATES_KEPT
    ? [`"몇 월 며칠"이 ${dated.length}줄에 나온다. 일이 벌어진 날과 꼭 필요한 날만 두고, 나머지는 날짜를 떼거나 "그날", "이틀 뒤"로 잇는다. 셈이 틀릴 것 같으면 날짜만 뗀다(말맛): ${shown(dated)}`] : [];
  const relayed = relayRuns(lines);
  const relays = relayed.length > 0 ? [`"~라고 말했어요"로 끝나는 줄이 잇달아 나온다. 말은 문장 가운데 넣고 내 말로 끝낸다. 따옴표 안은 그대로 둔다(말맛): ${shown(relayed)}`] : [];
  return [...habits, ...dates, ...relays];
}
