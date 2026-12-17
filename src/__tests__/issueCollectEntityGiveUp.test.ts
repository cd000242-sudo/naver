/**
 * [2026-12-17] Measured on the owner's subsidy post (subject "무안군"): one heading found no photo in any of the three
 * repair rounds and they took over two minutes. For a subject that is not a person (plan subjectType "entity") a
 * heading whose first repair round verified no photo at all skips the remaining rounds, with one line in the progress
 * log. Every other subject type runs all the rounds it ran before. Network-free: the collector and the plan are fakes.
 */
import { describe, expect, it, vi } from 'vitest';
import { collectWithAutoWiden } from '../main/services/issueCollectWiden';
import { headingsToGiveUp, repairGiveUpLine } from '../main/services/issueRepairQueries';
import type { IssueHarnessOptions, IssueHarnessResult, IssueQueryPlan } from '../crawler/issueHarness/types';

type SubjectType = IssueQueryPlan['subjectType'];
const TITLES = ['주소가 금액을 가릅니다', '무안 말고도 준비하는 곳', '1~2월 소식'];
const [FOUND_LATER, NEVER_FOUND, FILLED] = TITLES;
const payload = { title: '무안군 민생지원금', headings: TITLES.map((title) => ({ title, body: `${title} 본문` })) };
const plan = (subjectType?: SubjectType): IssueQueryPlan => ({
  mainSubject: '무안군', romanizedSubject: '', contextSummary: '', programName: '', aiGenerated: true,
  querySets: TITLES.map((heading) => ({ heading, koreanQuery: `무안군 ${heading}`, englishQuery: '', fandomQuery: '', eventQuery: '', broaderQuery: '무안군' })),
  ...(subjectType ? { subjectType } : {}),
});
const result = (images: Record<string, string[]>): IssueHarnessResult => ({
  images,
  candidates: Object.fromEntries(Object.entries(images).map(([heading, urls]) => [heading, urls.map((url) => ({ url, sourceName: 'naver', query: 'q' }))])),
  stats: { totalCandidates: 5, afterFilter: 5, perSource: {}, aiPlanUsed: true },
});
const FIRST = result({ [FOUND_LATER]: [], [NEVER_FOUND]: [], [FILLED]: ['first'] });

interface Run { calls: string[][]; messages: string[]; out: Awaited<ReturnType<typeof collectWithAutoWiden>> }
/** `repairs[n]` is what repair round n+1 returns; an Error is thrown instead. Rounds past the list find nothing. */
async function run(subjectType: SubjectType, repairs: Array<IssueHarnessResult | Error>): Promise<Run> {
  const calls: string[][] = [];
  const messages: string[] = [];
  let repair = 0;
  const collect = vi.fn(async (_payload: unknown, options: IssueHarnessOptions): Promise<IssueHarnessResult> => {
    calls.push((options.plan?.querySets ?? []).map((set) => set.heading));
    if (calls.length === 1) return FIRST;
    const next = repairs[repair++] ?? result({});
    if (next instanceof Error) throw next;
    return next;
  });
  const out = await collectWithAutoWiden(payload, { onProgress: (info) => messages.push(info.message) },
    { collect, plan: vi.fn(async () => plan(subjectType)), newRegistry: () => ({ hashes: [] }) });
  return { calls, messages, out };
}

