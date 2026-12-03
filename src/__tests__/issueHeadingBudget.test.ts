import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({
  calls: [] as Array<{ heading: string; allowance: number; inspected: number }>,
  costs: {} as Record<string, number>,
}));
vi.mock('../crawler/issueHarness/funnel.js', async original => ({
  ...await original<typeof import('../crawler/issueHarness/funnel.js')>(),
  refineHeadingCandidates: async (pool: Array<{ url: string }>, options: { visionBudget: { maxImages: number; inspected: number }; visionInspectionCeiling?: number; subjectContext: { heading: string } }) => {
    const allowance = Math.max(0, Math.min(options.visionBudget.maxImages, options.visionInspectionCeiling ?? Infinity) - options.visionBudget.inspected);
    const heading = options.subjectContext.heading;
    const inspected = Math.min(allowance, state.costs[heading] ?? Infinity);
    options.visionBudget.inspected += inspected;
    state.calls.push({ heading, allowance, inspected });
    return { clean: state.costs[heading] !== undefined ? [{ candidate: pool[0], dhash: 0n, width: 800, height: 600, buffer: Buffer.alloc(0) }] : [],
      fetched: pool.length, duplicates: 0, visionUsed: true, watermarkRejected: 0, attemptedUrls: pool.map(item => item.url) };
  },
}));
vi.mock('../crawler/issueHarness/sources/naverApiSource.js', () => ({
  naverApiSource: { name: 'naver', search: async (query: string) => [{ url: `https://photos.example/${query}.jpg`, query, sourceName: 'naver' }] },
  naverApiDateSource: { name: 'naver-date', search: async () => [] },
}));
import { collectIssueImages } from '../crawler/issueHarness/harness.js';

const headings = ['first', 'second', 'third'];
const payload = { title: '가인', headings: headings.map(title => ({ title })) };
const plan = { mainSubject: '가인', romanizedSubject: '', programName: '', contextSummary: '', aiGenerated: true,
  querySets: headings.map(heading => ({ heading, koreanQuery: heading, englishQuery: '', fandomQuery: '', eventQuery: '', broaderQuery: '' })) };
const options = { plan, scope: { allowedSources: ['naver'] }, visionRoute: { vendor: 'agent-codex', label: 'test', free: true } as never };
beforeEach(() => {
  state.calls.length = 0; state.costs = {};
  vi.spyOn(globalThis, 'setTimeout').mockImplementation(((callback: () => void) => { callback(); return 0; }) as never);
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('fair shared vision allowance per heading', () => {
  it.each([[0, 60], [60, 25], [85, 20], [105, 15]])('preserves later heading opportunities at inspected=%i, phase=%i', async (start, phase) => {
    const budget = { maxImages: 120, inspected: start };
    const result = await collectIssueImages(payload, { ...options, visionBudget: budget, visionInspectionLimit: phase });
    expect(state.calls.map(call => call.heading)).toEqual(headings);
    expect(state.calls[0].allowance).toBe(Math.ceil(phase / headings.length));
    expect(state.calls.every(call => call.inspected > 0)).toBe(true);
    expect(state.calls.reduce((sum, call) => sum + call.inspected, 0)).toBe(phase);
    expect(result.stats.visionInspected).toBe(phase);
    expect(budget).toEqual({ maxImages: 120, inspected: start + phase });
  });
  it('redistributes the unused allowance of an easy heading to the remaining headings', async () => {
    state.costs.first = 2;
    const budget = { maxImages: 120, inspected: 0 };
    await collectIssueImages(payload, { ...options, visionBudget: budget, visionInspectionLimit: 60 });
    expect(state.calls.map(call => call.allowance)).toEqual([20, 29, 29]);
    expect(state.calls.map(call => call.inspected)).toEqual([2, 29, 29]);
    expect(budget.inspected).toBe(60);
  });
  it('also divides the remaining global cap when no phase limit is supplied', async () => {
    const budget = { maxImages: 120, inspected: 90 };
    await collectIssueImages(payload, { ...options, visionBudget: budget });
    expect(state.calls.map(call => call.inspected)).toEqual([10, 10, 10]);
    expect(budget.inspected).toBe(120);
  });
});
