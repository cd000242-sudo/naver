/**
 * Turns the editor's changes into places readers can choose between, and into the article that comes out of the choice (2026-12-28).
 */
import type { StructuredContent } from '../../contentGenerator';
import { applySectionEdits, buildArticleModel, renderVisibleArticle } from '../../quality/critique/sectionModel.js';
import { applyTitles } from '../deskEdit/deskEdit.js';
import { applyDeskEdits, locate, squash, type DeskEdit, type DeskGuardContext, type DeskOutcome, type DeskSection } from '../deskEdit/deskPatch.js';
import { placeToken } from './gateReferee.js';

const MIN_RATIO = 0.75;
const MAX_RATIO = 1.35;

export interface GateArticle {
  readonly content: StructuredContent;
  readonly title: string;
  readonly sections: readonly DeskSection[];
  /** "# title", "## heading", text - without the shopping box and the hashtags. */
  readonly visible: string;
}

export function openArticle(content: StructuredContent): GateArticle {
  const model = buildArticleModel(content);
  return {
    content,
    title: model.title,
    sections: model.sections.map((s) => ({ id: s.id, title: s.kind === 'section' ? s.title : '', text: s.text, editable: s.kind !== 'cta' })),
    visible: renderVisibleArticle({ ...model, sections: model.sections.filter((s) => s.kind !== 'cta'), hashtags: [] }),
  };
}

export const checkEdits = (article: GateArticle, edits: readonly DeskEdit[], guard: DeskGuardContext): DeskOutcome =>
  applyDeskEdits({ title: article.title, sections: article.sections, titleLocked: true }, edits, guard);

/** The article with a token at every place, and the edits that have one. An edit on top of another edit has no place of its own. */
export function markPlaces(article: GateArticle, edits: readonly DeskEdit[]): { readonly text: string; readonly placed: readonly DeskEdit[] } {
  const open = article.sections.filter((s) => s.editable);
  let shown: readonly DeskSection[] = open;
  const placed: DeskEdit[] = [];
  for (const edit of edits) {
    const mark = placeToken(placed.length);
    const wanted = squash(edit.find.replace(/^#+\s*/u, ''));
    const heading = shown.find((s) => s.title && squash(s.title) === wanted);
    const spots = heading ? [] : shown.flatMap((s) => { const at = locate(s.text, edit.find); return at ? [{ id: s.id, at }] : []; });
    if (!heading && spots.length !== 1) continue;
    shown = shown.map((s) => {
      if (heading) return s.id === heading.id ? { ...s, title: mark } : s;
      const [spot] = spots;
      return s.id === spot.id ? { ...s, text: `${s.text.slice(0, spot.at.at)}${mark}${s.text.slice(spot.at.at + spot.at.length)}` } : s;
    });
    placed.push(edit);
  }
  return { text: [`제목: ${article.title}`, ...shown.map((s) => (s.title ? `[소제목] ${s.title}\n${s.text}` : s.text))].join('\n\n'), placed };
}

/** null when the changes would make another article of it. */
export function mendArticle(article: GateArticle, edits: readonly DeskEdit[], guard: DeskGuardContext): { readonly content: StructuredContent; readonly used: readonly DeskEdit[] } | null {
  const outcome = checkEdits(article, edits, guard);
  const size = (texts: readonly string[]): number => squash(texts.join('\n')).length;
  const ratio = size(article.sections.map((s) => outcome.sections[s.id] ?? s.text)) / size(article.sections.map((s) => s.text));
  if (ratio < MIN_RATIO || ratio > MAX_RATIO) return null;
  const model = buildArticleModel(article.content);
  const rawTitles = new Map(model.sections.flatMap((s) => (typeof s.headingIndex === 'number'
    ? [[s.id, { index: s.headingIndex, raw: String(article.content.headings?.[s.headingIndex]?.title ?? '').trim() }] as const] : [])));
  return { content: applyTitles(applySectionEdits(article.content, model, outcome.sections), outcome, rawTitles), used: outcome.used };
}
