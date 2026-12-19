/**
 * [2026-12-17] A post whose subject is a place / public body / policy (plan subjectType "entity"), measured on the
 * owner's subsidy post (subject "무안군"): years-old broadcast clips about other events were captured because the
 * place name alone was enough, and Instagram was searched for an account named after the county.
 * Every rule below is on only for "entity"; each case also proves the older subject types pick what they picked before.
 * Clip rows follow the 2026-12-17 run log (titles as logged, upload times as the search page shows them).
 */
import { describe, expect, it, vi } from 'vitest';
import { buildFanoutPrompt, buildIssueQueryPlan } from '../crawler/issueHarness/queryFanout';
import { pickSceneVideos } from '../crawler/issueHarness/sources/youtubeScenePick';
import { sceneSourcePlan } from '../crawler/issueHarness/sources/youtubeScenePlan';
import { createYoutubeSceneSource, type SceneSourceDeps } from '../crawler/issueHarness/sources/youtubeSceneSource';
import type { YoutubeSearchVideo } from '../crawler/issueHarness/sources/youtubeSceneSearch';
import type { IssueQueryPlan } from '../crawler/issueHarness/types';
import { instagramPersonNames } from '../social/instagram/instagramPick';

const clip = (videoId: string, channelName: string, publishedText: string | undefined, title: string): YoutubeSearchVideo =>
  ({ videoId, title, channelName, verified: false, durationSec: 120, ...(publishedText ? { publishedText } : {}), viewText: '조회수 1,204회' });

it('does not spend a capture on another cohort of the same programme', () => {
  const current = clip('solo0000035', 'SBS Plus 스플스', '2일 전', '35기 영수의 선택');
  const old = clip('solo0000010', 'SBS Plus 스플스', '3년 전', '10기 영수 정숙 첫인상 선택');
  const vague = clip('solo0000000', 'SBS Plus 스플스', '2일 전', '영수 정숙 첫인상 선택');
  const options = { subject: '영수', query: '영수 나는솔로 35기 정숙 첫인상 선택', limit: 3 };
  expect(pickSceneVideos([old, vague, current], options)).toEqual([current, vague]);
});

const OLD_SUBSIDY = clip('muan0000001', '목포MBC뉴스', '4년 전', '무안군 재난지원금 보름만에 지급율 92%[목포MBC 뉴스데스크]');
const AIRPORT = clip('muan0000002', '광주MBC뉴스', '3주 전', '[현장영상] 광주 군공항 이전, 무안군과 합의점 찾나');
const THIS_SUBSIDY = clip('muan0000003', '목포MBC뉴스', '2주 전', '무안군 민생지원금 1인당 10만 원 지급[목포MBC 뉴스투데이]');
const NO_DATE = clip('muan0000004', 'KBS NEWS 전남광주', undefined, '무안군 민생지원금 신청 첫날 표정');
const CLIPS = [OLD_SUBSIDY, AIRPORT, THIS_SUBSIDY, NO_DATE];
const QUERY = { subject: '무안군', query: '무안군 민생지원금 지급', limit: 9 };
const ids = (videos: readonly YoutubeSearchVideo[]): string[] => videos.map((video) => video.videoId);

describe('pickSceneVideos for a subject that is not a person', () => {
  it('needs a query word in the title and refuses a clip known to be old', () => {
    const picked = ids(pickSceneVideos(CLIPS, { ...QUERY, entitySubject: true }));
    // The 4-year-old subsidy clip shares "지급" but is old; the airport clip is recent but shares no query word.
    expect(picked).toEqual(['muan0000003', 'muan0000004']);
  });
  it('lets a clip through when its upload time cannot be read', () => {
    expect(ids(pickSceneVideos([NO_DATE], { ...QUERY, entitySubject: true }))).toEqual(['muan0000004']);
  });
  it('does not count the subject\'s own words as a query word', () => {
    const council = clip('muan0000005', '목포MBC뉴스', '1주 전', '무안군의회, 논란 끝에 감사 결정');
    expect(pickSceneVideos([council], { subject: '무안군', query: '무안군 지방의회 본회의 예산안 의결', limit: 9, entitySubject: true })).toEqual([]);
    const policy = clip('acct0000001', 'KBS News', '1주 전', '청년 도약 계좌, 달라지는 점은');
    expect(pickSceneVideos([policy], { subject: '청년 도약 계좌', query: '청년 도약 계좌 중도해지', limit: 9, entitySubject: true })).toEqual([]);
  });
  it('keeps the same rule with topical clips allowed (the collector allows them for an entity)', () => {
    const picked = ids(pickSceneVideos(CLIPS, { ...QUERY, entitySubject: true, allowTopical: true, topicWords: ['연말', '10만'] }));
    expect(picked).toEqual(['muan0000003', 'muan0000004']);
  });
  it('picks exactly what it picked before when the subject is a person or the flag is off', () => {
    const before = ['muan0000003', 'muan0000001', 'muan0000004', 'muan0000002'];
    expect(ids(pickSceneVideos(CLIPS, QUERY))).toEqual(before);
    expect(ids(pickSceneVideos(CLIPS, { ...QUERY, entitySubject: false }))).toEqual(before);
    expect(ids(pickSceneVideos(CLIPS, { ...QUERY, entitySubject: undefined }))).toEqual(before);
    const person = [clip('gain0000001', 'JTBC Entertainment', '7년 전', '제아가 업어 키운 막내 가인 아는 형님 202회')];
    expect(ids(pickSceneVideos(person, { subject: '가인', query: '가인 캠핑', limit: 9 }))).toEqual(['gain0000001']);
    expect(ids(pickSceneVideos(person, { subject: '가인', query: '가인 캠핑', limit: 9, allowTopical: true }))).toEqual(['gain0000001']);
  });
});

