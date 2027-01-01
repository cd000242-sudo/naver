/**
 * "고쳐서 다시 쓰기" (2026-12-30 owner: "the tool says the article scores below the posts on the first page, so it must be able to mend it").
 * The posts are read next to the article, what is missing is written in with its source, and a new line is used only when it agrees with
 * that source and, on a subscription, when readers choose it over the line it replaces. Headings are never touched: the pictures hang on
 * them. The parts that were already measured do the work (deskEdit, readerGate); only the comparison is new.
 */
import type { StructuredContent } from '../../contentGenerator';
import type { SerpProbeReport } from '../../analytics/serpProbe.js';
import { compareTitleWithSerp } from '../../analytics/serpTitleBenchmark.js';
import type { CompactMode } from '../compactPrompt/compactOutput.js';
import { createGuardContext, parseDeskReply, squash, type DeskEdit } from '../deskEdit/deskPatch.js';
import { buildFactPrompt, parseFacts } from '../readerGate/gateFacts.js';
import { checkEdits, markPlaces, mendArticle, openArticle, type GateArticle } from '../readerGate/gateMend.js';
import type { GateMode } from '../readerGate/gateReaders.js';
import { NEEDED, REFEREES, buildPlacePrompt, parsePlaces, showPlaces } from '../readerGate/gateReferee.js';
import { MAX_GATE_EDITS, buildRepairPrompt } from '../readerGate/gateRepair.js';
import { lookUpGaps, type StudyDeps } from '../searchStudy/searchStudy.js';
import type { WritingSource } from './recentWriting.js';
import { buildRivalPrompt, copiesRival, parseRivalNotes, readablePosts, showRival, type RivalGap, type RivalNotes, type RivalPost } from './rivalRead.js';
import { scoreAgainst, scoreNotes, type RivalScore } from './rivalScore.js';

export const REWRITE_STEPS = Object.freeze(['상위 글과 견주는 중', '빠진 이야기를 확인하는 중', '글을 고쳐 쓰는 중', '원래 줄과 견줘 나은 것만 고르는 중']);
const MAX_LOOK_UPS = 3;
const MAX_MATERIAL = 16_000;
const TAG = '[고쳐서 다시 쓰기]';

export interface RivalRewriteInput {
  readonly content: StructuredContent;
  readonly mode: string;
  readonly keyword: string;
  readonly report: SerpProbeReport;
  /** What the article was written from; null for one that was typed in or opened from the list. */
  readonly source: WritingSource | null;
  readonly today: string;
  /** Calls come out of a monthly allowance, so three more readers may judge the lines. */
  readonly subscription: boolean;
  readonly ask: (prompt: string) => Promise<string>;
  readonly search?: StudyDeps['search'];
  readonly onStep?: (step: number) => void;
  readonly signal?: AbortSignal;
  readonly log?: (line: string) => void;
}

export interface RewriteScore { readonly ours: number; readonly average: number; readonly ranking: string; readonly fixes: readonly string[] }
export interface RivalRewriteResult {
  readonly status: 'changed' | 'kept';
  readonly content: StructuredContent;
  readonly edits: ReadonlyArray<{ readonly old: string; readonly next: string }>;
  /** Questions the article answers now and did not before. */
  readonly added: readonly string[];
  /** A title for the person to take or leave. */
  readonly titleIdea: string;
  readonly before: RewriteScore;
  readonly after: RewriteScore;
  readonly rivals: number;
}

const gateModeOf = (mode: string): GateMode => (mode === 'homefeed' || mode === 'mate' ? mode : 'seo');
const oneLine = (text: string, max = 70): string => text.replace(/\s+/gu, ' ').trim().slice(0, max);
const summary = ({ benchmark }: RivalScore): RewriteScore =>
  ({ ours: benchmark.ourFinalScore, average: benchmark.serpAvgFinalScore, ranking: benchmark.ranking, fixes: benchmark.topPriorityFix });

/** Photo posts keep their text in `summary`; the parts below read `content`. */
const readable = (content: StructuredContent): StructuredContent =>
  ({ ...content, headings: (content.headings ?? []).map((h) => ({ ...h, content: String(h.content || h.summary || '') })) });

