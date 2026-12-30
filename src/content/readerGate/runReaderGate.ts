/**
 * The finished article is read by people before it leaves; what they still had to search for is looked up, the places where they left are
 * mended, and every mend has to win a blind choice against the line it replaces (2026-12-28; why and what was measured: gateReaders.ts,
 * gateReferee.ts). Same engine as the article, never another one. Any failure keeps the article as it is, and nothing here hands the
 * person a list of things to fix.
 */
import type { StructuredContent } from '../../contentGenerator';
import { buildDuel, duelNotes, readDuel } from '../citedAnswers/citedDuel.js';
import { createGuardContext, parseDeskReply, squash, type DeskEdit } from '../deskEdit/deskPatch.js';
import { failureReason } from '../deskEdit/passTime.js';
import { copiesRival } from '../rivalRewrite/rivalRead.js';
import { lookUpGaps, type StudyDeps } from '../searchStudy/searchStudy.js';
import type { SearchStudy } from '../searchStudy/studyTypes.js';
import type { SentenceEnding } from '../sentenceEnding.js';
import { buildFactPrompt, parseFacts } from './gateFacts.js';
import { checkEdits, markPlaces, mendArticle, openArticle } from './gateMend.js';
import { buildReaderPrompts, isGateMode, parseReaderNotes, type ReaderNotes } from './gateReaders.js';
import { NEEDED, REFEREES, buildPlacePrompt, parsePlaces, showPlaces } from './gateReferee.js';
import { MAX_GATE_EDITS, buildRepairPrompt } from './gateRepair.js';

/** "0" skips the step. */
export const READER_GATE_ENV = 'BLN_READER_GATE';
export const READER_GATE_TIMEOUT_MS = 5 * 60 * 1000;
/** Seven or eight calls: only where they come out of a monthly subscription, and only engines that were compared. */
const MEASURED: ReadonlySet<string> = new Set(['agent-claude', 'agent-codex']);
const TAG = '[독자 심사]';
const MIN_CHARS = 150;
/** A post people search for has to end the search; a feed post only owes the answer it made them curious about. */
const LOOK_UPS = Object.freeze({ homefeed: 3, seo: 5, mate: 5 });

export interface ReaderGateInput {
  readonly content: StructuredContent;
  readonly mode: string;
  readonly provider: string;
  /** deskContextFromSource() */
  readonly material: string;
  readonly memo?: string;
  readonly request?: string;
  readonly keyword?: string;
  readonly study?: SearchStudy | null;
  /** "2026년 12월 28일" */
  readonly today: string;
  readonly ending?: SentenceEnding;
  readonly resolveCall: () => Promise<((prompt: string, timeoutMs: number) => Promise<string>) | null>;
  /** Articles for a search word (searchStudy/studySource.ts); without it only the material can answer. */
  readonly search?: StudyDeps['search'];
  readonly env?: Record<string, string | undefined>;
  /** null = there is no time left for this step. */
  readonly timeoutMs?: number | null;
  readonly onLog?: (line: string) => void;
}

export interface ReaderGateResult {
  readonly status: 'changed' | 'kept' | 'skipped' | 'failed';
  readonly content: StructuredContent;
  /** The changes that were used, for records that quote the article (deskHarmony.ts). */
  readonly edits: readonly DeskEdit[];
  /** What was looked up for a used change: belongs to the material from here on. */
  readonly extraMaterial: string;
}

const oneLine = (text: string, max = 70): string => text.replace(/\s+/gu, ' ').trim().slice(0, max);

/** A line a reader stayed for is not touched, unless it is wrong. */
const sparesHeldLines = (edit: DeskEdit, held: readonly string[]): boolean => {
  const found = squash(edit.find);
  return edit.why === '사실' || !held.some((line) => found === line || (found.includes(line) && !squash(edit.replace).includes(line)));
};

