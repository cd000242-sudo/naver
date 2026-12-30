/**
 * What the last articles were written from, and the first pages that were read for them (2026-12-30). A mend that comes minutes later
 * holds its lines against the same material and does not open ten blog posts a second time. Memory only: nothing is stored on the disk.
 */
import type { SerpProbeReport } from '../../analytics/serpProbe.js';
import type { SentenceEnding } from '../sentenceEnding.js';

export interface WritingSource {
  /** The mode the article was written in; the screen does not always know it. */
  readonly mode?: string;
  readonly material: string;
  readonly memo: string;
  readonly request: string;
  readonly ending?: SentenceEnding;
}
interface Article { readonly selectedTitle?: unknown; readonly headings?: ReadonlyArray<{ readonly title?: unknown }> | null }

const MOST = 12;
const PROBE_LIVES_MS = 60 * 60 * 1000;
const flat = (value: unknown): string => String(value ?? '').replace(/[\s#]+/gu, '');
const headingsOf = (article: Article): string => (article.headings ?? []).map((h) => flat(h?.title)).filter(Boolean).join('|');

let writings: ReadonlyArray<{ readonly title: string; readonly headings: string; readonly source: WritingSource }> = [];
let probes: ReadonlyArray<{ readonly keyword: string; readonly mode: string; readonly at: number; readonly report: SerpProbeReport }> = [];

export function rememberWriting(article: Article, source: WritingSource): void {
  writings = [{ title: flat(article.selectedTitle), headings: headingsOf(article), source }, ...writings].slice(0, MOST);
}

/** The headings stay when the person gives the article another title, and the title stays when a heading is changed. */
export function findWriting(article: Article): WritingSource | null {
  const headings = headingsOf(article);
  const title = flat(article.selectedTitle);
  return (writings.find((item) => headings && item.headings === headings) ?? writings.find((item) => title && item.title === title))?.source ?? null;
}

export function rememberProbe(report: SerpProbeReport, now = Date.now()): void {
  if (!report.baseline) return;
  probes = [{ keyword: flat(report.keyword), mode: report.mode, at: now, report }, ...probes].slice(0, MOST);
}

export function findProbe(keyword: string, mode: string, now = Date.now()): SerpProbeReport | null {
  return probes.find((item) => item.keyword === flat(keyword) && item.mode === mode && now - item.at < PROBE_LIVES_MS)?.report ?? null;
}
