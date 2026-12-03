import { describe, expect, it, vi } from 'vitest';
import { collectWithAutoWiden, type IssueWidenDeps } from '../main/services/issueCollectWiden';
import type { IssueHarnessResult, IssueQueryPlan, IssueCandidateImage } from '../crawler/issueHarness/types';

const portrait = { url: 'https://img.example.com/portrait.jpg', sourceName: 'naver', query: '가인', verifiedRoles: ['portrait'], evidenceLevel: 'portrait' } as IssueCandidateImage;
const letter = { url: 'https://official.example.com/letter.jpg', sourceName: 'naver', query: '가인 편지', verifiedRoles: ['primary-material'], evidenceLevel: 'direct' } as IssueCandidateImage;
const result = (images: Record<string, string[]>, candidates: Record<string, IssueCandidateImage[]>, inspected = 0): IssueHarnessResult => ({
  images, candidates, stats: { totalCandidates: 2, afterFilter: 2, perSource: {}, aiPlanUsed: true, visionInspected: inspected },
});
const query = (heading: string) => ({ heading, koreanQuery: '가인 근황', englishQuery: '', fandomQuery: '가인 일상', eventQuery: '', broaderQuery: '가인', recommendedImages: 1 });
const plan: IssueQueryPlan = {
  mainSubject: '가인', romanizedSubject: 'Gain', contextSummary: '', programName: '', aiGenerated: true,
  querySets: [{ ...query('편지'), requiredRoles: ['primary-material'], focusedQuery: '자필편지 원문' }, query('근황')],
};
const payload = { title: '가인 근황', headings: [{ title: '편지', body: '가인이 쓴 편지' }, { title: '근황', body: '근황 소개' }] };
const first = () => result({ 편지: [portrait.url], 근황: ['other'] }, { 편지: [portrait], 근황: [{ ...portrait, url: 'other' }] });
function setup(second: IssueHarnessResult | Error, firstResult = first(), chosenPlan = plan) {
  const collect = vi.fn<IssueWidenDeps['collect']>().mockResolvedValueOnce(firstResult);
  if (second instanceof Error) collect.mockRejectedValue(second); else collect.mockResolvedValue(second);
  return { collect, plan: vi.fn(async () => chosenPlan), newRegistry: () => ({ hashes: [] }) } satisfies IssueWidenDeps;
}

