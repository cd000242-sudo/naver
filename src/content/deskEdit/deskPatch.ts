/**
 * Reading the desk's answer and deciding, one change at a time, whether it may be used. Pure functions, no I/O.
 *
 * The desk is a model, so its changes are not trusted: a number, a quotation or a fact that is not in the material drops that one
 * change and the others still apply. The draft is always a valid fallback.
 */
import { findOwnUseClaims } from '../affiliatePickerVoice.js';
import { MAX_DESK_EDITS, type DeskMode } from './deskPrompt.js';

export type DeskReason = '사실' | '알맹이' | '말맛' | '처음끝' | '소제목' | '제목';
const REASONS: readonly string[] = ['사실', '알맹이', '말맛', '처음끝', '소제목', '제목'];

export interface DeskEdit {
  readonly why: DeskReason;
  readonly find: string;
  readonly replace: string;
  readonly proof: string;
}

const NO_CHANGE = /고칠\s*(?:곳|데)(?:이|가)?\s*없/;
const BLOCK = /@@\s*([^\n]*)\n+\s*<<<[^\S\n]*\n([\s\S]*?)\n?[^\S\n]*===[^\S\n]*\n?([\s\S]*?)\n?[^\S\n]*>>>(?:[^\S\n]*\n+\s*근거\s*[:：][^\S\n]*([^\n]*))?/g;

/** null = the answer has no readable change and does not say "nothing to change" either. */
export function parseDeskReply(reply: string): DeskEdit[] | null {
  const raw = String(reply || '').replace(/\r\n/g, '\n');
  const edits = [...raw.matchAll(BLOCK)].map((m): DeskEdit => ({
    why: (REASONS.find((r) => String(m[1]).includes(r)) ?? '말맛') as DeskReason,
    find: String(m[2]).trim(),
    replace: String(m[3]).trim(),
    proof: String(m[4] ?? '').trim(),
  }));
  if (edits.length > 0) return edits;
  return NO_CHANGE.test(raw) ? [] : null;
}

