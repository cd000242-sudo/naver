import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ fetch: vi.fn(), judge: vi.fn() }));
vi.mock('../crawler/issueHarness/candidateFetcher.js', async original => ({
  ...await original<typeof import('../crawler/issueHarness/candidateFetcher.js')>(),
  fetchAndValidateCandidate: mocks.fetch, toVisionJpegBase64: async () => 'photo',
}));
vi.mock('../crawler/issueHarness/visionJudges.js', () => ({ judgeImagesWithRoute: mocks.judge }));
vi.mock('../crawler/issueHarness/watermarkCheck.js', () => ({ detectWatermark: async () => ({ suspected: false }) }));
import { createPhashRegistry, refineHeadingCandidates } from '../crawler/issueHarness/funnel.js';
import type { IssueCandidateImage } from '../crawler/issueHarness/types.js';

const pool: IssueCandidateImage[] = Array.from({ length: 6 }, (_, index) => ({
  url: `https://photos.example/${index}.jpg`, sourceName: 'naver', query: '가인 편지', caption: '가인 편지 원문',
}));
const hashes = [0n, 0xffffn, 0xffff0000n, 0xffff00000000n, 0xffff000000000000n, 0xffffffffn];
const route = { vendor: 'agent-claude', free: true, label: 'Claude' } as never;
const context = { mainSubject: '가인', heading: '편지', headingBody: '가인의 자필편지 원문을 살펴봅니다.' };
beforeEach(() => {
  mocks.fetch.mockReset().mockImplementation(async (candidate: IssueCandidateImage) => ({
    candidate, width: 900, height: 700, buffer: Buffer.alloc(0), dhash: hashes[pool.indexOf(candidate)],
  }));
  mocks.judge.mockReset().mockImplementation(async (images: unknown[]) => JSON.stringify(images.map((_, index) => ({
    index: index + 1, clean: false, relevant: false, sectionRelevant: false, isPhoto: true,
    relevanceScore: 10, qualityScore: 80,
  }))));
});

describe('download attempts respect the remaining inspection phase', () => {
  it('keeps uninspected URLs available for the next repair phase', async () => {
    const visionBudget = { maxImages: 120, inspected: 57 };
    const attemptedUrls = new Set<string>();
    const options = { visionRoute: route, visionBudget, attemptedUrls, phashRegistry: createPhashRegistry(), subjectContext: context };
    await refineHeadingCandidates(pool, { ...options, visionInspectionCeiling: 60 });
    expect(mocks.fetch).toHaveBeenCalledTimes(3);
    expect([...attemptedUrls]).toEqual(pool.slice(0, 3).map(candidate => candidate.url));
    expect(visionBudget.inspected).toBe(60);

    mocks.judge.mockImplementation(async (images: unknown[]) => JSON.stringify(images.map((_, index) => ({
      index: index + 1, clean: true, relevant: true, sectionRelevant: true, isPhoto: true,
      relevanceScore: 90, qualityScore: 80, verifiedRoles: ['primary-material'], evidenceLevel: 'direct',
    }))));
    const repaired = await refineHeadingCandidates(pool, { ...options, visionInspectionCeiling: 85 });
    expect(mocks.fetch).toHaveBeenCalledTimes(6);
    expect(repaired.clean.map(item => item.candidate.url)).toContain(pool[3].url);
    expect(visionBudget.inspected).toBe(63);
    expect(visionBudget.maxImages).toBe(120);
  });

  it('does not consume downloads or attempts when the phase is already exhausted', async () => {
    const attemptedUrls = new Set<string>();
    const result = await refineHeadingCandidates(pool, {
      visionRoute: route, visionBudget: { maxImages: 120, inspected: 60 }, visionInspectionCeiling: 60,
      attemptedUrls, phashRegistry: createPhashRegistry(), subjectContext: context,
    });
    expect(mocks.fetch).not.toHaveBeenCalled(); expect(mocks.judge).not.toHaveBeenCalled();
    expect(attemptedUrls.size).toBe(0); expect(result.clean).toEqual([]);
  });

  it('respects the overall remaining budget without a separate phase ceiling', async () => {
    const visionBudget = { maxImages: 2, inspected: 1 };
    await refineHeadingCandidates(pool, {
      visionRoute: route, visionBudget, phashRegistry: createPhashRegistry(), subjectContext: context,
    });
    expect(mocks.fetch).toHaveBeenCalledTimes(1); expect(visionBudget.inspected).toBe(2);
  });

  it('keeps the free caption route independent from the vision budget', async () => {
    const result = await refineHeadingCandidates(pool, {
      visionRoute: null, visionBudget: { maxImages: 0, inspected: 0 }, visionInspectionCeiling: 0,
      phashRegistry: createPhashRegistry(), subjectContext: context,
    });
    expect(mocks.fetch).toHaveBeenCalledTimes(6); expect(result.clean).toHaveLength(6);
    expect(mocks.judge).not.toHaveBeenCalled();
  });
});
