// src/crawler/pageCapture/clipPlan.ts
// Which parts of a page to screenshot for which heading. Pure: the browser side only reports where the headings and
// tables sit and what text is on each line (readLayout.ts), and this file decides. A screenshot starts at a heading or a
// table instead of at a fixed scroll step, so a price table is not cut through the middle.

/** `x` and `right`: the horizontal span of the line, when the browser reported it. */
export interface PageLine { readonly y: number; readonly text: string; readonly x?: number; readonly right?: number }
export interface PageLayout {
  readonly title: string;
  readonly height: number;
  /** Width the page asks for (its horizontal scroll width), or the width it was opened at. */
  readonly width?: number;
  /** Top of every visible heading and table, in page pixels. */
  readonly anchors: readonly number[];
  readonly lines: readonly PageLine[];
}
export interface ClipSection { readonly heading: string; readonly body?: string; readonly need?: string }
export interface PageClip {
  readonly y: number;
  readonly height: number;
  readonly text: string;
  readonly heading: string;
  readonly score: number;
}

export const CLIP_WIDTH = 1000;
export const CLIP_HEIGHT = 750;
/** A page built for a fixed desktop width is opened this wide at most. */
const MAX_PAGE_WIDTH = 1400;
const TOP_MARGIN = 28;
const SIDE_MARGIN = 28;
/** Narrower than this a screenshot would look like a strip (and fall under the collector's minimum size). */
const MIN_CLIP_WIDTH = 560;
const MIN_CLIP_TEXT = 30;

const STOPWORDS = new Set(['그리고', '하지만', '그래서', '있어요', '없어요', '합니다', '됩니다', '이렇게', '어떻게', '무엇', '얼마', '경우', '때문', '정도', '이번', '바로', '다시', '모두', '함께', '확인', '방법', '이유', '사진', '화면', '장면', '공식', '안내', '페이지']);
const PARTICLE_RE = /(?<=[가-힣A-Za-z0-9]{2})(?:으로는|에서는|까지는|부터는|이라면|에서|에게|으로|까지|부터|이나|처럼|보다|이면|하면|하는|하고|해요|해서|이에요|예요|은|는|이|가|을|를|의|에|도|로|와|과|만|요)$/;

/** Distinct search words of a text: particles cut off, figures and Latin names kept ("20달러" → "20달러", "20"). */
export function clipTerms(text: string, max = 40): string[] {
  const words = String(text || '').toLowerCase().match(/[가-힣a-z0-9.,%$]{2,24}/g) ?? [];
  const terms = words.map(word => word.replace(/^[.,]+|[.,]+$/g, '').replace(PARTICLE_RE, '')).filter(word => word.length >= 2 && !STOPWORDS.has(word));
  const figures = (String(text || '').match(/\d[\d,.]*/g) ?? []).map(n => n.replace(/[,.]+$/, '')).filter(n => n.length >= 2);
  return [...new Set([...terms, ...figures])].slice(0, max);
}

function textBetween(lines: readonly PageLine[], top: number, bottom: number): string {
  return lines.filter(line => line.y >= top && line.y < bottom).map(line => line.text).join(' ').replace(/\s+/g, ' ').trim();
}

/**
 * [2026-12-31] How wide the page must be open so that no line is cut at the right edge. Some sites say so through their
 * scroll width; others hide the overflow, so lines that run across the edge count as well.
 */
export function pageWidthFor(layout: PageLayout): number {
  const crossing = layout.lines.filter(line => line.x !== undefined && line.right !== undefined && line.x < CLIP_WIDTH && line.right > CLIP_WIDTH + 2)
    .map(line => Math.round(line.right as number) + SIDE_MARGIN);
  return Math.min(MAX_PAGE_WIDTH, Math.max(CLIP_WIDTH, layout.width ?? 0, ...crossing));
}

/** The part of the page's width that holds the text of one window: a help page keeps an empty column beside the article. */
export function clipSpan(lines: readonly PageLine[], top: number, bottom: number, pageWidth = CLIP_WIDTH): { x: number; width: number } {
  const spans = lines.filter(line => line.y >= top && line.y < bottom && line.x !== undefined && line.right !== undefined && line.right > line.x);
  if (!spans.length) return { x: 0, width: pageWidth };
  const left = Math.max(0, Math.round(Math.min(...spans.map(line => line.x as number)) - SIDE_MARGIN));
  const right = Math.min(pageWidth, Math.round(Math.max(...spans.map(line => line.right as number)) + SIDE_MARGIN));
  const width = Math.min(pageWidth, Math.max(MIN_CLIP_WIDTH, right - left));
  return { x: Math.max(0, Math.min(left, pageWidth - width)), width };
}