/** Spacing, quotation marks and sentence marks differ between a source and a post; letters and digits must not. */
export function squash(text: string): string {
  return String(text || '').replace(/(\d),(?=\d{3})/g, '$1').replace(/[\s"'“”‘’「」『』.,…·!?~]+/g, '');
}

const numbersOf = (text: string): string[] => (String(text || '').replace(/(\d),(?=\d{3})/g, '$1').match(/\d+(?:\.\d+)?/g) ?? []);
const quotesOf = (text: string): string[] => [...String(text || '').matchAll(/["“]([^"“”]{4,}?)["”]/g)].map((m) => String(m[1]));
/** Claims a shopping post may not make at all; elsewhere they need the material to say so. */
const LOUD_WORDS = /최저가|완벽|최고|1위|유일|최초|최대|반드시|내돈내산|품절\s*임박|마감\s*임박/g;
/** Reading other people's reviews out, and leaving the reader with homework: both stop a reader from buying. */
const RELAY = /대요|다고\s*(?:해요|하네요|합니다)|(?:다|라)는\s*(?:분|말|평|후기)|분(?:이|도)\s*(?:있|계)|사례|후기/g;
const HOMEWORK = /확인(?:하|해|해\s*보)세요|(?:확인해|비교해|살펴|봐|따져)\s*(?:보세요|주세요|봐요)/g;
/** What keeps a buyer from getting hurt or ruining the thing. The desk once softened it to "nothing to worry about". */
const CAUTION = /뜨거|뜨겁|화상|장갑|맨손|식혔|식히|식혀|식힌|손세탁|다칠|다치|위험/g;
const countOf = (text: string, re: RegExp): number => (text.match(re) ?? []).length;
const LAUGHS = /[ㅋㅎㅠㅜ]{2,}/;

export interface DeskGuardContext {
  readonly mode: DeskMode;
  /** squash()ed material. */
  readonly material: string;
  /** Numbers written anywhere in the material (thousands commas removed). */
  readonly materialNumbers: ReadonlySet<string>;
  readonly article: string;
  /** The writer left a memo, so "I used it" can be true. */
  readonly ownExperience: boolean;
}

export function createGuardContext(mode: DeskMode, material: string, article: string, memo = ''): DeskGuardContext {
  const all = memo ? `${material}\n${memo}` : material;
  return { mode, material: squash(all), materialNumbers: new Set(numbersOf(all)), article, ownExperience: Boolean(memo) };
}

/** Returns why this change may not be used, or '' when it may. */
export function rejectReason(edit: DeskEdit, ctx: DeskGuardContext): string {
  const { find, replace } = edit;
  if (squash(find).length < 4) return '찾을 줄이 짧음';
  if (replace === find) return '바뀐 것 없음';
  if (ctx.mode === 'affiliate' && countOf(replace, CAUTION) < countOf(find, CAUTION)) return '조심할 말을 뺌';
  // Taking lines out is for wrong facts and a repeated ending. As "taste" it only ever removed the writer's own reactions.
  if (!replace) return edit.why === '사실' || edit.why === '처음끝' ? '' : '빼기만 함';
  if (/https?:\/\/|<<<|>>>|@@/.test(replace)) return '본문에 쓸 수 없는 글자';
  if (squash(replace).length > squash(find).length * 2 + 60) return '너무 길어짐';
  const had = new Set(numbersOf(ctx.article));
  const strange = numbersOf(replace).filter((n) => !had.has(n) && !ctx.materialNumbers.has(n));
  if (strange.length > 0) return `자료에 없는 숫자 ${strange[0]}`;
  const known = squash(ctx.article);
  const quote = quotesOf(replace).find((q) => !known.includes(squash(q)) && !ctx.material.includes(squash(q)));
  if (quote) return `자료에 없는 말 “${quote.slice(0, 16)}”`;
  const loud = (replace.match(LOUD_WORDS) ?? []).filter((w) => !find.includes(w));
  if (loud.some((w) => ctx.mode === 'affiliate' || !ctx.material.includes(squash(w)))) return `근거 없는 센 말 ${loud[0]}`;
  if (ctx.mode === 'affiliate' && !ctx.ownExperience && findOwnUseClaims(replace).length > findOwnUseClaims(find).length) return '산 사람처럼 읽힘';
  if (ctx.mode === 'affiliate' && countOf(replace, RELAY) > countOf(find, RELAY)) return '남의 말을 옮기는 줄이 늘어남';
  if (ctx.mode === 'affiliate' && countOf(replace, HOMEWORK) > countOf(find, HOMEWORK)) return '독자에게 숙제를 줌';
  if (LAUGHS.test(replace) && !LAUGHS.test(ctx.article)) return '웃음을 새로 넣음';
  // A new or corrected fact must point at the words it came from.
  if (edit.why === '사실' || edit.why === '알맹이') {
    const proof = squash(edit.proof);
    if (proof.length < 6 || !ctx.material.includes(proof)) return '근거가 자료에 없음';
  }
  return '';
}

const escapeRe = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Finds the lines even when the model dropped a blank line between them. Exactly one place, or null. */
export function locate(text: string, find: string): { readonly at: number; readonly length: number } | null {
  const pattern = find.trim().split(/\s+/).map(escapeRe).join('\\s+');
  if (!pattern) return null;
  const hits = [...text.matchAll(new RegExp(pattern, 'g'))];
  return hits.length === 1 && typeof hits[0]?.index === 'number' ? { at: hits[0].index, length: hits[0][0].length } : null;
}

export interface DeskOutcome {
  /** New text per section id, only for sections that changed. */
  readonly sections: Readonly<Record<string, string>>;
  /** New heading title per section id. */
  readonly headings: Readonly<Record<string, string>>;
  readonly title: string;
  readonly used: readonly DeskEdit[];
  readonly skipped: readonly string[];
}

export interface DeskSection { readonly id: string; readonly title: string; readonly text: string; readonly editable: boolean }

const MIN_SECTION_RATIO = 0.45;
const tidy = (text: string): string => text.replace(/[^\S\n]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

export function applyDeskEdits(
  article: { readonly title: string; readonly sections: readonly DeskSection[]; readonly titleLocked: boolean },
  edits: readonly DeskEdit[],
  ctx: DeskGuardContext,
): DeskOutcome {
  const original = new Map(article.sections.map((s) => [s.id, s.text] as const));
  let texts: ReadonlyMap<string, string> = original;
  let headings: Readonly<Record<string, string>> = {};
  let title = article.title;
  const used: DeskEdit[] = [];
  const skipped: string[] = [];
  const editable = article.sections.filter((s) => s.editable);

  for (const [i, edit] of edits.entries()) {
    const skip = (why: string): void => { skipped.push(`${edit.why} ${i + 1}번(${why})`); };
    if (i >= MAX_DESK_EDITS) { skip('개수 초과'); continue; }
    const bad = rejectReason(edit, ctx);
    if (bad) { skip(bad); continue; }

    const wanted = squash(edit.find.replace(/^#+\s*/, ''));
    if (wanted === squash(title)) {
      const next = edit.replace.replace(/^#+\s*/, '').replace(/\s+/g, ' ').trim();
      const size = next.length;
      if (article.titleLocked) { skip('정해 둔 제목'); continue; }
      if (size < 15 || size > 60) { skip(`제목 길이 ${size}자`); continue; }
      title = next; used.push(edit); continue;
    }
    const heading = editable.find((s) => s.title && squash(headings[s.id] ?? s.title) === wanted);
    if (heading) {
      const next = edit.replace.replace(/^#+\s*/, '').replace(/\s+/g, ' ').trim();
      if (next.length < 5 || next.length > 45) { skip(`소제목 길이 ${next.length}자`); continue; }
      headings = { ...headings, [heading.id]: next }; used.push(edit); continue;
    }
    const spots = editable.map((s) => ({ id: s.id, text: texts.get(s.id) ?? '', spot: locate(texts.get(s.id) ?? '', edit.find) })).filter((s) => s.spot);
    const [place] = spots;
    if (spots.length !== 1 || !place?.spot) { skip(`찾을 줄 ${spots.length}곳`); continue; }
    const next = tidy(place.text.slice(0, place.spot.at) + edit.replace + place.text.slice(place.spot.at + place.spot.length));
    if (squash(next).length < squash(original.get(place.id) ?? '').length * MIN_SECTION_RATIO) { skip('대목이 너무 줄어듦'); continue; }
    texts = new Map([...texts, [place.id, next]]);
    used.push(edit);
  }
  const sections = Object.fromEntries([...texts].filter(([id, text]) => text !== original.get(id)));
  return { sections, headings, title, used, skipped };
}
