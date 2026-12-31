/**
 * A finished homefeed article gets its title from a contest (2026-12-27, owner: "make it the best there is").
 *
 * Three writers look for titles in three directions, three readers trained on what rose and what did not put them in order without knowing
 * which one the article already has, and the front ones are checked against the article and by a reader who has only the title
 * (titleReading.ts). When none of them holds, the writer mends them once. The order the calls stand in is the one that was measured (contestPrompts.ts). Same engine as the article, never
 * another one. Any failure keeps the title the article has.
 */
import type { StructuredContent } from '../../contentGenerator';
import { buildArticleModel, renderVisibleArticle } from '../../quality/critique/sectionModel.js';
import { isWornTitle } from '../compactPrompt/compactTitleShape.js';
import { createGuardContext, rejectReason, squash } from '../deskEdit/deskPatch.js';
import { failureReason } from '../deskEdit/passTime.js';
import { namesKeywordSubject } from '../keywordTitlePrefixPolicy.js';
import { groundTitle, type TitleGround } from './contestGround.js';
import { DIRECTION_COUNT, buildTitleWriterPrompt, buildVotePrompt, parseVote, parseWrittenTitles, shuffled } from './contestPrompts.js';
import { buildMendPrompt, vetTitles } from './titleReading.js';

/** "0" skips the step. */
export const TITLE_CONTEST_ENV = 'BLN_TITLE_CONTEST';
export const TITLE_CONTEST_TIMEOUT_MS = 5 * 60 * 1000;
/**
 * Thirteen calls, three of them small: only where they come out of a monthly subscription, and only the engines that beat the title they had.
 * Unseen stories, places of 8 (lower is better): Claude 5.4 -> 3.4 (50 stories, won 38 lost 11), Codex 4.1 -> 3.2 (25 stories, won 16 lost 4).
 */
const MEASURED: ReadonlySet<string> = new Set(['agent-claude', 'agent-codex']);
const TAG = '[제목 겨루기]';
const VOTES = 3;
const MIN_VOTES = 2;
const MIN_CANDIDATES = 4;
const CHECKED = 8;
const OTHERS_SHOWN = 3;
const MIN_ARTICLE_CHARS = 150;

export interface TitleContestInput {
  readonly content: StructuredContent;
  readonly mode: string;
  readonly provider: string;
  /** deskContextFromSource() */
  readonly material: string;
  readonly keyword?: string;
  readonly searched?: boolean;
  readonly rivals?: readonly string[];
  /** The title is the person's own choice and stays. */
  readonly titleLocked: boolean;
  readonly resolveCall: () => Promise<((prompt: string, timeoutMs: number) => Promise<string>) | null>;
  /** The small model of the same engine, for the reader who sees one title and nothing else. Without it the article's own model reads. */
  readonly resolveReader?: TitleContestInput['resolveCall'];
  readonly env?: Record<string, string | undefined>;
  /** null = there is no time left for this step. */
  readonly timeoutMs?: number | null;
  readonly onLog?: (line: string) => void;
}

export interface TitleContestResult {
  readonly status: 'changed' | 'kept' | 'skipped' | 'failed';
  readonly content: StructuredContent;
  /** The lines the new title stands on (contestGround.ts). */
  readonly ground?: TitleGround;
}

/** Points per place, summed over the readers; ties keep the order of the list. */
function order(titles: readonly string[], ballots: readonly (readonly number[])[]): string[] {
  const points = titles.map((_title, i) => ballots.reduce((sum, ballot) => sum + (ballot.includes(i) ? titles.length - ballot.indexOf(i) : 0), 0));
  return titles.map((title, i) => ({ title, i })).sort((a, b) => points[b.i] - points[a.i] || a.i - b.i).map(({ title }) => title);
}

function retitle(content: StructuredContent, title: string, others: readonly string[]): StructuredContent {
  const old = String(content.selectedTitle ?? '');
  return {
    ...content,
    selectedTitle: title,
    titleCandidates: content.titleCandidates?.map((candidate) => (candidate?.text === old ? { ...candidate, text: title } : candidate)),
    // The title buttons on the result screen: the runners-up and the title that was replaced, one click away.
    titleAlternatives: [...new Set([...others, old, ...(content.titleAlternatives ?? [])])].filter((other) => other && squash(other) !== squash(title)),
  };
}