/** A point only one blogger makes has to be found somewhere else as well. */
async function confirmGaps(gaps: readonly RivalGap[], material: string, search: RivalRewriteInput['search']): Promise<{ readonly gaps: readonly RivalGap[]; readonly found: string }> {
  const alone = gaps.filter(({ posts }) => posts.length < 2);
  if (alone.length === 0 || !search) return { gaps: gaps.filter(({ posts }) => posts.length > 1), found: '' };
  const looked = await lookUpGaps({ gaps: alone.map(({ question, search: words }) => ({ question, why: '', found: '', search: words })) }, material, { search }, MAX_LOOK_UPS);
  return { gaps: gaps.filter(({ question, posts }) => posts.length > 1 || looked.has(question)), found: [...looked.values()].join('\n\n') };
}

const notesForMend = (notes: RivalNotes, gaps: readonly RivalGap[], marks: readonly string[]): string[] => [
  ...gaps.map(({ question, posts, answer }) => `남은 물음: ${question} (상위 글 ${posts.join(', ')}에는 답이 있다: "${answer}")`),
  ...notes.left.map(({ line, why }) => `나감: "${line}" | ${why}`),
  ...notes.held.map((line) => `붙듦: "${line}"`),
  ...marks,
];

function titleIdeaOf(notes: RivalNotes, article: GateArticle, keyword: string, titles: readonly string[]): string {
  const idea = notes.title.trim();
  if (idea.length < 12 || idea.length > 48 || squash(idea) === squash(article.title)) return '';
  const known = squash(`${article.title}\n${article.visible}`);
  if ((idea.match(/\d+/gu) ?? []).some((number) => !known.includes(number))) return '';
  return compareTitleWithSerp(idea, keyword, titles).verdict === 'lagging' ? '' : idea;
}

