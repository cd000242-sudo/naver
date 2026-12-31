/**
 * How much of what makes people press can be seen in a title by its letters alone (2026-12-31).
 *
 * The homefeed picked between title candidates by the number of lecture devices. Held against 610 stories (the title that rose and those
 * about the same story that did not, both cut to 33 letters), that count put the risen title ahead 38 times in a hundred, behind 21 and
 * tied 41. This score, its weights set on one half of the stories, came 63 / 23 / 15 on the other half. It orders candidates; it never
 * rejects a title and never makes one be written again.
 */
import { hasConcealedIdentity } from '../homefeedTitleHookFloor.js';

/** One sign may be chance; from here on a gap decides (a title at or above it stood 2.9 times as often among the risen). */
export const PRESS_CLEAR_GAIN = 2;
/** The rivals of the count were cut this short, so nothing after it was ever measured. */
const SEEN_LETTERS = 33;

const MUTTER = /(?:했네|겠네|이네|었네|았네|졌네|렸네|갔네|왔네|있네|없네|나네|하네|였네|었구나|구나|군요|할 듯|일 듯|어야지|였나|었나|았나|했나|했더니)(?=\s*(?:\.\.|…|[.!~]|$|\s))|(?:^|\s)(?:이 정도면|얼마나|역시|진짜|진심|괜히|어쩐지|하필|굳이|차라리)(?=\s)/u;
const VERDICT = /압승|완승|폭망|못 ?살[렸린]|살려낸|찰떡|레전드|최고|최악|워스트|베스트|씹어먹|올킬|기강|넘사벽|다 ?했네|끝났다|망했|이겼|졌다/u;
const SIDE = /버린|버리고|내쫓|쫓겨|내친|낭비|망친|망쳤|어지럽|나가라|고작|겨우|커녕|아깝|아까운|우습|뒤통수|배신|손절|혼나야|잔인|어이없|당한|당했/u;
const STATUS = /\d+(?:세|살)|\d0대|여배우|남배우|(?:그|이|한|걸그룹|아이돌) ?(?:배우|가수|멤버|연예인)|연예인|여가수|출신/u;
const GUIDE = /정리|줄거리|프로필|일정|가격|방법|관계도|몇부작|등장인물|출연진|예고|재방송/u;
const EMPTY_POINTER = /이유|까닭|정체|전말|비밀|진실|무슨 ?일/u;

interface Sign { readonly name: string; readonly weight: number; readonly test: (seen: string, spoken: string) => boolean }

/** `spoken` is the title without what stands in quotation marks: a question somebody asked is not the title asking. */
const SIGNS: readonly Sign[] = [
  { name: '인용', weight: 1, test: (seen) => /["“”][^"“”]{2,}/u.test(seen) },
  { name: '범주로 가림', weight: 1, test: (_seen, spoken) => hasConcealedIdentity(spoken) },
  { name: '말줄임', weight: 1, test: (seen) => /\.\.|…/u.test(seen) },
  { name: '결국', weight: 1, test: (_seen, spoken) => spoken.includes('결국') },
  { name: '처지', weight: 1, test: (_seen, spoken) => STATUS.test(spoken) },
  { name: '혼잣말', weight: 2, test: (_seen, spoken) => MUTTER.test(spoken) },
  { name: '판정', weight: 2, test: (_seen, spoken) => VERDICT.test(spoken) },
  { name: '나무라기', weight: 2, test: (seen) => SIDE.test(seen) },
  { name: '쉼표로 이음', weight: -2, test: (_seen, spoken) => spoken.includes(',') },
  { name: '묻기', weight: -1, test: (_seen, spoken) => spoken.includes('?') },
  { name: '빈 가리킴말', weight: -1, test: (seen) => EMPTY_POINTER.test(seen) },
  { name: '안내', weight: -4, test: (seen) => GUIDE.test(seen) },
  { name: '가운뎃점·줄', weight: -4, test: (seen) => /[·ㆍ|｜]/u.test(seen) },
];

function signsOf(title: string): readonly Sign[] {
  const seen = String(title || '').replace(/\s+/gu, ' ').trim().slice(0, SEEN_LETTERS).trim();
  if (!seen) return [];
  const spoken = seen.replace(/["“”][^"“”]*(?:["“”]|$)/gu, ' ');
  return SIGNS.filter(({ test }) => test(seen, spoken));
}

/** Higher stands ahead. Zero says nothing either way. */
export const scoreTitlePress = (title: string): number => signsOf(title).reduce((sum, { weight }) => sum + weight, 0);

/** For the log and the reason next to a score. */
export const listTitlePressSigns = (title: string): string[] => signsOf(title).map(({ name, weight }) => `${name}${weight > 0 ? '+' : ''}${weight}`);