describe('the plan carries the subject type to the scene source', () => {
  const plan = (subjectType?: IssueQueryPlan['subjectType']): IssueQueryPlan => ({
    mainSubject: '무안군', romanizedSubject: '', contextSummary: '', programName: '', aiGenerated: true,
    querySets: [{ heading: '지급 대상', koreanQuery: '무안군 민생지원금 지급', englishQuery: '', fandomQuery: '', eventQuery: '', broaderQuery: '무안군' }],
    ...(subjectType ? { subjectType } : {}),
  });

  it('marks an entity subject and nothing else', () => {
    expect(sceneSourcePlan(plan('entity'), []).entitySubject).toBe(true);
    for (const type of ['celebrity', 'public-figure', 'private', 'unknown', undefined] as const) {
      expect('entitySubject' in sceneSourcePlan(plan(type), []), String(type)).toBe(false);
    }
    // Topical clips stay allowed for an entity (only a private person turns them off).
    expect(sceneSourcePlan(plan('entity'), []).allowTopical).toBe(true);
  });
  it('gives the older subject types the very plan they got before', () => {
    expect(sceneSourcePlan(plan('celebrity'), [])).toEqual({
      mainSubject: '무안군', programName: '', allowTopical: true, topicWords: [],
      headings: [{ heading: '지급 대상', query: '무안군 민생지원금 지급', body: undefined }],
    });
  });

  const deps = (videos: YoutubeSearchVideo[]): { deps: Partial<SceneSourceDeps>; captured: string[] } => {
    const captured: string[] = [];
    return { captured, deps: {
      search: vi.fn(async () => videos),
      openBrowser: vi.fn(async () => ({
        async capture(videoId: string) { captured.push(videoId); return { status: 'ok' as const, buffer: Buffer.from(`${videoId}-${captured.length}`) }; },
        async close() { /* nothing to release */ },
      })) as never,
      measure: vi.fn(async (buffer: Buffer) => ({ width: 1112, height: 626, mean: 100, stdev: 50, dhash: 0xFFFFn << BigInt((buffer.length % 4) * 16) })),
      save: vi.fn(async (_buffer: Buffer, videoId: string, second: number) => `file:///C:/tmp/yt-${videoId}-${second}.jpg`),
      log: vi.fn(), now: () => 0,
    } };
  };

  it('the source captures only the on-topic recent clip for an entity', async () => {
    const f = deps([OLD_SUBSIDY, AIRPORT, THIS_SUBSIDY]);
    const source = createYoutubeSceneSource({ ...sceneSourcePlan(plan('entity'), []), deps: f.deps });
    await source.search('무안군 민생지원금 지급', 2, { heading: '지급 대상' });
    expect(f.captured).toEqual(['muan0000003', 'muan0000003']);
  });
  it('the source captures what it captured before for the older subject types', async () => {
    const f = deps([OLD_SUBSIDY, AIRPORT, THIS_SUBSIDY]);
    const source = createYoutubeSceneSource({ ...sceneSourcePlan(plan('unknown'), []), deps: f.deps });
    await source.search('무안군 민생지원금 지급', 2, { heading: '지급 대상' });
    expect(f.captured).toEqual(['muan0000003', 'muan0000001']);
  });
});

describe('Instagram is not searched for an entity', () => {
  it('returns no name for an entity, like a private person', () => {
    expect(instagramPersonNames('무안군', '무안군 민생지원금', 'entity')).toEqual([]);
    expect(instagramPersonNames('무안군', '무안군 민생지원금', 'private')).toEqual([]);
  });
  it('returns the same names as before for every other subject type', () => {
    for (const type of ['celebrity', 'public-figure', 'unknown', undefined]) {
      expect(instagramPersonNames('손흥민 · 이강인, 김민재', '', type), String(type)).toEqual(['손흥민', '이강인']);
      expect(instagramPersonNames('', '안세영 우승', type), String(type)).toEqual(['안세영 우승']);
    }
  });
});

describe('the plan call knows the entity subject type', () => {
  const headings = [{ title: '지급 대상', body: '무안군은 12월 3일 기준 주소를 둔 군민에게 10만 원을 지급한다.' }];
  const answer = (subjectType: unknown): string => JSON.stringify({
    mainSubject: '무안군', romanizedSubject: 'Muan', programName: '', contextSummary: '무안군이 민생지원금을 지급한다', subjectType,
    sets: [{ index: 1, koreanQuery: '무안군 민생지원금 지급', englishQuery: '', fandomQuery: '무안군 상품권', eventQuery: '', imageCount: 1 }],
  });
  const planFor = (subjectType: unknown) => buildIssueQueryPlan('무안군 민생지원금 10만 원', headings, async () => answer(subjectType));

  it('tells the model when to choose it', () => {
    const prompt = buildFanoutPrompt('무안군 민생지원금 10만 원', headings);
    expect(prompt).toContain('"entity"(지역 · 기관 · 기업 · 정책 · 제도');
    expect(prompt).toContain('"subjectType": "celebrity|public-figure|private|entity"');
  });
  it('accepts the value', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    expect((await planFor('entity')).subjectType).toBe('entity');
    expect((await planFor(' Entity ')).subjectType).toBe('entity');
  });
  it('still reads the older values and treats anything else as unknown', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    for (const type of ['celebrity', 'public-figure', 'private']) expect((await planFor(type)).subjectType).toBe(type);
    for (const type of ['region', '', undefined, 7]) expect((await planFor(type)).subjectType, String(type)).toBe('unknown');
  });
  it('builds the same queries for an entity as for an unknown subject (only the type differs)', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const [entity, unknown] = [await planFor('entity'), await planFor('unknown')];
    expect({ ...entity, subjectType: 'unknown' }).toEqual(unknown);
  });
});
