/**
 * What the person chose on the screen besides the keyword: their own opening lines, a post whose shape they want to follow and the
 * titles of this batch (2026-12-26). The long instruction carried all three; the one-page one had dropped them without a word.
 */
import { normalizeHookIntroLines } from '../../contentHookIntroPolicy.js';

const TITLE_LIMIT = 8;
const TITLE_CHARS = 60;

/** The person's own opening. One line is woven in, two or three ARE the opening. Their words, so they count as their experience. */
export function hookBlock(hookHint: unknown): string {
  const lines = normalizeHookIntroLines(hookHint);
  if (lines.length === 0) return '';
  const own = '글쓴이가 직접 적은 말이라 여기 적힌 일은 "내가 해 봤다"로 써도 된다. 적히지 않은 일은 보태지 않는다.';
  if (lines.length === 1) {
    return `[사용자가 적은 첫마디]\n${lines[0]}\n도입 첫머리에 자연스럽게 녹인다. 다듬어도 되지만 뜻과 숫자는 그대로 둔다. [이번 글의 짜임]의 여는 법보다 이 말이 먼저다. ${own}`;
  }
  return `[사용자가 정한 도입]\n${lines.map((line, index) => `${index + 1}) ${line}`).join('\n')}\n도입은 이 줄들을 이 차례 그대로 써서 연다. 첫 줄이 글의 첫 문장이고 그 앞에 다른 말을 두지 않는다. 이어지게 살짝 다듬는 것만 되고 뜻, 숫자, 차례는 바꾸지 않는다. [이번 글의 짜임]의 여는 법은 이번 글에서 쓰지 않는다. ${own}`;
}

/** Numbers measured from a post the person picked as a model (exposedPostStructure.ts): shape only, no sentence of that post. */
export function structureBlock(structureGuideBlock: unknown): string {
  const lines = String(structureGuideBlock ?? '').split('\n').map((line) => line.trim()).filter((line) => line.startsWith('- '));
  if (lines.length === 0) return '';
  return `[사용자가 고른 글의 모양 — 형태만 참고한다]\n${lines.join('\n')}\n분량과 소제목 수, 문단 길이를 이 언저리로 맞춘다. 숫자를 세느라 글을 다시 쓰지는 않는다. 그 글의 문장이나 이름은 가져오지 않는다.`;
}

/** Titles written earlier in the same run. The recent-posts block already lists published ones. */
export function batchTitlesBlock(previousTitles: unknown, recentBlock: string): string {
  const titles = (Array.isArray(previousTitles) ? previousTitles : [])
    .map((title) => (typeof title === 'string' ? title.replace(/\s+/g, ' ').trim().slice(0, TITLE_CHARS) : ''))
    .filter((title) => title && !recentBlock.includes(title));
  const shown = [...new Set(titles)].slice(-TITLE_LIMIT);
  return shown.length === 0 ? '' : `[방금 이어서 쓴 글의 제목]\n${shown.map((title) => `- ${title}`).join('\n')}\n이 제목들과 말 꼴, 숫자 쓰는 법, 끝맺음이 겹치지 않게 쓴다.`;
}
