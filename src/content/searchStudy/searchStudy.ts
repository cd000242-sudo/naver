/**
 * The study before the article: read the result page, find the gap, look up what is missing (2026-12-27).
 *
 * The question-splitting research of 2026-10-13 was skipped for every subscription engine ("the answer is slow"), so people who write
 * with Claude Code or Codex never had it, and no mode had ever looked at the page the article has to stand on. This is one light call and
 * at most three searches. Whatever fails, the article is written from what was collected: nothing here throws or changes the engine.
 */
import type { SearchScreen } from '../../crawler/searchScreen/screenTypes.js';
import { buildStudyPrompt, parseStudyPlan } from './studyPrompt.js';
import type { SearchStudy, StudyGap, StudyPlan } from './studyTypes.js';

const TAG = '[빈자리 조사]';
const MAX_SEARCHES = 3;
const DOCS_PER_SEARCH = 2;
const DOC_CHARS = 2_600;
const SEARCH_MS = 20_000;

export interface FoundDocument { readonly title: string; readonly body: string; readonly url?: string }

export interface StudyDeps {
  /** null when the page could not be read. */
  readonly readScreen: (keyword: string) => Promise<SearchScreen | null>;
  /** One light call on the engine the person chose; null when it has none. */
  readonly ask: ((prompt: string) => Promise<string>) | null;
  /** Articles for a search word; [] when there are none or no search key is set. */
  readonly search: (query: string, options: { readonly max: number; readonly deadlineAt: number }) => Promise<readonly FoundDocument[]>;
  readonly log: (line: string) => void;
}

export interface StudyInput {
  readonly keyword: string;
  readonly mode: string;
  readonly material: string;
  readonly today: string;
  readonly request?: string;
}

export interface StudyResult {
  readonly study: SearchStudy | null;
  /** Text to append to the collected material, '' when nothing was looked up. */
  readonly extraMaterial: string;
}

const flat = (text: string): string => text.replace(/\s+/gu, ' ').trim();

async function askPlan(input: StudyInput, screen: SearchScreen | null, deps: StudyDeps): Promise<StudyPlan | null> {
  if (!deps.ask) return null;
  try {
    const plan = parseStudyPlan(await deps.ask(buildStudyPrompt({ ...input, screen })));
    if (!plan) deps.log(`${TAG} 답을 읽지 못해 검색 화면만 넘깁니다.`);
    return plan;
  } catch (error) {
    deps.log(`${TAG} 물어보지 못해 검색 화면만 넘깁니다: ${String((error as Error)?.message || error).split('\n')[0].slice(0, 90)}`);
    return null;
  }
}

/** Articles that are not in the material yet, one block per question. */
export async function lookUpGaps(plan: Pick<StudyPlan, 'gaps'>, material: string, deps: Pick<StudyDeps, 'search'>, most = MAX_SEARCHES): Promise<ReadonlyMap<string, string>> {
  const known = flat(material);
  const deadlineAt = Date.now() + SEARCH_MS;
  const wanted = plan.gaps.filter((gap) => !gap.found && gap.search).slice(0, most);
  const found = await Promise.all(wanted.map(async (gap) => {
    const documents = await deps.search(gap.search, { max: DOCS_PER_SEARCH, deadlineAt }).catch(() => [] as readonly FoundDocument[]);
    const fresh = documents.filter((doc) => { const sample = flat(doc.body).slice(40, 140); return sample.length >= 60 && !known.includes(sample); });
    return [gap.question, fresh] as const;
  }));
  const used = new Set<string>();
  const blocks = found.flatMap(([question, documents]) => {
    const own = documents.filter((doc) => { const key = flat(doc.body).slice(0, 120); if (used.has(key)) return false; used.add(key); return true; });
    if (own.length === 0) return [];
    const texts = own.map((doc) => `제목: ${flat(doc.title)}\n${doc.body.trim().slice(0, DOC_CHARS)}`);
    return [[question, `[더 찾아본 자료 — "${question}"]\n${texts.join('\n\n')}`] as const];
  });
  return new Map(blocks);
}

export async function studyBeforeWriting(input: StudyInput, deps: StudyDeps): Promise<StudyResult> {
  const screen = await deps.readScreen(input.keyword).catch(() => null);
  if (screen) deps.log(`${TAG} 검색 화면: AI 브리핑 ${screen.briefing.length ? '있음' : '없음'} · 글 ${screen.posts.length}편 · 이어서 찾는 말 ${screen.related.length}개`);
  const plan = await askPlan(input, screen, deps);
  if (!plan) return { study: screen ? { screen, reader: '', told: [], gaps: [], conflict: '' } : null, extraMaterial: '' };

  for (const told of plan.told) deps.log(`${TAG} 벌써 다 아는 이야기: ${told}`);
  const looked = await lookUpGaps(plan, input.material, deps);
  const gaps: StudyGap[] = plan.gaps.map(({ question, why, found }) => ({ question, why, answer: found ? 'material' : looked.has(question) ? 'searched' : 'open' }));
  const said = { material: '모은 자료에 답이 있음', searched: '더 찾아서 답을 넣음', open: '답을 못 찾아 뺌' } as const;
  for (const gap of gaps) deps.log(`${TAG} 빈자리: ${gap.question} (${said[gap.answer]})`);
  return { study: { screen, reader: plan.reader, told: plan.told, gaps, conflict: plan.conflict }, extraMaterial: [...looked.values()].join('\n\n') };
}
