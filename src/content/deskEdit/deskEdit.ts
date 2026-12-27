/**
 * Runs the desk edit on a finished homefeed / shopping article (see deskPrompt.ts for why).
 *
 * One extra call on the engine the person picked, never another one. Every failure - no route, timeout, unreadable answer, a
 * change that does not hold against the material - keeps the draft, so this step can only leave an article as good or better.
 */
import type { StructuredContent } from '../../contentGenerator';
import { applySectionEdits, buildArticleModel, renderVisibleArticle } from '../../quality/critique/sectionModel.js';
import { findHeadingTitle } from '../headingLine.js';
import { namesKeywordSubject } from '../keywordTitlePrefixPolicy.js';
import type { SentenceEnding } from '../sentenceEnding.js';
import { buildDeskPrompt, type DeskMode } from './deskPrompt.js';
import { failureReason } from './passTime.js';
import { applyDeskEdits, createGuardContext, parseDeskReply, readFindings, rejectReason, squash, type DeskEdit, type DeskOutcome } from './deskPatch.js';
import { describeDeskTitles, otherDeskTitles, parseDeskTitles, pickDeskTitle } from './deskTitles.js';

/** "0" skips the step. */
export const DESK_EDIT_ENV = 'BLN_DESK_EDIT';
export const DESK_EDIT_TIMEOUT_MS = 4 * 60 * 1000;
/** API engines: up to 18 changes with the old and the new lines, plus the model's own thinking. */
export const DESK_EDIT_MAX_TOKENS = 12_000;
const TAG = '[편집장]';
const MIN_ARTICLE_CHARS = 150;
const MIN_RATIO = 0.75;
const MAX_RATIO = 1.3;

export interface DeskEditInput {
  readonly content: StructuredContent;
  readonly mode: DeskMode;
  /** deskContextFromSource() */
  readonly material: string;
  readonly memo?: string;
  readonly request?: string;
  /** "2026년 12월 25일" */
  readonly today: string;
  /** What the article is found by. With `searched` (the person ticked search exposure) a new title may not lose its subject. */
  readonly keyword?: string;
  readonly searched?: boolean;
  /** How this article's sentences end. */
  readonly ending?: SentenceEnding;
  /** Titles standing on the result page (homefeed). */
  readonly rivals?: readonly string[];
  /** The title is the person's own choice and stays. */
  readonly titleLocked: boolean;
  readonly resolveCall: () => Promise<((prompt: string) => Promise<string>) | null>;
  readonly env?: Record<string, string | undefined>;
  /** null = there is no time left for this step. */
  readonly timeoutMs?: number | null;
  readonly onLog?: (line: string) => void;
}

export interface DeskEditResult {
  readonly status: 'done' | 'skipped' | 'failed';
  readonly content: StructuredContent;
  readonly changed: number;
  /** The changes that were used, for records that quote the article (deskHarmony.ts). */
  readonly edits: readonly DeskEdit[];
}

const oneLine = (value: unknown, max = 60): string => String(value instanceof Error ? value.message : value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_resolve, reject) => { timer = setTimeout(() => reject(new Error(`시간 초과(${Math.round(ms / 1000)}초)`)), ms); });
  return Promise.race([work, limit]).finally(() => { if (timer) clearTimeout(timer); });
}

/** New title and headings, in every place the publisher and the candidate list read them from. */
export function applyTitles(content: StructuredContent, outcome: DeskOutcome, titlesById: ReadonlyMap<string, { readonly index: number; readonly raw: string }>): StructuredContent {
  const renamed = new Map(Object.entries(outcome.headings).flatMap(([id, next]) => {
    const old = titlesById.get(id);
    return old ? [[old.index, { from: old.raw, to: next, content: content.headings?.[old.index]?.content }] as const] : [];
  }));
  const bodyPlain = [...renamed.values()].reduce((body, { from, to, content: text }) => {
    const at = findHeadingTitle(body, from, 0, text);
    return at < 0 ? body : body.slice(0, at) + to + body.slice(at + from.length);
  }, String(content.bodyPlain ?? ''));
  const headings = (content.headings ?? []).map((h, i) => (renamed.has(i) ? { ...h, title: renamed.get(i)?.to ?? h.title } : h));
  const oldTitle = String(content.selectedTitle ?? '');
  const titleChanged = Boolean(outcome.title) && outcome.title !== oldTitle.trim();
  return {
    ...content,
    bodyPlain,
    headings,
    ...(titleChanged ? {
      selectedTitle: outcome.title,
      titleCandidates: content.titleCandidates?.map((c) => (c?.text === oldTitle ? { ...c, text: outcome.title } : c)),
    } : {}),
  };
}