/** One question per search word, the readers taking turns so that everybody's first one is asked. */
function openQuestions(read: readonly ReaderNotes[], most: number): ReaderNotes['open'] {
  const turns = Array.from({ length: most }, (_v, i) => read.flatMap((notes) => notes.open.slice(i, i + 1))).flat();
  return turns.filter((ask, i) => turns.findIndex((other) => squash(other.search) === squash(ask.search)) === i).slice(0, most);
}

export async function runReaderGate(input: ReaderGateInput): Promise<ReaderGateResult> {
  const { content, mode } = input;
  const log = (line: string): void => { try { (input.onLog ?? console.log)(`${TAG} ${line}`); } catch { /* logging must not break the step */ } };
  const keep = (status: 'kept' | 'skipped' | 'failed', why: string): ReaderGateResult => {
    log(status === 'failed' ? `실패(${oneLine(why, 90)}) — 지금 글 그대로` : status === 'kept' ? why : `건너뜀(${why})`);
    return { status, content, edits: [], extraMaterial: '' };
  };
  try {
    if (!isGateMode(mode) || !MEASURED.has(input.provider)) return { status: 'skipped', content, edits: [], extraMaterial: '' };
    if ((input.env ?? process.env)[READER_GATE_ENV] === '0') return keep('skipped', `${READER_GATE_ENV}=0`);
    if (input.timeoutMs === null) return keep('skipped', '남은 시간이 짧음');
    const article = openArticle(content);
    if (squash(article.visible).length < MIN_CHARS || squash(input.material).length < MIN_CHARS) return keep('skipped', '글이나 자료가 짧음');
    const callModel = await input.resolveCall();
    if (!callModel) return keep('skipped', '고른 엔진으로 부를 수 없음');

    const startedAt = Date.now();
    const deadline = startedAt + (input.timeoutMs ?? READER_GATE_TIMEOUT_MS);
    /** One failed call is one voice less, not the end of the step. */
    const ask = async (prompt: string): Promise<string> => {
      const left = deadline - Date.now();
      if (left < 5_000) return '';
      try { return await callModel(prompt, left); } catch (error: unknown) { log(`한 번 답을 못 받음(${failureReason(error).slice(0, 60)})`); return ''; }
    };
    const keyword = String(input.keyword ?? '').trim();
    const { study } = input;
    log(mode === 'homefeed' ? '첫 화면을 넘기는 사람 눈으로 다 쓴 글을 읽는 중' : '검색해서 들어온 사람 눈으로 다 쓴 글을 읽는 중');
    const rivals = mode === 'mate' ? study?.cited?.posts ?? [] : [];
    const duel = rivals.length > 0 ? buildDuel({ keyword, questions: (study?.cited?.answers ?? []).map(({ question }) => question), title: article.title, body: article.visible, posts: rivals }) : null;
    const duelled = duel ? ask(duel.prompt).then((reply) => readDuel(reply, duel, article.visible)) : Promise.resolve([]);
    const readers = (await Promise.all(buildReaderPrompts({
      mode, article: article.visible, keyword, reader: study?.reader, told: study?.told,
      questions: [...(study?.gaps ?? []).filter((gap) => gap.answer !== 'open').map((gap) => gap.question), ...(study?.screen?.related ?? [])],
    }).map(async (prompt) => parseReaderNotes(await ask(prompt))))).filter((notes): notes is ReaderNotes => notes !== null);
    if (readers.length === 0) return keep('failed', '읽은 사람의 답을 받지 못함');
    const rounds = await duelled;
    if (rounds.length > 0) log(`AI 브리핑에 뽑힌 글 ${rivals.length}편과 이름을 가리고 견줌 — 물음 ${rounds.length}개 가운데 우리 문장이 나은 것 ${rounds.filter(({ won }) => won).length}개`);
    const read = rounds.length > 0 ? [...readers, { lines: duelNotes(rounds), left: [], held: rounds.filter(({ won }) => won).map(({ sentence }) => sentence), open: [] }] : readers;
    for (const line of read.flatMap((notes) => notes.lines)) log(oneLine(line, 120));

    const questions = openQuestions(read, LOOK_UPS[mode]);
    const looked = input.search && questions.length > 0
      ? await lookUpGaps({ gaps: questions.map(({ question, search }) => ({ question, why: '', found: '', search })) }, input.material, { search: input.search }, LOOK_UPS[mode]) : new Map<string, string>();
    const extraMaterial = [...looked.values()].join('\n\n');
    if (looked.size > 0) log(`읽은 사람이 또 찾아볼 것 ${looked.size}가지를 대신 찾아왔습니다: ${[...looked.keys()].map((q) => oneLine(q, 40)).join(' / ')}`);
    const material = [input.material, extraMaterial].filter(Boolean).join('\n\n');

    const parsed = parseDeskReply(await ask(buildRepairPrompt({ mode, article: article.visible, material, notes: read.map((notes) => notes.lines), today: input.today, ending: input.ending, memo: input.memo, request: input.request })));
    if (!parsed) return keep('failed', '고친 답을 읽을 수 없음');
    const held = read.flatMap((notes) => notes.held).map(squash).filter((line) => line.length >= 6);
    const base = createGuardContext(mode, material, article.visible, input.memo);
    // A feed reader's exit line may simply go. In a post people search for, a dull line can carry the condition somebody needs.
    const guard = mode === 'homefeed' ? { ...base, removable: [...base.removable, ...read.flatMap((notes) => notes.left).map(squash)] } : base;
    const known = rivals.length > 0 ? `${material}\n${article.visible}` : '';
    const checked = checkEdits(article, parsed.filter((edit) => sparesHeldLines(edit, held) && !(rivals.length > 0 && copiesRival(edit.replace, rivals, known))).slice(0, MAX_GATE_EDITS), guard);
    if (checked.skipped.length > 0) log(`쓰지 않은 고침 ${checked.skipped.length}개: ${checked.skipped.join(', ')}`);
    const { text, placed } = markPlaces(article, checked.used);
    if (placed.length === 0) return keep('kept', '고칠 곳이 없어 지금 글 그대로');

    const places = placed.map((edit) => ({ old: edit.find, next: edit.replace }));
    const [facts, ...ballots] = await Promise.all([
      ask(buildFactPrompt(material, article.visible, places)).then((reply) => parseFacts(reply, places.length)),
      ...Array.from({ length: REFEREES }, async (_v, referee) => parsePlaces(
        await ask(buildPlacePrompt({ mode, keyword, referee, text: showPlaces(text, places, referee), count: places.length })), places.length, referee)),
    ]);
    const votes = placed.map((_edit, place) => ballots.filter((ballot) => ballot[place] === true).length);
    /** '' = may be used. Without a readable fact check only lines that go, or change their wording, may. */
    const against = placed.map((edit, place) => {
      if (votes[place] < NEEDED) return '원래 줄이 나음';
      if (facts) return facts.has(place) ? `자료와 다름${facts.get(place) ? `(${oneLine(String(facts.get(place)), 60)})` : ''}` : '';
      return edit.why === '사실' || edit.why === '알맹이' ? '사실을 맞춰 보지 못함' : '';
    });
    const chosen = placed.filter((_edit, place) => !against[place]);
    placed.forEach((edit, place) => log(`${against[place] ? `그대로(${against[place]})` : '바꿈'} ${votes[place]}/${REFEREES} ${edit.why}: "${oneLine(edit.find)}" → "${oneLine(edit.replace) || '(뺌)'}"`));
    const seconds = Math.round((Date.now() - startedAt) / 1000);
    if (chosen.length === 0) return keep('kept', `고쳐 본 ${placed.length}곳 모두 쓰지 않고 지금 글 그대로 · ${seconds}초`);
    const mended = mendArticle(article, chosen, guard);
    if (!mended || mended.used.length === 0) return keep('failed', '고친 뒤 글 길이가 너무 달라짐');
    log(`완료 — ${placed.length}곳을 원래 줄과 견줘 ${mended.used.length}곳 바꿈 · ${seconds}초`);
    return { status: 'changed', content: mended.content, edits: mended.used, extraMaterial };
  } catch (error: unknown) {
    return keep('failed', failureReason(error));
  }
}
