/**
 * What everybody else has already written about this subject (2026-12-26, owner: "look at many cases and find the gap by itself").
 *
 * The collected material opens every source with its title, but the titles sit 3,000 characters apart, so the writer never saw them as
 * one list: a wedding post was built on four scenes that were each the headline of another article. Put side by side they show at a
 * glance which angle is used up. They are a list of what NOT to write; the rule that goes with it is in compactAngleRules.ts.
 */
import { stripMaterialRules } from './compactMaterial.js';

const MAX_TITLES = 16;
const MAX_TITLES_WITH_SCREEN = 22;
const MAX_TITLE_CHARS = 60;
const MIN_TITLE_CHARS = 8;
/** One title is not a pattern. */
const MIN_TITLES = 2;
/** Two titles that share this much of the shorter one are the same headline sent out by two papers. */
const SAME_HEADLINE = 0.8;

const TITLE_LINE = /^제목\s*[:：]\s*(.+)$/u;
const BRACKET_LINE = /^【(.+)】$/u;
/** "… - 연합뉴스", "… : 네이버 블로그": the name of the place, not of the story. */
const OUTLET_TAIL = /\s*(?:[-|–—:：]\s*(?:네이버\s*블로그|네이버\s*뉴스|다음|유튜브|YouTube|[가-힣A-Za-z]{2,10}(?:뉴스|일보|신문|경제|스포츠|투데이|닷컴)))\s*$/u;

const letters = (title: string): string => title.replace(/[^가-힣A-Za-z0-9]/gu, '');

function pairs(title: string): ReadonlySet<string> {
  const text = letters(title);
  return new Set(Array.from({ length: Math.max(0, text.length - 1) }, (_unused, index) => text.slice(index, index + 2)));
}

function sameHeadline(a: string, b: string): boolean {
  const [x, y] = [pairs(a), pairs(b)];
  const shorter = Math.min(x.size, y.size);
  return shorter > 0 && [...x].filter((pair) => y.has(pair)).length / shorter >= SAME_HEADLINE;
}

/** Titles of the collected sources, in order, without repeats. */
export function collectedTitles(rawText: unknown): string[] {
  const lines = stripMaterialRules(typeof rawText === 'string' ? rawText : '').split('\n').map((line) => line.trim());
  return lines
    .map((line) => (TITLE_LINE.exec(line) ?? BRACKET_LINE.exec(line))?.[1] ?? '')
    .map((title) => title.replace(OUTLET_TAIL, '').replace(/\s+/g, ' ').trim().slice(0, MAX_TITLE_CHARS))
    .filter((title) => letters(title).length >= MIN_TITLE_CHARS)
    .reduce<string[]>((kept, title) => (kept.some((other) => sameHeadline(other, title)) ? kept : [...kept, title]), [])
    .slice(0, MAX_TITLES);
}

/** `onScreen`: what really stands on the result page right now (content/searchStudy); it goes first, the collected ones fill up. */
export function buildUsedAnglesBlock(rawText: unknown, onScreen: readonly string[] = []): string {
  const titles = [...onScreen.map((title) => title.replace(OUTLET_TAIL, '').replace(/\s+/g, ' ').trim().slice(0, MAX_TITLE_CHARS)), ...collectedTitles(rawText)]
    .filter((title) => letters(title).length >= MIN_TITLE_CHARS)
    .reduce<string[]>((kept, title) => (kept.some((other) => sameHeadline(other, title)) ? kept : [...kept, title]), [])
    .slice(0, onScreen.length > 0 ? MAX_TITLES_WITH_SCREEN : MAX_TITLES);
  if (titles.length < MIN_TITLES) return '';
  return `[남들이 이미 쓴 제목 — 여기 나온 이야기는 읽는 사람이 벌써 봤다]
${titles.map((title) => `- ${title}`).join('\n')}
이 가운데 어느 것과도 겹치지 않는 자리를 잡는다. 이 제목들의 낱말과 꼴도 따라 하지 않는다. 누구의 무슨 일인지 알려 주는 이름과 제일 큰 사실 하나는 같아도 되고, 그걸 보여 주는 말이나 장면이 달라야 한다. 다른 이야기의 제목이 섞여 있으면 넘긴다.`;
}
