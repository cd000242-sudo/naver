/**
 * The desk and the ending of the sentences (2026-12-27): lines that fall out of the article's own ending are pointed out one by one, and
 * every line the desk writes itself follows it too. A writer told "~다" slips a "~습니다" in where the material is quoted from.
 */
import { countEndings, endingLineRule, endingName, type SentenceEnding } from '../sentenceEnding.js';
import { findTailRunHints } from './deskTails.js';

const SHOWN = 12;
/** A polite post may talk to itself now and then; in a plain one a single polite line stands out. */
const ALLOWED: Readonly<Record<SentenceEnding, (total: number) => number>> = {
  haeyo: (total) => Math.max(3, Math.round(total * 0.1)),
  hamnida: (total) => Math.max(3, Math.round(total * 0.12)),
  mix: (total) => Math.max(3, Math.round(total * 0.08)),
  da: () => 0,
};

export function findEndingHints(article: string, ending: SentenceEnding): string[] {
  const { total, strays } = countEndings(article, ending);
  const runs = findTailRunHints(article, ending);
  if (strays.length <= ALLOWED[ending](total)) return runs;
  const kept = ALLOWED[ending](total);
  return [`이 글의 말끝은 "${endingName(ending)}"인데 다른 말끝으로 끝난 문장이 ${strays.length}개다. ${kept > 0 ? `${kept}개쯤만 두고 나머지는` : '모두'} "${endingName(ending)}"로 고친다. 뜻과 낱말은 그대로 둔다(말맛): ${strays.slice(0, SHOWN).map((line) => `"${line.slice(-40)}"`).join(', ')}`, ...runs];
}

export const deskEndingRule = (ending: SentenceEnding): string => `새로 쓰거나 고치는 줄의 ${endingLineRule(ending)}. 따옴표 안의 말은 그대로 둔다.`;
