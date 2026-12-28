/**
 * [2026-12-28 owner] "This has to work by itself": full auto asked an older, narrower collection for one slot at a time.
 * A whole-article request now runs the very job behind the "AI 자동 수집" button. Network-free.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ routes: vi.fn(), harness: vi.fn(), wide: vi.fn(), complete: vi.fn(), cover: vi.fn(), research: vi.fn() }));
vi.mock('../configManager.js', () => ({ loadConfig: async () => ({ savedNaverId: 'me' }), applyConfigToEnv: () => {} }));
vi.mock('../main/ipc/issueCollectHandlers.js', () => ({ resolveIssueCollectRoutes: mocks.routes }));
vi.mock('../crawler/issueHarness/harness.js', () => ({ collectIssueImages: mocks.harness }));
vi.mock('../main/services/issueCollectWiden.js', async importOriginal => ({ ...(await importOriginal<object>()), collectWithAutoWiden: mocks.wide }));
vi.mock('../main/services/issueCoverStage.js', () => ({ createCoverBriefPlan: mocks.cover }));
vi.mock('../crawler/issueHarness/sceneResearch.js', async importOriginal => ({ ...(await importOriginal<object>()), publicSceneResearch: mocks.research }));

import { seasonTopic } from '../crawler/issueHarness/storyQuery';
import { COLLECT_PHOTOS_SCOPE, generateCollectedPhotos, type CollectPhotosRuntime } from '../main/services/collectPhotosEngine';
import { collectDailyImages, createDailyCollectDeps, type DailyCollectDeps } from '../main/services/dailyImageCollect';
import { buildImageCollectConsent } from '../runtime/collectPhotosPolicy';
import type { GenerateImagesOptions } from '../image/types';

const TITLE = '블랙 오프숄더 입고 딸 돌잔치에.. 시상식 같던 나솔 9기 영숙';
const free = { vendor: 'agent-claude', label: 'x', free: true };
const plan = { mainSubject: '영숙', subjectType: 'private', aiGenerated: true, querySets: [{ heading: '마이크' }] };
const payload = { title: TITLE, headings: [{ title: '마이크', body: '돌잡이' }] };
const none = { images: {}, candidates: {}, stats: { totalCandidates: 0, afterFilter: 0, perSource: {} } };

beforeEach(() => {
  Object.values(mocks).forEach(mock => mock.mockReset());
  mocks.routes.mockReturnValue({ visionRoute: free });
  mocks.cover.mockReturnValue(async () => plan);
  mocks.wide.mockResolvedValue(none);
  mocks.harness.mockResolvedValue(none);
  mocks.research.mockReturnValue('blogs');
});

describe('글 전체를 맡기면 「AI 자동 수집」과 같은 일을 한다', () => {
  it('블로그 조사 · 표지 조사 · 빈 칸 다시 찾기가 모두 돈다', async () => {
    await createDailyCollectDeps({ title: TITLE, scope: COLLECT_PHOTOS_SCOPE, wholeArticle: true }).collect(payload);
    expect(mocks.harness).not.toHaveBeenCalled();
    expect(mocks.wide).toHaveBeenCalledTimes(1);
    expect(mocks.wide.mock.calls[0][1]).toMatchObject({ scope: COLLECT_PHOTOS_SCOPE, pursueSectionPhotos: true, sceneResearch: 'blogs', visionRoute: free });
    expect(mocks.research).toHaveBeenCalledWith('me');
    expect(mocks.cover.mock.calls[0][1]).toMatchObject({ ownBlogId: 'me' });
  });

  it('사진 심사가 없으면 블로그 조사 없이 넓혀 찾기만 한다', async () => {
    mocks.routes.mockReturnValue({ visionRoute: null });
    await createDailyCollectDeps({ title: TITLE, scope: COLLECT_PHOTOS_SCOPE, wholeArticle: true, photoCheckMode: 'caption' }).collect(payload);
    expect(mocks.wide.mock.calls[0][1]).toMatchObject({ pursueSectionPhotos: false, sceneResearch: undefined });
  });

  it('돈이 드는 다시 하기는 예전처럼 한 번만 찾는다', async () => {
    mocks.routes.mockReturnValue({ visionRoute: { vendor: 'claude', free: false } });
    await createDailyCollectDeps({ title: TITLE, scope: COLLECT_PHOTOS_SCOPE, wholeArticle: true, photoCheckMode: 'api-claude', paidClaudePhotoRetry: true }).collect(payload)
      .catch(() => undefined);
    expect(mocks.wide).not.toHaveBeenCalled();
  });
});

describe('엔진이 글을 넘기는 방법', () => {
  const items = [{ heading: TITLE, prompt: 'p', isThumbnail: true }, { heading: '마이크', prompt: 'p', sectionContent: '돌잡이에서 마이크를 쥐었다' }];
  const run = async (extra: object) => {
    const buildDeps = vi.fn((_context: object) => ({} as DailyCollectDeps));
    const collect = vi.fn(async (_input: object) => []);
    const runtime: CollectPhotosRuntime = { loadConsent: async () => buildImageCollectConsent(new Date('2026-12-01T00:00:00Z')), buildDeps, collect, readPreview: async () => '', log: () => {} };
    await generateCollectedPhotos({ provider: 'collect-photos', items, postTitle: TITLE, ...extra } as unknown as GenerateImagesOptions, undefined, runtime);
    return { context: buildDeps.mock.calls[0][0], input: collect.mock.calls[0][0] };
  };

  it('글 전체 요청이면 표지 칸을 표지로 부르고 첫 키워드를 함께 넘긴다', async () => {
    const { context, input } = await run({ collectWholeArticle: true, globalSubject: '나솔 9기 영숙, 돌잔치, 광수' });
    expect(context).toMatchObject({ wholeArticle: true });
    expect(input).toMatchObject({ title: TITLE, coverHeading: '🖼️ 썸네일', mainKeyword: '나솔 9기 영숙', headingBodies: { 마이크: '돌잡이에서 마이크를 쥐었다' } });
    // The renderer falls back to the title when there is no keyword: a title is not a keyword.
    expect((await run({ collectWholeArticle: true, globalSubject: TITLE })).input).not.toHaveProperty('mainKeyword');
  });

  it('한 칸만 다시 찾는 요청은 예전과 같다', async () => {
    const { context, input } = await run({ globalSubject: '나솔 9기 영숙' });
    expect(context).not.toHaveProperty('wholeArticle');
    expect(input).not.toHaveProperty('coverHeading');
    expect(input).not.toHaveProperty('mainKeyword');
  });

  it('표지 칸의 사진은 대표 이미지로 돌아온다', async () => {
    const collect = vi.fn(async (_payload: { headings: Array<{ title: string }> }) => ({ images: { '🖼️ 썸네일': ['https://a/1.jpg'] }, candidates: {} }));
    const slots = [{ heading: TITLE, prompt: 'p', englishPrompt: 'p', isThumbnail: true, imageRatio: '1:1' }];
    const photos = await collectDailyImages({ title: TITLE, headings: ['마이크'], slots, coverHeading: '🖼️ 썸네일' },
      { collect: collect as never, fetch: async () => ({ buffer: Buffer.from('x'), dhash: 1n }), save: async () => 'C:/a.jpg' });
    expect(collect.mock.calls[0][0].headings.map(heading => heading.title)).toEqual(['🖼️ 썸네일', '마이크']);
    expect(photos).toMatchObject([{ heading: TITLE, isThumbnail: true, filePath: 'C:/a.jpg' }]);
  });
});

describe('기수는 제목에서라도 찾는다', () => {
  it('키워드에 기수가 없고 제목에만 있으면 제목을 주제로 삼는다', () => {
    expect(seasonTopic({ ...payload, mainKeyword: '영숙' })).not.toHaveProperty('mainKeyword');
    expect(seasonTopic({ ...payload, mainKeyword: '나솔 9기 영숙' })).toMatchObject({ mainKeyword: '나솔 9기 영숙' });
    const star = { title: '백지영 딸 등교', mainKeyword: '백지영', headings: [] };
    expect(seasonTopic(star)).toBe(star);
  });
});