export async function runTitleContest(input: TitleContestInput): Promise<TitleContestResult> {
  const { content } = input;
  const log = (line: string): void => { try { (input.onLog ?? console.log)(`${TAG} ${line}`); } catch { /* logging must not break the step */ } };
  const keep = (status: 'kept' | 'skipped' | 'failed', why: string): TitleContestResult => {
    log(status === 'failed' ? `실패(${why.replace(/\s+/gu, ' ').slice(0, 90)}) — 지금 제목 그대로` : status === 'kept' ? why : `건너뜀(${why})`);
    return { status, content };
  };
  try {
    if (input.mode !== 'homefeed' || !MEASURED.has(input.provider)) return { status: 'skipped', content };
    if ((input.env ?? process.env)[TITLE_CONTEST_ENV] === '0') return keep('skipped', `${TITLE_CONTEST_ENV}=0`);
    if (input.titleLocked) return keep('skipped', '정해 둔 제목');
    if (input.timeoutMs === null) return keep('skipped', '남은 시간이 짧음');
    const current = String(content.selectedTitle ?? '').trim();
    const model = buildArticleModel(content);
    const article = renderVisibleArticle({ ...model, title: '', sections: model.sections.filter((s) => s.kind !== 'cta'), hashtags: [] }).replace(/^#\s*\n+/u, '');
    if (!current || squash(article).length < MIN_ARTICLE_CHARS) return keep('skipped', '글이 짧음');
    const callModel = await input.resolveCall();
    if (!callModel) return keep('skipped', '고른 엔진으로 부를 수 없음');
    const callReader = await input.resolveReader?.() ?? callModel;

    const startedAt = Date.now();
    const deadline = startedAt + (input.timeoutMs ?? TITLE_CONTEST_TIMEOUT_MS);
    /** One failed call is one voice less, not the end of the contest. */
    const askWith = (call: typeof callModel) => async (prompt: string): Promise<string> => {
      const left = deadline - Date.now();
      if (left < 5_000) return '';
      try { return await call(prompt, left); } catch (error: unknown) { log(`한 번 답을 못 받음(${failureReason(error).slice(0, 60)})`); return ''; }
    };
    const [ask, askReader] = [askWith(callModel), askWith(callReader)];
    const keyword = String(input.keyword ?? '').trim();
    const writer = (direction: number): string => buildTitleWriterPrompt({ direction, article, keyword, rivals: input.rivals, searched: input.searched });
    log('다 쓴 글로 제목을 여러 방향에서 짓는 중');
    const written = (await Promise.all(Array.from({ length: DIRECTION_COUNT }, (_v, direction) => ask(writer(direction))))).flatMap(parseWrittenTitles);
    const guard = createGuardContext('homefeed', input.material, article);
    const standing = (made: readonly string[]): Map<string, TitleGround> => new Map(made.flatMap((title) => {
      const usable = squash(title) !== squash(current) && !isWornTitle(title)
        && !rejectReason({ why: '제목', find: current, replace: title, proof: '' }, guard)
        && (!input.searched || !namesKeywordSubject(keyword, current) || namesKeywordSubject(keyword, title));
      const ground = usable ? groundTitle(title, input.material, article) : null;
      return ground ? [[title, ground] as const] : [];
    }));
    const grounds = standing(written);
    if (written.length === 0) return keep('kept', '새 제목을 받지 못해 지금 제목 그대로');
    // Too few to put in order: the title the article has stays when it reads right, and only then.
    const few = grounds.size < MIN_CANDIDATES;
    if (few) log(`쓸 만한 새 제목이 ${grounds.size}개뿐이라 지금 제목부터 확인`);

    const titles = [current, ...grounds.keys()];
    const ballots = few ? [] : (await Promise.all(Array.from({ length: VOTES }, async (_v, i) => {
      const places = shuffled(titles.map((_title, place) => place), `${current}|${i}`);
      return parseVote(await ask(buildVotePrompt(places.map((place) => titles[place]))), titles.length).map((n) => places[n]);
    }))).filter((ballot) => ballot.length > 0);
    if (!few && ballots.length < MIN_VOTES) return keep('failed', '제목 차례를 매기지 못함');
    const ranked = order(titles, ballots);
    const front = ranked.slice(0, CHECKED);
    let vetted = await vetTitles({ article, titles: front, ask, askReader, log });
    if (vetted.good.length === 0 && vetted.misread.length > 0) {
      log('앞선 제목이 모두 잘못 읽혀서 고쳐 짓는 중');
      const mended = standing(parseWrittenTitles(await ask(buildMendPrompt(writer(0), vetted.misread))).filter((title) => !titles.includes(title)));
      mended.forEach((ground, title) => grounds.set(title, ground));
      const again = [...[...mended.keys()].slice(0, CHECKED - 1), ...(front.includes(current) ? [] : [current])];
      if (again.length > 0) vetted = await vetTitles({ article, titles: again, ask, askReader, log });
    }
    const seconds = Math.round((Date.now() - startedAt) / 1000);
    log(`새 제목 ${grounds.size}개, 차례를 매긴 눈 ${ballots.length}번 · ${seconds}초 — ${front.slice(0, 3).map((title, i) => `${i + 1}. ${title}`).join(' / ')}`);
    const [best, ...others] = [...vetted.good, ...vetted.unread];
    const ground = best ? grounds.get(best) : undefined;
    if (!best || !ground) return keep('kept', best ? '지금 제목이 맨 앞이라 그대로' : '앞선 제목이 글과 맞는지 확인되지 않아 지금 제목 그대로');
    log(`"${current}" → "${best}"`);
    return { status: 'changed', content: retitle(content, best, others.slice(0, OTHERS_SHOWN)), ground };
  } catch (error: unknown) {
    return keep('failed', failureReason(error));
  }
}
