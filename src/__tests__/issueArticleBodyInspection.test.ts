import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ fetch: vi.fn(), judge: vi.fn() }));
vi.mock('../crawler/issueHarness/candidateFetcher.js', async original => ({
  ...await original<typeof import('../crawler/issueHarness/candidateFetcher.js')>(),
  fetchAndValidateCandidate: mocks.fetch, toVisionJpegBase64: async (buffer: Buffer) => buffer.toString(),
}));
vi.mock('../crawler/issueHarness/visionJudges.js', () => ({ judgeImagesWithRoute: mocks.judge }));
vi.mock('../crawler/issueHarness/watermarkCheck.js', () => ({ detectWatermark: async () => ({ suspected: false }) }));
import { createPhashRegistry, refineHeadingCandidates } from '../crawler/issueHarness/funnel.js';
import type { IssueCandidateImage } from '../crawler/issueHarness/types.js';

const pool: IssueCandidateImage[] = Array.from({ length: 15 }, (_, index) => ({
  url: `https://photos.example/${index}.jpg`, sourceName: index < 12 ? 'naver' : 'news-og', query: '가인 편지',
  caption: '가인 자필편지 원문', width: index < 12 ? 1600 : undefined, height: index < 12 ? 1200 : undefined,
  ...(index >= 12 ? { articlePhotoKind: 'body' as const, photoCaption: '가인 자필편지 원문', pageUrl: `https://news.example/${index}` } : {}),
}));
const context = { mainSubject: '가인', heading: '편지', headingBody: '가인의 자필편지 원문을 살펴봅니다.' };
const route = { vendor: 'agent-claude', free: true, label: 'Claude' } as never;
beforeEach(() => {
  mocks.fetch.mockReset().mockImplementation(async (candidate: IssueCandidateImage) => ({ candidate,
    width: 900, height: 700, buffer: Buffer.from(candidate.url), dhash: 0xffffn << BigInt(pool.indexOf(candidate) * 16),
  }));
  mocks.judge.mockReset().mockImplementation(async (images: Array<{ base64: string }>) => JSON.stringify(images.map((image, index) => ({
    index: index + 1, clean: image.base64 === pool[0].url, relevant: image.base64 === pool[0].url,
    sectionRelevant: image.base64 === pool[0].url, isPhoto: true, relevanceScore: 90, qualityScore: 80,
  }))));
});
describe('actual article-body inspection opportunity without bypassing vision', () => {
  it('inspects six legacy photos and two article-body photos in the first eight, rejecting body metadata without a passing verdict', async () => {
    const budget = { maxImages: 120, inspected: 0 };
    const result = await refineHeadingCandidates(pool, { visionRoute: route, visionBudget: budget,
      cleanTarget: 1, phashRegistry: createPhashRegistry(), subjectContext: context });
    expect(mocks.judge).toHaveBeenCalledOnce();
    expect(mocks.judge.mock.calls[0][0].map((image: { base64: string }) => image.base64))
      .toEqual([...pool.slice(0, 6), pool[12], pool[13]].map(candidate => candidate.url));
    expect(result.clean.map(item => item.candidate.url)).toEqual([pool[0].url]);
    expect(budget).toEqual({ maxImages: 120, inspected: 8 });
  });
  it('keeps the free caption path in its original legacy order', async () => {
    await refineHeadingCandidates(pool, { visionRoute: null, visionBudget: { maxImages: 0, inspected: 0 },
      cleanTarget: 1, phashRegistry: createPhashRegistry(), subjectContext: context });
    expect(mocks.fetch.mock.calls.map(call => call[0].url)).toEqual(pool.slice(0, 12).map(candidate => candidate.url));
    expect(mocks.judge).not.toHaveBeenCalled();
  });
});