export async function runDeskEdit(input: DeskEditInput): Promise<DeskEditResult> {
  const draft = input.content;
  const log = (line: string): void => { try { (input.onLog ?? console.log)(`${TAG} ${line}`); } catch { /* logging must not break the step */ } };
  const keep = (status: 'skipped' | 'failed', why: string): DeskEditResult => {
    log(status === 'skipped' ? `건너뜀(${why})` : `실패(${oneLine(why, 90)}) — 고치기 전 글로 계속 진행`);
    return { status, content: draft, changed: 0, edits: [] };
  };
  try {
    if ((input.env ?? process.env)[DESK_EDIT_ENV] === '0') return keep('skipped', `${DESK_EDIT_ENV}=0`);
    if (input.timeoutMs === null) return keep('skipped', '남은 시간이 짧음');
    const { material, memo = '', request = '' } = input;
    const model = buildArticleModel(draft);
    const sections = model.sections.map((s) => ({ id: s.id, title: s.kind === 'section' ? s.title : '', text: s.text, editable: s.kind !== 'cta' }));
    const before = sections.map((s) => s.text).join('\n');
    if (squash(before).length < MIN_ARTICLE_CHARS || squash(material).length < MIN_ARTICLE_CHARS) return keep('skipped', '글이나 자료가 짧음');
    const call = await input.resolveCall();
    if (!call) return keep('skipped', '고른 엔진으로 부를 수 없음');

    const article = renderVisibleArticle({ ...model, sections: model.sections.filter((s) => s.kind !== 'cta'), hashtags: [] });
    const prompt = buildDeskPrompt({ mode: input.mode, article, material, today: input.today, titleLocked: input.titleLocked, memo, request, keyword: input.keyword, searched: input.searched, rivals: input.rivals, ending: input.ending });
    log('다 쓴 글을 자료와 맞춰 보는 중');
    const startedAt = Date.now();
    const reply = await withTimeout(Promise.resolve().then(() => call(prompt)), input.timeoutMs ?? DESK_EDIT_TIMEOUT_MS);
    const guard = createGuardContext(input.mode, material, article, memo);
    const holds = (edit: DeskEdit): boolean => !rejectReason(edit, guard);
    const retitles = input.mode === 'homefeed' && !input.titleLocked;
    const keyword = String(input.keyword ?? '').trim();
    const keepsSubject = Boolean(input.searched) && namesKeywordSubject(keyword, model.title);
    const holdsTitle = (edit: DeskEdit): boolean => holds(edit) && (!keepsSubject || namesKeywordSubject(keyword, edit.replace));
    const retitled = retitles ? pickDeskTitle(reply, model.title, holdsTitle) : null;
    const others = retitles ? otherDeskTitles(reply, model.title, retitled?.replace ?? '', holdsTitle) : [];
    const parsed = parseDeskReply(reply) ?? (parseDeskTitles(reply) ? [] : null);
    if (!parsed) return keep('failed', '답을 읽을 수 없음');
    // The picked title goes first so that the limit on changes can never cut it off, and it replaces any smaller mend of the old one.
    const edits = retitled ? [retitled, ...parsed.filter((edit) => squash(edit.find.replace(/^#+\s*/, '')) !== squash(model.title))] : parsed;

    const outcome = applyDeskEdits({ title: model.title, sections, titleLocked: input.titleLocked }, edits, guard);
    const after = sections.map((s) => outcome.sections[s.id] ?? s.text).join('\n');
    const ratio = squash(after).length / squash(before).length;
    if (ratio < MIN_RATIO || ratio > MAX_RATIO) return keep('failed', `글 길이가 ${Math.round(ratio * 100)}%로 바뀜`);

    const titlesById = new Map(model.sections.flatMap((s) => (typeof s.headingIndex === 'number'
      ? [[s.id, { index: s.headingIndex, raw: String(draft.headings?.[s.headingIndex]?.title ?? '').trim() }] as const] : [])));
    const mended = outcome.used.length === 0 ? draft : applyTitles(applySectionEdits(draft, model, outcome.sections), outcome, titlesById);
    const content = others.length === 0 ? mended : { ...mended, titleAlternatives: [...new Set([...(mended.titleAlternatives ?? []), ...others])] };
    log(`완료 — ${outcome.used.length}곳 고침 · ${Math.round((Date.now() - startedAt) / 1000)}초`);
    if (retitles && describeDeskTitles(reply)) log(`제목 후보 — ${describeDeskTitles(reply)}`);
    for (const finding of readFindings(reply)) log(`찾은 것 — ${oneLine(finding, 110)}`);
    for (const edit of outcome.used) log(`${edit.why}: "${oneLine(edit.find)}" → "${oneLine(edit.replace) || '(뺌)'}"`);
    if (outcome.skipped.length > 0) log(`쓰지 않은 고침 ${outcome.skipped.length}개: ${outcome.skipped.join(', ')}`);
    return { status: 'done', content, changed: outcome.used.length, edits: outcome.used };
  } catch (error: unknown) {
    return keep('failed', failureReason(error));
  }
}
