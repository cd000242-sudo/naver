/**
 * [2026-12-28 owner] "It must understand what the post is about and collect for that."
 * The blog search was asked for the whole post title and found nothing; the words a person types find the very event.
 * Network-free: search and page reading are fakes.
 */
import { describe, expect, it, vi } from 'vitest';
const judge = vi.hoisted(() => vi.fn());
vi.mock('../crawler/issueHarness/visionJudges.js', () => ({ judgeImagesWithRoute: judge }));
vi.mock('../crawler/issueHarness/candidateFetcher.js', async importActual => ({ ...(await importActual<object>()), toVisionJpegBase64: async () => 'AA' }));

import { buildFanoutPrompt, buildIssueQueryPlan } from '../crawler/issueHarness/queryFanout';
import { createSceneResearch } from '../crawler/issueHarness/sceneResearch';
import { researchStory, sceneTopic, storyTopic, storyTopics } from '../crawler/issueHarness/storyQuery';
import { createVisionBudget, runVisionGate } from '../crawler/issueHarness/visionGate';
import type { IssueQueryPlan } from '../crawler/issueHarness/types';

const TITLE = '블랙 오프숄더 입고 딸 돌잔치에.. 시상식 같던 나솔 9기 영숙';
const plan = (extra: Partial<IssueQueryPlan> = {}): IssueQueryPlan => ({
  mainSubject: '영숙', romanizedSubject: '', contextSummary: '', programName: '나는 솔로', subjectType: 'private', aiGenerated: true, querySets: [], ...extra,
});
const route = { vendor: 'agent-claude', label: 'x', free: true } as never;
const post = (title: string) => ({ title, headings: [] });

describe('이 사건을 찾는 말', () => {
  it('글을 읽은 AI 가 사건을 찾는 짧은 말을 함께 낸다', async () => {
    expect(buildFanoutPrompt(TITLE, [{ title: '마이크' }])).toMatch(/- storyQuery:[\s\S]*"storyQuery": "\.\.\."/);
    const answer = (extra: object) => async () => JSON.stringify({ mainSubject: '영숙', subjectType: 'private', sets: [{ index: 1, koreanQuery: '영숙 마이크' }], ...extra });
    expect((await buildIssueQueryPlan(TITLE, [{ title: '마이크' }], answer({ storyQuery: ' "나는 솔로 9기 영숙  돌잔치" ' }))).storyQuery).toBe('나는 솔로 9기 영숙 돌잔치');
    expect(await buildIssueQueryPlan(TITLE, [{ title: '마이크' }], answer({}))).not.toHaveProperty('storyQuery');
  });

  it('기수가 있는 주제는 프로그램 · 기수 · 이름을 늘 붙이고, 다른 기수를 말하면 버린다', () => {
    for (const told of ['나는 솔로 9기 영숙 돌잔치', '9기 영숙 돌잔치', '나솔 9기 영숙 돌잔치', '영숙 돌잔치', '나는 SOLO 9기 영숙 돌잔치']) {
      expect(storyTopic(plan({ storyQuery: told }), post(TITLE)), told).toBe('나는 솔로 9기 영숙 돌잔치');
    }
    expect(storyTopic(plan({ storyQuery: '나는 솔로 25기 영숙 결혼' }), post(TITLE))).toBe('나는 솔로 9기 영숙');
  });

  it('다른 주제는 이름을 붙이고 여섯 낱말 안으로 줄인다', () => {
    const star = plan({ mainSubject: '백지영', programName: '', subjectType: 'celebrity' });
    expect(storyTopics({ ...star, storyQuery: '백지영 딸 등교' }, post('제목'))).toEqual(['백지영 딸 등교', '백지영 등교']);
    expect(storyTopics({ ...star, storyQuery: '딸 등교' }, post('제목'))).toEqual(['백지영 딸 등교', '백지영 등교']);
    expect(storyTopics({ ...star, storyQuery: '백지영 딸 하임 국제학교 첫 등교 아침 풍경 공개' }, post('제목'))[0].split(' ').length).toBeLessThanOrEqual(6);
  });

  // Live run 2026-12-28: "9기 영숙 딸 돌잔치" found no post of the event, "9기 영숙 돌잔치" found two. Every word must be in the post.
  it('사건을 한 낱말로 줄인 말도 함께 쓴다 (낱말 하나가 더 붙으면 딱 맞는 글이 빠진다)', () => {
    expect(storyTopics(plan({ storyQuery: '나는 솔로 9기 영숙 딸 돌잔치' }), post(TITLE))).toEqual(['나는 솔로 9기 영숙 딸 돌잔치', '나는 솔로 9기 영숙 돌잔치']);
    expect(storyTopic(plan({ storyQuery: '나는 솔로 9기 영숙 딸 돌잔치' }), post(TITLE))).toBe('나는 솔로 9기 영숙 돌잔치');
    // "발표 · 근황 · 공개" name no event by themselves.
    expect(storyTopic(plan({ storyQuery: '9기 영숙 임신 발표' }), post(TITLE))).toBe('나는 솔로 9기 영숙 임신');
    expect(storyTopic(plan({ storyQuery: '9기 영숙 근황' }), post(TITLE))).toBe('나는 솔로 9기 영숙 근황');
    expect(storyTopics(plan({ storyQuery: '9기 영숙 돌잔치' }), post(TITLE))).toEqual(['나는 솔로 9기 영숙 돌잔치']);
  });

  it('AI 가 말을 주지 않으면 넣은 키워드, 그것도 없으면 이름이다 (긴 제목은 쓰지 않는다)', () => {
    expect(storyTopic(plan(), { ...post(TITLE), mainKeyword: '나솔 9기 영숙' })).toBe('나솔 9기 영숙');
    expect(storyTopic(plan(), post(TITLE))).toBe('나는 솔로 9기 영숙');
    expect(storyTopic(plan({ mainSubject: '' }), post(TITLE))).toBe(TITLE);
  });
});