const MONEY_TOPIC_RE = /얼마|요금|가격|비용|금액|지원금|수수료|할인|연회비|달러|만\s?원/;
const MONEY_RE = /(?:[$€₩]\s?\d[\d,.]*|\d[\d,.]*\s?(?:만\s?)?원|\d[\d,.]*\s?달러)/g;
const MONEY_BONUS_MAX = 12;

/** A paragraph about prices wants the part of the page that shows prices, not the one that repeats the plan names. */
function moneyBonus(text: string, section: ClipSection): number {
  if (!MONEY_TOPIC_RE.test([section.heading, section.need].join(' '))) return 0;
  return Math.min(MONEY_BONUS_MAX, new Set(text.match(MONEY_RE) ?? []).size * 4);
}

/** Heading words weigh most, then the needed scene, then the paragraph; a figure that matches counts double. */
function scoreText(text: string, section: ClipSection): number {
  const haystack = text.toLowerCase();
  const weigh = (terms: readonly string[], weight: number): number =>
    terms.reduce((sum, term) => sum + (haystack.includes(term) ? weight * (/^\d/.test(term) ? 2 : 1) : 0), 0);
  return weigh(clipTerms(section.heading), 3) + weigh(clipTerms(section.need || ''), 2) + weigh(clipTerms(section.body || ''), 1)
    + moneyBonus(text, section);
}

function windowTops(layout: PageLayout): number[] {
  const last = Math.max(0, layout.height - CLIP_HEIGHT);
  const clamp = (y: number): number => Math.min(last, Math.max(0, Math.round(y)));
  const steps = Array.from({ length: Math.min(12, Math.ceil(layout.height / CLIP_HEIGHT)) }, (_, i) => i * CLIP_HEIGHT);
  return [...new Set([0, ...layout.anchors.map(y => y - TOP_MARGIN), ...steps].map(clamp))].sort((a, b) => a - b);
}

/** The best windows of one page for each section, best first. A window without readable text is never offered. */
export function planClips(layout: PageLayout, sections: readonly ClipSection[], perSection = 3): PageClip[] {
  const windows = windowTops(layout)
    .map(y => ({ y, text: textBetween(layout.lines, y, y + CLIP_HEIGHT) }))
    .filter(window => window.text.length >= MIN_CLIP_TEXT);
  return sections.flatMap(section => {
    const ranked = windows.map(window => ({ ...window, score: scoreText(window.text, section) }))
      .filter(window => window.score > 0).sort((a, b) => b.score - a.score || a.y - b.y);
    const picked = ranked.reduce<typeof ranked>((kept, window) =>
      kept.length < perSection && kept.every(other => Math.abs(other.y - window.y) >= CLIP_HEIGHT * 0.5) ? [...kept, window] : kept, []);
    return picked.map(window => ({ y: window.y, height: Math.min(CLIP_HEIGHT, Math.max(1, Math.round(layout.height - window.y))),
      text: window.text, heading: section.heading, score: window.score }));
  });
}

/** Words that may mean an error page: enough on their own only when the page has little to read. */
const BLOCKED_TITLE_RE = /just a moment|attention required|access denied|forbidden|not found|error|로그인|sign in|log in|captcha|robot|차단|접근이? ?제한|찾을 수 없|오류|점검 ?중/i;
/** A title part (the site's name aside) that is nothing but an error or block notice. */
const ERROR_PHRASE_RE = /^(?:\d{3}\s*)?(?:just a moment|attention required|access(?: to this page)?(?: has been)? denied|forbidden|(?:page )?not found|(?:http )?error(?: \d{3})?|(?:네이버 )?로그인(?: 페이지)?|sign ?in|log ?in|captcha|robot check|are you (?:a robot|human)|(?:접근|접속)이? ?(?:차단|제한)(?:되었습니다|됨)?|차단된 페이지(?:입니다)?|(?:요청하신 )?페이지를? ?찾을 수 없(?:습니다|어요|음)|오류(?: ?페이지)?|오류가 (?:발생했습니다|발생하였습니다)|(?:시스템 |서비스 )?점검 ?(?:중(?:입니다)?|안내))[\s.!…]*$/i;
const RICH_PAGE_CHARS = 200;

/** Why a loaded page must not be used; undefined when it can be captured. */
export function pageRefusal(status: number, layout: PageLayout): string | undefined {
  if (status >= 400) return `HTTP ${status}`;
  const chars = layout.lines.reduce((sum, line) => sum + line.text.length, 0);
  const notice = layout.title.split(/\s*\|\s*|\s+(?:-|–|—|:|::|·)\s+/).some(part => ERROR_PHRASE_RE.test(part.trim()));
  if (notice || (chars < RICH_PAGE_CHARS && BLOCKED_TITLE_RE.test(layout.title))) return `안내가 아닌 화면(${layout.title.slice(0, 40)})`;
  if (chars < 120) return '글자가 거의 없는 화면';
  return undefined;
}
