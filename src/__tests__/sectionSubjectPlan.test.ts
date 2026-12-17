/**
 * [2026-12-17] A heading may be about ANOTHER subject than the post's (measured: a post about 무안군 with the heading
 * "무안 말고도 설 전 지원금 준비하는 곳이 있다" about 성주군 · 장성군 was searched as "무안군 장성군 지원금 20만" and
 * stayed empty). The plan call may name that subject per heading (sectionSubject); when it does, the heading's
 * queries, its repair queries and the clip-title check use that name. Without the field nothing changes.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { anchorSectionQuery, parseSectionSubject, sectionSubjectField } from '../crawler/issueHarness/entitySubject';
import { buildFanoutPrompt, buildIssueQueryPlan } from '../crawler/issueHarness/queryFanout';
import { sceneSourcePlan } from '../crawler/issueHarness/sources/youtubeScenePlan';
import { createYoutubeSceneSource, type SceneSourceDeps } from '../crawler/issueHarness/sources/youtubeSceneSource';
import type { YoutubeSearchVideo } from '../crawler/issueHarness/sources/youtubeSceneSearch';
import type { IssueQueryPlan } from '../crawler/issueHarness/types';
import { buildRepairPlan, initialQueryHistory } from '../main/services/issueRepairQueries';

const TITLE = '무안군 민생지원금 10만 원, 누가 받나';
const OTHER = '무안 말고도 설 전 지원금 준비하는 곳이 있다';
const headings = [
  { title: '🖼️ 썸네일', body: '' },
  { title: '같은 가족이라도 주소가 금액을 가릅니다', body: '12월 3일 기준 무안군에 주소를 둔 군민만 받는다.' },
  { title: OTHER, body: '성주군과 장성군도 설 전에 1인당 20만 원을 준비하고 있다.' },
];
type SetAnswer = Record<string, unknown>;
const answer = (sets: SetAnswer[], subjectType = 'entity'): string => JSON.stringify({
  mainSubject: '무안군', romanizedSubject: 'Muan', programName: '', contextSummary: '무안군이 민생지원금을 지급한다', subjectType,
  sets: sets.map((set, index) => ({ index: index + 1, englishQuery: '', fandomQuery: '', eventQuery: '', imageCount: 1, ...set })),
});
const SETS: SetAnswer[] = [
  { koreanQuery: '무안군 민생지원금 지급' },
  { koreanQuery: '무안군 무안사랑상품권', focusedQuery: '무안군 무안사랑상품권 지급 현장' },
  { koreanQuery: '무안군 장성군 지원금 20만', focusedQuery: '장성군 설 지원금', eventQuery: '장성군 민생지원금 발표' },
];
const planOf = (sets: SetAnswer[], subjectType?: string): Promise<IssueQueryPlan> =>
  buildIssueQueryPlan(TITLE, headings, async () => answer(sets, subjectType));
const withSection = (value: unknown): SetAnswer[] => [SETS[0], SETS[1], { ...SETS[2], sectionSubject: value }];

beforeEach(() => { vi.spyOn(console, 'log').mockImplementation(() => {}); });

describe('parseSectionSubject', () => {
  it('keeps a short name and collapses spaces', () => {
    expect(parseSectionSubject('장성군', '무안군')).toBe('장성군');
    expect(parseSectionSubject('  전남  장성군 ', '무안군')).toBe('전남 장성군');
    expect(parseSectionSubject('SK-II', '무안군')).toBe('SK-II');
  });
  it('takes the first name of a list', () => {
    expect(parseSectionSubject('성주군 · 장성군', '무안군')).toBe('성주군');
    expect(parseSectionSubject('성주군, 장성군', '무안군')).toBe('성주군');
  });
  it('is unset for an empty value, the main subject itself, a sentence or anything that is not a name', () => {
    for (const value of ['', '   ', '무안군', ' 무안 군 ', '...', '-', '군', undefined, null, 7, ['장성군'],
      '설 전에 지원금을 준비하는 다른 지역의 군청', '장성군이 지원금을 준다.', '"장성군"', '가나다라마바사아자차카타파하가나다라마바사']) {
      expect(parseSectionSubject(value, '무안군'), JSON.stringify(value)).toBeUndefined();
    }
  });
  it('gives no field for an image-slot heading', () => {
    expect(sectionSubjectField({ sectionSubject: '장성군' }, '무안군')).toEqual({ sectionSubject: '장성군' });
    expect(sectionSubjectField({ sectionSubject: '장성군' }, '무안군', true)).toEqual({});
    expect(sectionSubjectField(undefined, '무안군')).toEqual({});
  });
});

describe('anchorSectionQuery', () => {
  it('leads with the heading\'s own subject and drops the main subject', () => {
    expect(anchorSectionQuery('무안군 장성군 지원금 20만', '장성군', '무안군')).toBe('장성군 지원금 20만');
    expect(anchorSectionQuery('설 지원금 20만', '장성군', '무안군')).toBe('장성군 설 지원금 20만');
    expect(anchorSectionQuery('무안군', '장성군', '무안군')).toBe('장성군');
  });
  it('keeps the five-word limit', () => {
    expect(anchorSectionQuery('장성군 설 전 지원금 20만 원 지급 계획 발표', '장성군', '무안군').split(' ')).toHaveLength(5);
  });
});

describe('the plan', () => {
  it('asks the model for the field', () => {
    const prompt = buildFanoutPrompt(TITLE, headings);
    expect(prompt).toContain('- sectionSubject: subjectType 이 "entity" 인 글에서만 쓴다(그 밖의 글은 항상 빈 문자열).');
    expect(prompt).toContain('이 소제목이 mainSubject 가 아닌 **다른 대상**(다른 지역 · 다른 기관)을 다룰 때만');
    expect(prompt).toContain('"sectionSubject": ""');
  });
  it('searches such a heading by its own subject', async () => {
    const plan = await planOf(withSection('장성군'));
    const set = plan.querySets[2];
    expect(set.sectionSubject).toBe('장성군');
    expect(set.koreanQuery).toBe('장성군 지원금 20만');
    expect(set.focusedQuery).toBe('장성군 설 지원금');
    expect(set.eventQuery).toBe('장성군 민생지원금 발표');
    // The other headings keep the post's subject.
    expect(plan.querySets[1]).not.toHaveProperty('sectionSubject');
    expect(plan.querySets[1].koreanQuery).toBe('무안군 무안사랑상품권');
    expect(plan.mainSubject).toBe('무안군');
  });
  it('is the plan made before when the field is absent, empty, the main subject or not a name', async () => {
    const before = await planOf(SETS);
    expect(before.querySets[2].koreanQuery).toBe('무안군 장성군 지원금 20만');
    for (const value of [undefined, '', '   ', '무안군', '...', 12, '설 전에 지원금을 준비하는 다른 지역의 군청']) {
      expect(await planOf(withSection(value)), JSON.stringify(value)).toEqual(before);
    }
  });
  it('is ignored for a person subject, and never set on an image-slot heading', async () => {
    for (const type of ['celebrity', 'public-figure', 'private', 'unknown']) {
      expect(await planOf(withSection('장성군'), type), type).toEqual(await planOf(SETS, type));
    }
    const cover = await planOf([{ ...SETS[0], sectionSubject: '장성군' }, SETS[1], SETS[2]]);
    expect(cover.querySets[0]).not.toHaveProperty('sectionSubject');
    expect(cover.querySets[0].koreanQuery).toBe('무안군 민생지원금 지급');
  });
});

describe('repair queries', () => {
  const base = async (sets: SetAnswer[]): Promise<IssueQueryPlan> => planOf(sets);
  const rounds = (plan: IssueQueryPlan): string[][] => {
    const history = initialQueryHistory(plan);
    return [0, 1, 2].map((round) => buildRepairPlan(plan, new Set([OTHER]), round, history).querySets
      .flatMap((set) => [set.koreanQuery, set.fandomQuery]));
  };

  it('pursue the heading\'s own subject, never the post\'s', async () => {
    const queries = rounds(await base(withSection('장성군'))).flat().filter(Boolean);
    expect(queries.length).toBeGreaterThanOrEqual(4);
    for (const query of queries) {
      expect(query.startsWith('장성군 '), query).toBe(true);
      expect(query, query).not.toContain('무안군');
    }
  });
  it('are the ones built before when the heading has no subject of its own', async () => {
    const plan = await base(SETS);
    expect(rounds(plan)).toEqual([
      ['무안군 장성군 설 지원금', '무안군 장성군 설 지원금 자료'],
      ['무안군 장성군 설 지원금 공식', '무안군 장성군 설 지원금 발표'],
      ['무안군 장성군 설 지원금 인스타그램', '무안군 장성군 설 지원금 영상'],
    ]);
  });
});

describe('the clip-title check of the scene source', () => {
  const clip = (videoId: string, title: string): YoutubeSearchVideo =>
    ({ videoId, title, channelName: 'KBS NEWS 전남광주', verified: false, durationSec: 120, publishedText: '3일 전' });
  const MAIN = clip('muan0000009', '[전광판] 무안군 1조 원 규모 지원, 이행 방안은');
  const SECTION = clip('jang0000001', '장성군, 설 전 군민 1인당 20만 원 지원금 지급');
  const capturedBy = async (plan: IssueQueryPlan): Promise<string[]> => {
    const captured: string[] = [];
    const deps: Partial<SceneSourceDeps> = {
      search: vi.fn(async () => [MAIN, SECTION]),
      openBrowser: vi.fn(async () => ({
        async capture(videoId: string) { captured.push(videoId); return { status: 'ok' as const, buffer: Buffer.from(videoId) }; },
        async close() { /* nothing to release */ },
      })) as never,
      measure: vi.fn(async () => ({ width: 1112, height: 626, mean: 100, stdev: 50, dhash: BigInt(captured.length) << 40n })),
      save: vi.fn(async (_buffer: Buffer, videoId: string, second: number) => `file:///C:/tmp/yt-${videoId}-${second}.jpg`),
      log: vi.fn(), now: () => 0,
    };
    const source = createYoutubeSceneSource({ ...sceneSourcePlan(plan, headings), deps });
    await source.search(plan.querySets[2].koreanQuery, 1, { heading: OTHER });
    return captured;
  };

  it('hands each heading\'s own subject to the source', async () => {
    const scene = sceneSourcePlan(await planOf(withSection('장성군')), headings);
    expect(scene.headings.map((heading) => heading.subject)).toEqual([undefined, undefined, '장성군']);
    expect(scene.mainSubject).toBe('무안군');
    const plain = sceneSourcePlan(await planOf(SETS), headings);
    expect(plain.headings.some((heading) => 'subject' in heading)).toBe(false);
  });
  it('captures the clip about the heading\'s subject', async () => {
    expect(await capturedBy(await planOf(withSection('장성군')))).toEqual(['jang0000001']);
  });
  it('captures the clip it captured before when the heading has no subject of its own', async () => {
    expect(await capturedBy(await planOf(SETS, 'celebrity'))).toEqual(['muan0000009']);
  });
});