describe('장면 검색의 앞말', () => {
  it('일반인 소식은 사건으로, 이름난 사람은 넣은 키워드로 찾는다', () => {
    const told = { storyQuery: '나는 솔로 9기 영숙 돌잔치' };
    expect(sceneTopic(plan(told), { ...post(TITLE), mainKeyword: '나솔 9기 영숙' })).toBe('나는 솔로 9기 영숙 돌잔치');
    // The planner calls the same participant "private" in one run and "celebrity" in the next.
    expect(sceneTopic(plan({ ...told, subjectType: 'celebrity' }), { ...post(TITLE), mainKeyword: '나솔 9기 영숙' })).toBe('나는 솔로 9기 영숙 돌잔치');
    const star = plan({ mainSubject: '백지영', subjectType: 'celebrity', storyQuery: '백지영 딸 등교' });
    expect(sceneTopic(star, { ...post('제목'), mainKeyword: '백지영' })).toBe('백지영');
    // A keyword without the person's name finds everybody.
    expect(sceneTopic(star, { ...post('제목'), mainKeyword: '첫 등교' })).toBe('백지영 등교');
    // The image tab sends the title as the keyword: too long to search with.
    expect(sceneTopic(star, { ...post('제목'), mainKeyword: '백지영이 딸을 학교에 보내며 남긴 아침 인사 한마디' })).toBe('백지영 등교');
  });

  const set = { heading: '마이크', koreanQuery: '', englishQuery: '', fandomQuery: '', eventQuery: '', broaderQuery: '', recommendedImages: 1, sceneNeed: '아기가 마이크를 쥔 장면' };
  const input = { title: TITLE, headings: [{ title: '마이크', body: '돌잡이에서 마이크를 쥐었다' }] };

  it('사건 이름만으로 먼저 찾고, 소제목 본문을 함께 넘긴다', async () => {
    const sceneResearch = vi.fn(async () => [{ url: 'https://a/1.jpg', sourceName: 'naver', query: 'q' }]);
    const found = await researchStory({ sceneResearch, visionRoute: route }, plan({ storyQuery: '9기 영숙 돌잔치' }), input, [set], 1);
    expect(found).toHaveLength(1);
    expect(sceneResearch.mock.calls).toEqual([['나는 솔로 9기 영숙 돌잔치', [{ ...set, headingBody: '돌잡이에서 마이크를 쥐었다' }], 1, undefined, ['나는 솔로 9기 영숙 돌잔치']]]);
  });

  it('사건으로 한 장도 없으면 넣은 키워드로 한 번 더 찾는다', async () => {
    const sceneResearch = vi.fn(async (topic: string) => (topic === '나솔 9기 영숙' ? [{ url: 'https://a/1.jpg', sourceName: 'naver', query: 'q' }] : []));
    const found = await researchStory({ sceneResearch, visionRoute: route }, plan({ storyQuery: '9기 영숙 돌잔치' }), { ...input, mainKeyword: '나솔 9기 영숙' }, [set], 0);
    expect(found).toHaveLength(1);
    expect(sceneResearch).toHaveBeenCalledTimes(2);
  });

  it('사진 심사나 블로그 조사가 없으면 찾지 않는다', async () => {
    const sceneResearch = vi.fn(async () => []);
    expect(await researchStory({ sceneResearch }, plan(), input, [set], 0)).toEqual([]);
    expect(await researchStory({ visionRoute: route }, plan(), input, [set], 0)).toEqual([]);
    expect(sceneResearch).not.toHaveBeenCalled();
  });

  it('블로그 조사는 장면 낱말을 붙이기 전에 사건 이름만으로 한 번 찾는다', async () => {
    const asked: string[] = [];
    const url = 'https://blogfiles.pstatic.net/photo1.jpg';
    const run = createSceneResearch({
      search: async query => { asked.push(query); return query === '나는 솔로 9기 영숙 돌잔치' ? [{ link: 'https://blog.naver.com/abc/123456789', title: '나는솔로 9기 영숙 돌잔치' }] : []; },
      read: async () => ({ images: [url], imageContexts: { [url]: '돌잡이' } }),
    });
    const stories = ['나는 솔로 9기 영숙 딸 돌잔치', '나는 솔로 9기 영숙 돌잔치'];
    const photos = await run('나는 솔로 9기 영숙 돌잔치', [set], 0, undefined, stories);
    expect(asked.slice(0, 2)).toEqual(stories);
    expect(asked.length).toBeGreaterThan(2);
    expect(photos.map(photo => photo.url)).toEqual([url]);
    await run('나는 솔로 9기 영숙 돌잔치', [set], 1, undefined, stories);
    expect(asked.filter(query => query === '나는 솔로 9기 영숙 돌잔치')).toHaveLength(1);
  });

  it('첫 말로 글이 넉넉히 나오면 줄인 말로는 더 찾지 않는다', async () => {
    const asked: string[] = [];
    const run = createSceneResearch({
      search: async query => { asked.push(query); return [1, 2, 3].map(n => ({ link: `https://blog.naver.com/abc/12345678${n}`, title: '나는솔로 9기 영숙 돌잔치' })); },
      read: async () => ({ images: [], imageContexts: {} }),
    });
    await run('나는 솔로 9기 영숙 돌잔치', [], 0, undefined, ['나는 솔로 9기 영숙 딸 돌잔치', '나는 솔로 9기 영숙 돌잔치']);
    expect(asked).toEqual(['나는 솔로 9기 영숙 딸 돌잔치']);
  });

  it('몇 장을 어떤 말로 찾았는지 기록에 남긴다', async () => {
    const log = vi.fn();
    const sceneResearch = vi.fn(async () => [{ url: 'https://a/1.jpg', pageUrl: 'https://blog.naver.com/a/1', sourceName: 'naver', query: 'q' }]);
    await researchStory({ sceneResearch, visionRoute: route, log }, plan({ storyQuery: '9기 영숙 돌잔치' }), input, [set], 0);
    expect(log).toHaveBeenCalledWith(expect.stringMatching(/나는 솔로 9기 영숙 돌잔치.*글 1개.*사진 1장/));
  });
});

describe('사진 심사 규칙', () => {
  it('출연자가 직접 알린 소식을 다룬 글은 그 행사 사진을 쓰고, 어린이 얼굴은 뺀다', async () => {
    const item = { candidate: { url: 'https://a/1.jpg', sourceName: 'naver', query: 'q' }, buffer: Buffer.alloc(0), width: 800, height: 600, dhash: 0n };
    judge.mockResolvedValue('[]');
    await runVisionGate([item] as never, route, createVisionBudget(), { mainSubject: '영숙', subjectType: 'private', programName: '나는 솔로',
      originalTopic: '나솔 9기 영숙', heading: '마이크', headingBody: '돌잔치', contextSummary: '돌잔치' } as never);
    const prompt = String((judge.mock.calls[0] as unknown[])[1]);
    expect(prompt).toMatch(/출연자가 스스로 공개한/);
    expect(prompt).toMatch(/유출·도촬/);
    expect(prompt).toMatch(/어린이의 얼굴이 알아볼 수 있게 보이면 relevant=false/);
    expect(prompt).not.toMatch(/사적 사진/);
    expect(prompt).toMatch(/배우자나 가족이 함께 있어도[^\n]*portrait로 보지 않는다/);
  });
});