export async function runRivalRewrite(input: RivalRewriteInput): Promise<RivalRewriteResult> {
  const { mode, keyword, report, source, signal } = input;
  const log = (line: string): void => (input.log ?? console.log)(`${TAG} ${line}`);
  const step = (number: number): void => { signal?.throwIfAborted(); log(REWRITE_STEPS[number]!); input.onStep?.(number); };
  const ask = async (prompt: string): Promise<string> => { const reply = await input.ask(prompt); signal?.throwIfAborted(); return reply; };
  const content = readable(input.content);
  const article = openArticle(content);
  const gateMode = gateModeOf(mode);
  const memo = source?.memo ?? '';
  const score = (next: StructuredContent): RivalScore => scoreAgainst(next, report, keyword);
  const before = score(content);
  const rivals: readonly RivalPost[] = readablePosts(report.posts.map((post) => ({ title: post.item.title, body: post.body })));
  if (rivals.length === 0) {
    log(`읽은 글 없음 — 찾은 말 "${keyword}" · 나온 글 ${report.posts.length}편 · ${report.posts.find((post) => post.fetchError)?.fetchError ?? '까닭 없음'}`);
    throw new Error(report.posts.length === 0
      ? `네이버에서 견줄 글을 찾지 못했습니다. 찾아본 말은 「${keyword}」입니다.`
      : '첫 화면의 글을 열지 못했습니다. 잠시 뒤에 다시 눌러 주세요.');
  }

  step(0);
  const titles = report.posts.map((post) => post.item.title.replace(/<[^>]+>/gu, ''));
  const bench = mode === 'homefeed' ? null : compareTitleWithSerp(article.title, keyword, titles);
  const notes = parseRivalNotes(await ask(buildRivalPrompt({
    mode, keyword, article: article.visible, rivals, today: input.today, titleTrouble: bench?.verdict === 'lagging' ? bench.lines.join(' ') : '',
  })), article.visible, rivals);
  if (!notes) throw new Error('고른 엔진의 답을 읽지 못했습니다. 한 번 더 눌러 주세요.');
  const titleIdea = titleIdeaOf(notes, article, keyword, titles);
  const kept = (why: string): RivalRewriteResult => {
    log(`지금 글 그대로 — ${why}`);
    return { status: 'kept', content: input.content, edits: [], added: [], titleIdea, before: summary(before), after: summary(before), rivals: rivals.length };
  };

  step(1);
  const own = (source?.material ?? '').slice(0, MAX_MATERIAL);
  const checked = await confirmGaps(notes.gaps, own, input.search);
  signal?.throwIfAborted();
  const cited = [...new Set(checked.gaps.flatMap(({ posts }) => posts))].sort((a, b) => a - b).map((n) => showRival(rivals[n - 1]!, n));
  const material = [own, ...cited, checked.found].filter(Boolean).join('\n\n') || article.visible;
  log(`상위 글 ${rivals.length}편 · 빠진 이야기 ${checked.gaps.length}가지${notes.gaps.length > checked.gaps.length ? `(확인 못 한 ${notes.gaps.length - checked.gaps.length}가지는 뺌)` : ''} · 손볼 줄 ${notes.left.length}곳`);

  step(2);
  const marks = scoreNotes(before);
  if (checked.gaps.length + notes.left.length + marks.length === 0) return kept('상위 글에 있는 이야기가 이미 다 있음');
  const parsed = parseDeskReply(await ask(buildRepairPrompt({
    mode: gateMode, article: article.visible, material, notes: [notesForMend(notes, checked.gaps, marks)], today: input.today, ending: source?.ending, memo, request: source?.request,
  })));
  if (!parsed) return kept('고친 답이 없음');
  const headings = new Set(article.sections.map(({ title }) => squash(title)).filter(Boolean));
  const held = notes.held.map(squash);
  const ground = [own, checked.found, article.visible, memo].join('\n');
  const usable = parsed.filter((edit) => !headings.has(squash(edit.find.replace(/^#+\s*/u, ''))) && edit.why !== '소제목' && edit.why !== '제목'
    && !held.some((line) => squash(edit.find).includes(line) && !squash(edit.replace).includes(line)) && !copiesRival(edit.replace, rivals, ground));
  const base = createGuardContext(mode as CompactMode, material, article.visible, memo);
  const guard = gateMode === 'homefeed' ? { ...base, removable: [...base.removable, ...notes.left.map(({ line }) => squash(line))] } : base;
  const passed = checkEdits(article, usable.slice(0, MAX_GATE_EDITS), guard);
  if (passed.skipped.length > 0) log(`쓰지 않은 고침 ${passed.skipped.length}개: ${passed.skipped.join(', ')}`);
  const { text, placed } = markPlaces(article, passed.used);
  if (placed.length === 0) return kept('자료로 받칠 수 있는 고침이 없음');

  step(3);
  const places = placed.map((edit) => ({ old: edit.find, next: edit.replace }));
  const quiet = (prompt: string): Promise<string> => ask(prompt).catch((error: unknown) => { if (signal?.aborted) throw error; return ''; });
  const [facts, ...ballots] = await Promise.all([
    quiet(buildFactPrompt(material, article.visible, places)).then((reply) => parseFacts(reply, places.length)),
    ...Array.from({ length: input.subscription ? REFEREES : 0 }, async (_v, referee) => parsePlaces(
      await quiet(buildPlacePrompt({ mode: gateMode, keyword, referee, text: showPlaces(text, places, referee), count: places.length })), places.length, referee)),
  ]);
  const chosen = placed.filter((edit, place): boolean => {
    const votes = ballots.filter((ballot) => ballot[place] === true).length;
    const why = ballots.length > 0 && votes < NEEDED ? '원래 줄이 나음'
      : facts ? (facts.has(place) ? `자료와 다름(${oneLine(facts.get(place) ?? '', 60)})` : '')
        : edit.why === '사실' || edit.why === '알맹이' ? '사실을 맞춰 보지 못함' : '';
    log(`${why ? `그대로(${why})` : '바꿈'} ${edit.why}: "${oneLine(edit.find)}" → "${oneLine(edit.replace) || '(뺌)'}"`);
    return !why;
  });
  if (chosen.length === 0) return kept(`고쳐 본 ${placed.length}곳 모두 원래 줄이 나음`);
  const mended = mendArticle(article, chosen, guard);
  if (!mended || mended.used.length === 0) return kept('고친 뒤 글 길이가 너무 달라짐');
  const after = score(mended.content);
  log(`완료 — ${mended.used.length}곳 고침 · 점수 ${before.benchmark.ourFinalScore} → ${after.benchmark.ourFinalScore} (상위 글 평균 ${after.benchmark.serpAvgFinalScore})`);
  return {
    status: 'changed', content: mended.content, titleIdea, rivals: rivals.length, before: summary(before), after: summary(after),
    edits: mended.used.map((edit: DeskEdit) => ({ old: edit.find, next: edit.replace })),
    added: checked.gaps.filter(({ answer }) => answersNow(answer, mended.used)).map(({ question }) => question),
  };
}

/** The numbers or half of the words of the answer stand in one of the new lines. */
function answersNow(answer: string, used: readonly DeskEdit[]): boolean {
  const words = answer.match(/[가-힣A-Za-z]{2,}|\d+/gu) ?? [];
  return words.length > 0 && used.some(({ find, replace }) => {
    const fresh = words.filter((word) => squash(replace).includes(word) && !squash(find).includes(word));
    return fresh.length >= Math.max(1, Math.ceil(words.length / 3));
  });
}
