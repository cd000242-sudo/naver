/**
 * [2026-12-28 owner] "Why did you capture the site itself?" A post about season 9 got a screenshot of a news page about
 * season 25: the wide search asked for a name every season has, and the last step photographed an article page.
 * Network-free: search, download and the picture check are fakes.
 */
import { readFileSync } from 'fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const naver = vi.hoisted(() => ({ asked: [] as string[], items: [] as unknown[] }));
const gate = vi.hoisted(() => ({ seen: [] as string[][] }));
vi.mock('../crawler/issueHarness/sources/naverApiSource.js', async importOriginal => ({
  ...(await importOriginal<object>()),
  naverApiSource: { name: 'naver', search: async (query: string) => { naver.asked.push(query); return naver.items; } },
}));
vi.mock('../crawler/issueHarness/funnel.js', async importOriginal => ({
  ...(await importOriginal<object>()),
  refineHeadingCandidates: async (pool: Array<{ url: string }>) => {
    gate.seen.push(pool.map(item => item.url));
    return { clean: [], fetched: pool.length, duplicates: 0, visionUsed: true, watermarkRejected: 0, attemptedUrls: pool.map(item => item.url), weakSectionPhotos: 0 };
  },
}));

import { namedWithCohort } from '../crawler/issueHarness/programCohort';
import { sameSeasonPhotos } from '../crawler/issueHarness/candidateAdmission';
import { buildIssueQueryPlan } from '../crawler/issueHarness/queryFanout';
import { addOverlayOnly, createCreditedFallbackSink } from '../crawler/issueHarness/creditedFallback';
import { collectIssueImages } from '../crawler/issueHarness/harness';
import { fillLastResort } from '../main/services/issueLastResort';
import type { IssueCandidateImage, IssueHarnessResult, IssueQueryPlan } from '../crawler/issueHarness/types';

const TOPIC = '나솔 9기 영숙';
const image = (url: string, caption: string): IssueCandidateImage => ({ url, sourceName: 'naver', query: 'q', caption, pageUrl: 'https://news.example.com/1' });
const RIGHT = image('https://i.example.com/right.jpg', "'나는 SOLO' 9기 영숙, 광수 선택");
const OTHER_SEASON = image('https://i.example.com/other.jpg', "'나솔' 25기 영숙, 내년 결혼");
const NO_SEASON = image('https://i.example.com/none.jpg', '영숙 추어탕 돌잔치 답례');

beforeEach(() => { naver.asked = []; naver.items = []; gate.seen = []; });

describe('기수가 있는 방송 출연자는 기수까지 붙여 찾는다', () => {
  it('이름 앞에 프로그램과 기수를 붙이고, 다른 주제는 그대로 둔다', () => {
    expect(namedWithCohort('영숙', TOPIC)).toBe('나는 솔로 9기 영숙');
    expect(namedWithCohort('9기 영숙', TOPIC)).toBe('9기 영숙');
    for (const topic of ['백지영 정석원', '나솔 9기와 25기 영숙', '나솔사계 9기 영숙', '9기 입학식']) expect(namedWithCohort('영숙', topic), topic).toBe('영숙');
    expect(namedWithCohort('', TOPIC)).toBe('');
  });

  it('계획의 넓은 검색말과 소제목 검색말에 기수가 들어간다', async () => {
    const answer = JSON.stringify({ mainSubject: '영숙', programName: '나는 솔로', subjectType: 'private', contextSummary: '돌잔치',
      sets: [{ index: 1, koreanQuery: '영숙 광수 돌잔치 드레스 슈트' }, { index: 2, koreanQuery: '' }] });
    const plan = await buildIssueQueryPlan(TOPIC, [{ title: '올림머리에 블랙 원피스', body: '돌잔치' }, { title: '🖼️ 썸네일', body: '' }], async () => answer);
    expect(plan.mainSubject).toBe('영숙');
    expect(plan.querySets.map(set => set.broaderQuery)).toEqual(['나는 솔로 9기 영숙', '나는 솔로 9기 영숙']);
    for (const set of plan.querySets) expect(set.koreanQuery).toMatch(/9기/);
    expect(plan.querySets[0].koreanQuery.split(' ').length).toBeLessThanOrEqual(5);
  });

  it('기수가 없는 주제의 검색말은 예전과 같다', async () => {
    const answer = JSON.stringify({ mainSubject: '백지영', programName: '', subjectType: 'celebrity', sets: [{ index: 1, koreanQuery: '백지영 딸 등교' }] });
    const plan = await buildIssueQueryPlan('백지영 딸 등교', [{ title: '등굣길', body: '' }], async () => answer);
    expect(plan.querySets[0]).toMatchObject({ koreanQuery: '백지영 딸 등교', broaderQuery: '백지영' });
  });
});