describe('bounded repair of missing editorial material', () => {
  it('repairs only a filled section missing required direct material and preserves the other section', async () => {
    const deps = setup(result({ 편지: [letter.url] }, { 편지: [letter] }));
    const out = await collectWithAutoWiden(payload, { youtubeSceneCapture: true, instagramPhotoCapture: true }, deps);
    expect(deps.collect).toHaveBeenCalledTimes(2);
    const [repairPayload, repairOptions] = deps.collect.mock.calls[1];
    expect(repairPayload.headings.map(h => h.title)).toEqual(['편지']);
    expect(repairOptions.plan?.querySets[0].koreanQuery).toBe('가인 자필편지 원문');
    expect(repairOptions.youtubeSceneCapture).toBe(true);
    expect(repairOptions.youtubeSceneSession).toBe(deps.collect.mock.calls[0][1].youtubeSceneSession);
    expect(repairOptions.instagramPhotoCapture).toBe(true);
    expect(repairOptions.instagramSourceSession).toBe(deps.collect.mock.calls[0][1].instagramSourceSession);
    expect(repairOptions.scope?.candidateFilter?.(letter)).toBe(true);
    expect(out.images).toEqual({ 편지: [letter.url], 근황: ['other'] });
    expect(out.coverage).toEqual({ requiredCount: 1, satisfiedCount: 1, requirements: [{ heading: '편지', roles: ['primary-material'] }], missing: [] });
  });

  it('shares the original inspection ceiling and per-heading attempts between the two passes', async () => {
    const deps = setup(result({}, {}));
    deps.collect.mockReset().mockImplementationOnce(async (_payload, options) => {
      options.visionBudget!.inspected = 112;
      options.attemptedUrlsByHeading!.set('편지', new Set(['already-tried']));
      return { ...first(), stats: { ...first().stats, visionInspected: 112 } };
    }).mockImplementationOnce(async (_payload, options) => {
      expect(options.visionBudget).toEqual({ maxImages: 120, inspected: 112 });
      expect(options.attemptedUrlsByHeading!.get('편지')?.has('already-tried')).toBe(true);
      options.visionBudget!.inspected += 8;
      return result({ 편지: [letter.url] }, { 편지: [letter] }, 8);
    });
    const out = await collectWithAutoWiden(payload, {}, deps);
    const [firstOptions, secondOptions] = deps.collect.mock.calls.map(([, options]) => options);
    expect(firstOptions.visionBudget).toEqual({ maxImages: 120, inspected: 120 });
    expect(secondOptions.visionBudget).toBe(firstOptions.visionBudget);
    expect(secondOptions.attemptedUrlsByHeading).toBe(firstOptions.attemptedUrlsByHeading);
    expect(out.stats.visionInspected).toBe(120);
  });

  it('does not start repair after cancellation or exhaustion of the shared budget', async () => {
    for (const cancelled of [false, true]) {
      const deps = setup(result({}, {}));
      const abort = new AbortController();
      if (cancelled) abort.abort();
      const out = await collectWithAutoWiden(payload, { signal: abort.signal, visionRoute: { free: true } as never,
        visionBudget: { maxImages: 120, inspected: 120 } }, deps);
      expect(deps.collect).toHaveBeenCalledTimes(1);
      expect(out.images['편지']).toEqual([portrait.url]);
      expect(out.coverage?.missing).toEqual([{ heading: '편지', roles: ['primary-material'] }]);
    }
  });

  it('keeps already verified required material when repair supplies multiple copies of another role', async () => {
    const group = { ...letter, url: 'group', verifiedRoles: ['group'] } as IssueCandidateImage;
    const group2 = { ...group, url: 'group2' };
    const combinedPlan: IssueQueryPlan = { ...plan, querySets: [{ ...plan.querySets[0], requiredRoles: ['primary-material', 'group'], recommendedImages: 2 }, plan.querySets[1]] };
    const deps = setup(result({ 편지: [group.url, group2.url] }, { 편지: [group, group2] }), result({ 편지: [letter.url], 근황: ['other'] }, { 편지: [letter], 근황: [] }), combinedPlan);
    const out = await collectWithAutoWiden(payload, {}, deps);
    expect(out.images['편지']).toEqual([group.url, letter.url]);
    expect(out.coverage?.missing).toEqual([]);
  });

  it('counts inspections spent by a failed repair without discarding the first photos', async () => {
    const deps = setup(result({}, {}));
    deps.collect.mockReset().mockResolvedValueOnce(first()).mockImplementationOnce(async (_payload, options) => {
      options.visionBudget!.inspected += 8;
      throw new Error('network unavailable');
    });
    const out = await collectWithAutoWiden(payload, {}, deps);
    expect(out.stats.visionInspected).toBe(8);
    expect(out.images['편지']).toEqual([portrait.url]);
  });

  it('does not repair already verified direct material or legacy portrait-only plans', async () => {
    const direct = result({ 편지: [letter.url], 근황: ['other'] }, { 편지: [letter], 근황: [] });
    const deps = setup(result({}, {}), direct);
    await collectWithAutoWiden(payload, {}, deps);
    expect(deps.collect).toHaveBeenCalledTimes(1);
    const legacy = setup(result({}, {}), first(), { ...plan, querySets: plan.querySets.map(({ requiredRoles, ...set }) => set) });
    await collectWithAutoWiden(payload, {}, legacy);
    expect(legacy.collect).toHaveBeenCalledTimes(1);
  });

  it('does not mistake missing role metadata or an unplaced direct candidate for coverage', async () => {
    const initial = result({ 편지: [portrait.url], 근황: ['other'] }, { 편지: [{ url: portrait.url, sourceName: 'naver', query: 'q' }, letter], 근황: [] });
    const deps = setup(result({}, {}), initial);
    const out = await collectWithAutoWiden(payload, {}, deps);
    expect(deps.collect).toHaveBeenCalledTimes(3);
    expect(out.images['편지']).toEqual([portrait.url]);
    expect(out.coverage?.missing[0]?.roles).toEqual(['primary-material']);
    expect(out.widen?.lines.join(' ')).toContain('필수 자료 미확보');
  });

  it('keeps the existing photo if the repair finds only another portrait or stops', async () => {
    for (const second of [result({ 편지: ['new'] }, { 편지: [{ ...portrait, url: 'new' }] }), new Error('검사 한도')]) {
      const deps = setup(second);
      const out = await collectWithAutoWiden(payload, {}, deps);
      expect(out.images['편지']).toEqual([portrait.url]);
      expect(out.coverage?.missing[0]?.roles).toEqual(['primary-material']);
      expect(out.widen?.lines.join(' ')).toContain('필수 자료 미확보');
    }
  });
});