describe('headingsToGiveUp', () => {
  const searched = new Set([FOUND_LATER, NEVER_FOUND]);
  const second = result({ [FOUND_LATER]: ['a'], [NEVER_FOUND]: [] });

  it('names the headings of the first repair round that verified no photo, for an entity only', () => {
    expect(headingsToGiveUp(plan('entity'), 0, searched, second)).toEqual([NEVER_FOUND]);
    expect(headingsToGiveUp(plan('entity'), 0, searched, result({}))).toEqual([FOUND_LATER, NEVER_FOUND]);
    // A verified photo that was not placed still counts as found.
    const unplaced: IssueHarnessResult = { ...second, candidates: { ...second.candidates, [NEVER_FOUND]: [{ url: 'b', sourceName: 'naver', query: 'q' }] } };
    expect(headingsToGiveUp(plan('entity'), 0, searched, unplaced)).toEqual([]);
  });
  it('is empty after the first round and for every other subject type', () => {
    expect(headingsToGiveUp(plan('entity'), 1, searched, second)).toEqual([]);
    expect(headingsToGiveUp(plan('entity'), 2, searched, second)).toEqual([]);
    for (const type of ['celebrity', 'public-figure', 'private', 'unknown', undefined] as const) {
      expect(headingsToGiveUp(plan(type), 0, searched, second), String(type)).toEqual([]);
    }
  });
  it('writes one Korean line naming the heading', () => {
    expect(repairGiveUpLine(NEVER_FOUND)).toBe(`⏭️ "${NEVER_FOUND}" — 첫 추적에서 통과한 사진이 없어 남은 추적은 건너뜁니다`);
  });
});

describe('repair rounds for an entity', () => {
  it('drops the heading that found nothing in the first round and keeps pursuing nothing else', async () => {
    const { calls, messages, out } = await run('entity', [result({ [FOUND_LATER]: ['later'], [NEVER_FOUND]: [] })]);
    expect(calls).toEqual([TITLES, [FOUND_LATER, NEVER_FOUND]]);
    expect(out.images).toEqual({ [FOUND_LATER]: ['later'], [NEVER_FOUND]: [], [FILLED]: ['first'] });
    expect(messages).toContain(repairGiveUpLine(NEVER_FOUND));
    expect(out.widen?.lines).toContain(repairGiveUpLine(NEVER_FOUND));
    expect(out.widen).toMatchObject({ emptyCount: 2, filledCount: 1 });
    expect(out.widen?.lines.at(-1)).toBe('🔎 넓혀 찾기 결과: 빈 소제목 2개 중 1개를 채웠습니다');
  });
  it('drops every heading that found nothing, so the second and third rounds never run', async () => {
    // Both empty headings find nothing in round 1: both are dropped, rounds 2 and 3 never run.
    const { calls, messages } = await run('entity', [result({})]);
    expect(calls).toHaveLength(2);
    expect(messages.filter((message) => message.startsWith('⏭️'))).toEqual([repairGiveUpLine(FOUND_LATER), repairGiveUpLine(NEVER_FOUND)]);
  });
  it('does not drop a heading when the first round failed for another reason', async () => {
    const { calls, messages } = await run('entity', [new Error('temporary network timeout'), result({ [FOUND_LATER]: ['later'], [NEVER_FOUND]: ['found'] })]);
    expect(calls).toEqual([TITLES, [FOUND_LATER, NEVER_FOUND], [FOUND_LATER, NEVER_FOUND]]);
    expect(messages.some((message) => message.startsWith('⏭️'))).toBe(false);
  });
});

describe('repair rounds for every other subject type', () => {
  it.each(['celebrity', 'public-figure', 'private', 'unknown', undefined] as const)('%s: all three rounds still run for the unfound heading', async (subjectType) => {
    const { calls, messages, out } = await run(subjectType, [result({ [FOUND_LATER]: ['later'], [NEVER_FOUND]: [] })]);
    expect(calls).toEqual([TITLES, [FOUND_LATER, NEVER_FOUND], [NEVER_FOUND], [NEVER_FOUND]]);
    expect(messages.some((message) => message.startsWith('⏭️'))).toBe(false);
    expect(out.widen?.lines).toEqual([
      '🔎 빈 소제목 2개 — 블로그 · 커뮤니티 · 해외까지 넓혀 찾습니다',
      '🔎 자료 추적 1/3: 원자료 집중 · 2칸',
      '🔎 자료 추적 2/3: 공식 출처·원문 · 1칸',
      '🔎 자료 추적 3/3: SNS·영상 맥락 · 1칸',
      '🔎 넓혀 찾기 결과: 빈 소제목 2개 중 1개를 채웠습니다',
    ]);
  });
});