describe('빈 칸의 넓은 찾기', () => {
  it('사진 설명에 같은 기수와 그 이름이 함께 있는 것만 고른다', () => {
    expect(sameSeasonPhotos([OTHER_SEASON, RIGHT, NO_SEASON], TOPIC, '영숙')).toEqual([RIGHT]);
    expect(sameSeasonPhotos([RIGHT], '백지영 딸 등교', '백지영')).toEqual([]);
  });

  const plan = { mainSubject: '영숙', romanizedSubject: '', contextSummary: '', programName: '나는 솔로', subjectType: 'private', aiGenerated: true,
    querySets: [{ heading: '마이크', koreanQuery: '9기 영숙 마이크', englishQuery: '', fandomQuery: '', eventQuery: '', broaderQuery: '나는 솔로 9기 영숙', recommendedImages: 1 }] } as unknown as IssueQueryPlan;
  const run = (options: object) => collectIssueImages({ title: TOPIC, mainKeyword: TOPIC, headings: [{ title: '마이크', body: '아기가 마이크를 쥐었다' }] } as never,
    { plan, scope: { allowedSources: [] }, ...options } as never);

  it('사진 심사가 있으면 장면 낱말이 없어도 같은 기수의 사진을 심사에 올린다', async () => {
    naver.items = [OTHER_SEASON, NO_SEASON, RIGHT];
    await run({ visionRoute: { vendor: 'agent-claude', label: 'x', free: true } });
    expect(naver.asked).toContain('나는 솔로 9기 영숙');
    expect(gate.seen).toEqual([[RIGHT.url]]);
  });

  it('사진 심사가 없으면 예전처럼 장면 낱말까지 맞아야 한다', async () => {
    naver.items = [RIGHT];
    await run({});
    expect(gate.seen).toEqual([]);
  });
});

describe('마지막 채우기는 본 사진만 쓴다', () => {
  const near = (url: string) => ({ candidate: image(url, "'나는 SOLO' 9기 영숙"), width: 900, height: 700, dhash: 0x0n, relevanceScore: 40, qualityScore: 70, evidenceLevel: 'context' }) as never;
  const nothing = { images: {}, candidates: {}, stats: { totalCandidates: 0, afterFilter: 0, perSource: {}, aiPlanUsed: true } } as unknown as IssueHarnessResult;
  const fill = (topic: string) => {
    const sink = createCreditedFallbackSink();
    addOverlayOnly(sink, '썸네일', near('https://i.example.com/still.jpg'), true);
    const headings = [{ title: '마이크', body: '' }];
    const plan = { mainSubject: '영숙', subjectType: 'private', querySets: [] } as unknown as IssueQueryPlan;
    return fillLastResort({ title: topic, mainKeyword: topic, headings } as never, plan, nothing, sink, { hashes: [] }, {});
  };

  it('기수까지 확인된 방송 장면은 일반인 출연자 글에서도 다른 칸에 쓴다', () => {
    expect(fill(TOPIC).images).toEqual({ 마이크: ['https://i.example.com/still.jpg'] });
    expect(fill('영숙 이웃 갈등 재판')).toBe(nothing);
  });

  it('뉴스 화면을 찍는 길이 없다', () => {
    const source = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    expect(source('main/services/issueLastResort.ts')).not.toMatch(/capturePages|headlineScreens|fetchNaverSearch/);
    expect(source('crawler/pageCapture/capturePages.ts')).not.toMatch(/headline/i);
  });
});

describe('사진 심사 질문', () => {
  it('딱 맞지 않아도 신원이 확인된 방송 장면은 예비 자료로 남기게 한다', () => {
    const source = readFileSync(new URL('../crawler/issueHarness/visionGate.ts', import.meta.url), 'utf8');
    expect(source).toMatch(/예비 자료다/);
  });
});
