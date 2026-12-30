/** Photo posts have no desk behind them, so a long run of one ending is found here, line by line (2026-12-30; limits in deskTails.ts). */
import { longestRunOf, tailOf } from '../../content/deskEdit/deskTails.js';
import type { SentenceEnding } from '../../content/sentenceEnding.js';
import type { PhotoLine, PhotoTell } from './photoTells.js';

const MOST_LINES = 3;
const sentencesOf = (text: string): readonly string[] => text.split(/(?<=[.!?])\s+|\n/u).filter(Boolean);

interface Heard { readonly key: string; readonly tail: string }

/** The lines that carry most of a run nobody would talk in. The closing with the shop's number stays as it is. */
export function findFlatLines(lines: readonly PhotoLine[], ending?: SentenceEnding): PhotoTell[] {
  if (ending === 'da') return [];
  const heard = lines.flatMap(({ key, text }) => sentencesOf(text).flatMap((sentence): Heard[] => {
    const tail = tailOf(sentence);
    return tail ? [{ key, tail }] : [];
  }));
  const runs = heard.reduce<ReadonlyArray<readonly Heard[]>>((all, item) => {
    const last = all.at(-1);
    return last?.[0]?.tail === item.tail ? [...all.slice(0, -1), [...last, item]] : [...all, [item]];
  }, []);
  return runs.filter((run) => run.length > longestRunOf(run[0]!.tail)).flatMap((run) => {
    const count = (key: string): number => run.filter((item) => item.key === key).length;
    const keys = [...new Set(run.map(({ key }) => key))].filter((key) => key !== 'end' && count(key) > 1).sort((a, b) => count(b) - count(a)).slice(0, MOST_LINES);
    const other = ending === 'hamnida' ? '"~죠", "~까요?"' : '"~죠"(당연한 말), "~고요"(덧붙이는 말), "~는데요"(다음 말을 깔 때), "~거든요"(바로 앞말의 이유)';
    return keys.map((key) => ({ key, why: `"${run[0]!.tail}"로 끝나는 문장이 ${run.length}개나 이어져 책 읽는 소리가 난다. 이 줄에서 두 문장을 하나로 잇거나, 한 문장을 뜻에 맞는 다른 말끝으로 끝낸다: ${other}. 적힌 사실은 하나도 빼지 않는다` }));
  });
}
