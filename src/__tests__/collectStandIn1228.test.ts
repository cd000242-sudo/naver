/**
 * [2026-12-28 owner] "It must understand what the post is about and collect for that."
 * Live run of the "딸 돌잔치" post: the news pass took 265 of 330 seconds, and a broadcast portrait it had placed on the
 * cover kept the real party photo out, because only EMPTY headings were searched again. Network-free.
 */
import { describe, expect, it, vi } from 'vitest';
import { collectWithAutoWiden } from '../main/services/issueCollectWiden';
import { createPhashRegistry } from '../crawler/issueHarness/funnel';
import type { IssueCandidateImage, IssueCollectPayload, IssueHarnessOptions, IssueHarnessResult, IssueQueryPlan } from '../crawler/issueHarness/types';

const COVER = '🖼️ 썸네일';
const payload = { title: '딸 돌잔치 나솔 9기 영숙', mainKeyword: '나솔 9기 영숙', headings: [{ title: COVER }, { title: '마이크', body: '돌잡이' }] };
const STAR = { ...payload, title: '백지영 딸 등교', mainKeyword: '백지영' };
const story = (extra: Partial<IssueQueryPlan> = {}): IssueQueryPlan => ({
  mainSubject: '영숙', romanizedSubject: '', contextSummary: '', programName: '나는 솔로', subjectType: 'private', storyQuery: '9기 영숙 돌잔치', aiGenerated: true,
  querySets: payload.headings.map(heading => ({ heading: heading.title, koreanQuery: '영숙 ' + heading.title, englishQuery: '', fandomQuery: '', eventQuery: '', broaderQuery: '', recommendedImages: 1, sceneNeed: '돌잔치 장면' })), ...extra,
});
const photo = (url: string, evidenceLevel: string, relevanceScore: number) => ({ url: `https://a/${url}.jpg`, sourceName: 'naver', query: 'q', evidenceLevel, relevanceScore }) as IssueCandidateImage;
const result = (placed: Record<string, IssueCandidateImage>): IssueHarnessResult => ({
  images: Object.fromEntries(payload.headings.map(heading => [heading.title, placed[heading.title] ? [placed[heading.title].url] : []])),
  candidates: Object.fromEntries(payload.headings.map(heading => [heading.title, placed[heading.title] ? [placed[heading.title]] : []])),
  stats: { totalCandidates: 0, afterFilter: 0, perSource: {}, aiPlanUsed: true, visionUsed: true, visionInspected: 0 } as never,
});

async function run(first: Record<string, IssueCandidateImage>, repair: Record<string, IssueCandidateImage>, plan = story(), extra: Partial<IssueHarnessOptions> = {}, article: IssueCollectPayload = payload) {
  const calls: Array<{ headings: string[]; options: IssueHarnessOptions }> = [];
  const collect = vi.fn(async (asked: IssueCollectPayload, options: IssueHarnessOptions) => {
    calls.push({ headings: asked.headings.map(heading => heading.title), options });
    return result(calls.length === 1 ? first : repair);
  });
  const collected = await collectWithAutoWiden(article, {
    visionRoute: { vendor: 'agent-claude', label: 'x', free: true } as never, pursueSectionPhotos: true,
    sceneResearch: vi.fn(async () => [photo('blog', 'direct', 0)]), ...extra,
  }, { collect, plan: async () => plan, newRegistry: createPhashRegistry });
  return { collected, calls };
}

describe('인물 사진으로 대신한 칸', () => {
  it('소식 글은 그 칸도 다시 찾아 실제 장면 사진으로 바꾼다', async () => {
    const { collected, calls } = await run({ [COVER]: photo('portrait', 'portrait', 48), 마이크: photo('mike', 'direct', 80) }, { [COVER]: photo('party', 'direct', 85) });
    expect(calls[1].headings).toEqual([COVER]);
    expect(calls[1].options.scenePhotos).toHaveLength(1);
    expect(collected.images[COVER]).toEqual(['https://a/party.jpg']);
    expect(collected.images['마이크']).toEqual(['https://a/mike.jpg']);
    expect(calls).toHaveLength(2);
    expect(collected.widen?.lines.join('\n')).toMatch(/인물 사진으로 대신한 칸/);
    expect(collected.widen?.lines.join('\n')).not.toMatch(/0개/);
  });

  it('더 나은 장면이 없으면 처음 사진을 그대로 둔다', async () => {
    for (const other of [undefined, photo('other', 'portrait', 90), photo('weak', 'context', 30)]) {
      const { collected } = await run({ [COVER]: photo('portrait', 'portrait', 48) }, other ? { [COVER]: other } : {});
      expect(collected.images[COVER]).toEqual(['https://a/portrait.jpg']);
    }
  });

  it('사진이 모자라면 대표 사진이 먼저 고르고, 같은 사진을 두 칸에 쓰지 않는다', async () => {
    const same = photo('party', 'direct', 85);
    const { collected, calls } = await run({ [COVER]: photo('portrait', 'portrait', 48) }, { [COVER]: same, 마이크: same });
    expect(calls[1].options.plan?.querySets.map(set => set.heading)).toEqual([COVER, '마이크']);
    expect(collected.images['마이크']).toEqual(['https://a/party.jpg']);
    expect(collected.images[COVER]).toEqual(['https://a/portrait.jpg']);
  });

  it('AI 가 출연자를 연예인으로 분류해도 똑같이 다시 찾는다', async () => {
    const { collected } = await run({ [COVER]: photo('portrait', 'portrait', 95), 마이크: photo('mike', 'direct', 95) }, { [COVER]: photo('party', 'direct', 96) }, story({ subjectType: 'celebrity' }));
    expect(collected.images[COVER]).toEqual(['https://a/party.jpg']);
  });

  it('이름난 사람의 글은 예전 그대로다 (인물 사진이 있으면 끝)', async () => {
    const { calls } = await run({ [COVER]: photo('portrait', 'portrait', 95), 마이크: photo('mike', 'portrait', 95) }, {}, story({ subjectType: 'celebrity', mainSubject: '백지영' }), {}, STAR);
    expect(calls).toHaveLength(1);
  });
});

describe('첫 단계의 길이', () => {
  it('소식 글은 뉴스 · 공식 자료를 짧게 보고 그 소식을 다룬 글로 넘어간다', async () => {
    const { calls } = await run({}, {});
    expect(calls[0].options).toMatchObject({ visionInspectionLimit: 24, quickSourcePass: true });
  });

  it('블로그 글을 찾을 수 없는 실행과 다른 주제는 예전 길이다', async () => {
    expect((await run({}, {}, story(), { sceneResearch: undefined })).calls[0].options.visionInspectionLimit).toBe(60);
    expect((await run({}, {}, story({ storyQuery: undefined }))).calls[0].options.visionInspectionLimit).toBe(60);
    expect((await run({}, {}, story({ subjectType: 'celebrity' }), {}, STAR)).calls[0].options.visionInspectionLimit).toBe(60);
  });
});
