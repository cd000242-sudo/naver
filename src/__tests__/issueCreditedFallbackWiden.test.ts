/**
 * Credited fallback, stage 3 — "AI 자동 수집" (collectWithAutoWiden): the shared sink travels with every run, and only after
 * every repair round has ended a heading that is STILL empty receives its one credited photo (with a log line).
 * Network-free: the collector and the plan stage are fakes that write into the sink the way the funnel does.
 */
import { describe, expect, it, vi } from 'vitest';
import { collectWithAutoWiden, creditedFallbackLine, widenResultLine, type IssueWidenDeps } from '../main/services/issueCollectWiden';
import { COLLECT_PHOTOS_SCOPE } from '../main/services/collectPhotosEngine';
import { VisionEngineUnavailableError } from '../crawler/issueHarness/visionEngineError';
import type { CreditedFallbackSink, OverlayOnlyEntry } from '../crawler/issueHarness/creditedFallback';
import type { IssueHarnessResult, IssueQueryPlan } from '../crawler/issueHarness/types';

const result = (images: Record<string, string[]>): IssueHarnessResult => ({
  images,
  candidates: Object.fromEntries(Object.entries(images).map(([h, urls]) => [h, urls.map((url) => ({ url, sourceName: 'naver', query: 'q' }))])),
  stats: { totalCandidates: 10, afterFilter: 8, perSource: { naver: 2 }, aiPlanUsed: true, cleanTotal: 2 },
});
const heading = (title: string) => ({ title, body: `${title} 본문` });
const querySet = (title: string) => ({ heading: title, koreanQuery: title, englishQuery: '', fandomQuery: '', eventQuery: '', broaderQuery: '', recommendedImages: 1 });
const plan = (titles: string[]): IssueQueryPlan => ({ mainSubject: '김연아', romanizedSubject: '', contextSummary: '', programName: '', querySets: titles.map(querySet), aiGenerated: true });
const marked = (name: string, over: Partial<OverlayOnlyEntry> & { pageUrl?: string } = {}): OverlayOnlyEntry => {
  const { pageUrl, ...rest } = over;
  return { candidate: { url: `https://img.example/${name}.jpg`, pageUrl: pageUrl ?? `https://news.example/${name}`, sourceName: 'naver', query: 'q' }, relevanceScore: 80, qualityScore: 70, ...rest };
};
const put = (opts: Record<string, any>, title: string, ...entries: OverlayOnlyEntry[]) => {
  const sink = opts.creditedFallbackSink as CreditedFallbackSink;
  sink.set(title, [...(sink.get(title) ?? []), ...entries]);
};

describe('collectWithAutoWiden — credited fallback', () => {
  const payload = { title: '김연아 은퇴', headings: [heading('가'), heading('나'), heading('다')], mainKeyword: '김연아', paidVisionCheck: false };
  const visionRoute = { label: 'test', free: true, vendor: 'agent-claude' } as never;
  const first = (opts: Record<string, any>) => opts.scope === COLLECT_PHOTOS_SCOPE;

  function setup(collect: IssueWidenDeps['collect'], extra: Record<string, unknown> = {}) {
    const registry = { hashes: [] as bigint[] };
    const deps: IssueWidenDeps = { collect: vi.fn(collect), plan: vi.fn(async () => plan(['가', '나', '다'])), newRegistry: vi.fn(() => registry) };
    const progress: Array<{ percent: number; message: string }> = [];
    const options = { scope: COLLECT_PHOTOS_SCOPE, visionRoute, onProgress: (info: { percent: number; message: string }) => progress.push(info), ...extra };
    return { deps, options, progress, registry };
  }
  const calls = (deps: IssueWidenDeps) => (deps.collect as unknown as ReturnType<typeof vi.fn>).mock.calls as Array<[typeof payload, Record<string, any>]>;

  it('spends the next search on uncovered sections after credit and duplicate checks', async () => {
    const { deps, options } = setup(async (_p,opts) => {
      if (first(opts)) {
        put(opts,'가',marked('a',{evidenceLevel:'direct'}));
        put(opts,'나',marked('a',{evidenceLevel:'context'}));
        put(opts,'다',marked('d',{pageUrl:''}));
        return result({가:[],나:[],다:[]});
      }
      return result({나:['n'],다:['d']});
    }, { sceneResearch:vi.fn(async()=>[]) });
    const out=await collectWithAutoWiden(payload,options,deps);
    expect(calls(deps)[1][0].headings.map(h=>h.title)).toEqual(['나','다']);
    expect(out.images['가']).toHaveLength(1);
    expect(out.images['나']).toEqual(['n']);
  });

  it('hands the same sink to the first run and to every repair run (and keeps one the caller supplied)', async () => {
    const { deps, options } = setup(async (_p, opts) => (first(opts) ? result({ 가: ['a'], 나: [], 다: [] }) : result({ 나: [], 다: [] })));
    await collectWithAutoWiden(payload, options, deps);
    const sinks = calls(deps).map(([, opts]) => opts.creditedFallbackSink);
    expect(calls(deps).length).toBeGreaterThanOrEqual(2);
    expect(sinks[0]).toBeInstanceOf(Map);
    expect(new Set(sinks).size).toBe(1);

    const own: CreditedFallbackSink = new Map();
    const given = setup(async (_p, opts) => (first(opts) ? result({ 가: ['a'], 나: [], 다: [] }) : result({ 나: [], 다: [] })), { creditedFallbackSink: own });
    await collectWithAutoWiden(payload, given.options, given.deps);
    expect(new Set(calls(given.deps).map(([, opts]) => opts.creditedFallbackSink))).toEqual(new Set([own]));
  });

  it('fills a heading that is still empty after all repair rounds, with a source-able candidate and one log line', async () => {
    const { deps, options, progress } = setup(async (_p, opts) => {
      if (first(opts)) { put(opts, '나', marked('n1')); return result({ 가: ['a'], 나: [], 다: [] }); }
      put(opts, '다', marked('d1'));
      return result({ 나: [], 다: [] });
    });
    const out = await collectWithAutoWiden(payload, options, deps);
    expect(out.images).toEqual({ 가: ['a'], 나: ['https://img.example/n1.jpg'], 다: ['https://img.example/d1.jpg'] });
    expect(out.candidates['나']).toEqual([expect.objectContaining({ url: 'https://img.example/n1.jpg', pageUrl: 'https://news.example/n1', creditedFallback: true })]);
    expect(out.stats.creditedFallbacks).toBe(2);
    expect(out.widen).toMatchObject({ emptyCount: 2, filledCount: 0 });
    expect(out.widen?.lines.at(-1)).toBe('🏷️ 깨끗한 사진이 없는 2칸은 워터마크가 있는 사진을 출처와 함께 넣었습니다');
    expect(creditedFallbackLine(2)).toBe(out.widen?.lines.at(-1));
    expect(out.widen?.lines).toContain(widenResultLine(0, 2));
    expect(progress.some((p) => p.message === creditedFallbackLine(2))).toBe(true);
  });

  it('applies only at the end: the repair rounds still search the heading and are not cut short by a stored photo', async () => {
    const { deps, options } = setup(async (_p, opts) => { if (first(opts)) put(opts, '나', marked('n1')); return first(opts) ? result({ 가: ['a'], 나: [], 다: [] }) : result({ 나: [], 다: [] }); });
    await collectWithAutoWiden(payload, options, deps);
    expect(calls(deps)).toHaveLength(3); // same count as a run without any stored photo
    expect(calls(deps)[1][0].headings.map((h) => h.title)).toContain('나');
  });

  it('never replaces a heading a repair round filled with a clean photo', async () => {
    const { deps, options } = setup(async (_p, opts) => {
      if (first(opts)) { put(opts, '나', marked('n1')); return result({ 가: ['a'], 나: [], 다: [] }); }
      return result({ 나: ['clean-n'], 다: [] });
    });
    const out = await collectWithAutoWiden(payload, options, deps);
    expect(out.images['나']).toEqual(['clean-n']);
    expect(out.stats.creditedFallbacks).toBeUndefined();
    expect(out.widen?.lines.some((l) => l.includes('🏷️'))).toBe(false);
  });

  it('leaves a heading empty when every stored photo is from a risky publisher', async () => {
    const { deps, options } = setup(async (_p, opts) => {
      if (first(opts)) put(opts, '나', marked('c', { pageUrl: 'https://www.chosun.com/a' }), marked('m', { pageUrl: 'https://imnews.imbc.com/b' }), marked('j', { pageUrl: 'https://www.joongang.co.kr/c' }));
      return first(opts) ? result({ 가: ['a'], 나: [], 다: [] }) : result({ 나: [], 다: [] });
    });
    const out = await collectWithAutoWiden(payload, options, deps);
    expect(out.images['나']).toEqual([]);
    expect(out.stats.creditedFallbacks).toBeUndefined();
    expect(out.widen?.lines.some((l) => l.includes('🏷️'))).toBe(false);
  });

  it('skips a stored photo that repeats one already placed in the post (hash list shared with the run)', async () => {
    const { deps, options, registry } = setup(async (_p, opts) => {
      if (first(opts)) put(opts, '나', marked('copy', { dhash: 0b11n, relevanceScore: 99 }), marked('other', { dhash: 0xffffffffffff0000n, relevanceScore: 10 }));
      return first(opts) ? result({ 가: ['a'], 나: [], 다: [] }) : result({ 나: [], 다: [] });
    });
    registry.hashes.push(0n);
    const out = await collectWithAutoWiden(payload, options, deps);
    expect(out.images['나']).toEqual(['https://img.example/other.jpg']);
  });

  it('still places the credited photo when the repair stops early, and says why it stopped first', async () => {
    const stop = new VisionEngineUnavailableError('rate_limit', { vendor: 'agent-claude', label: 'Claude 구독' } as never, '한도 소진');
    const { deps, options } = setup(async (_p, opts) => {
      if (first(opts)) { put(opts, '나', marked('n1')); return result({ 가: ['a'], 나: [], 다: [] }); }
      throw stop;
    });
    const out = await collectWithAutoWiden(payload, options, deps);
    expect(out.images['나']).toEqual(['https://img.example/n1.jpg']);
    expect(out.widen?.lines.at(-1)).toBe(creditedFallbackLine(1));
  });

  it('does nothing when nothing was ever stored (free caption route, no vision route)', async () => {
    const { deps, options } = setup(async (_p, opts) => (first(opts) ? result({ 가: ['a'], 나: [], 다: [] }) : result({ 나: [], 다: [] })), { visionRoute: null });
    const out = await collectWithAutoWiden(payload, options, deps);
    expect(out.images).toEqual({ 가: ['a'], 나: [], 다: [] });
    expect(out.stats.creditedFallbacks).toBeUndefined();
    expect(out.widen?.lines.some((l) => l.includes('🏷️'))).toBe(false);
  });

  it('leaves a run with no empty heading untouched, even if a stored photo exists', async () => {
    const { deps, options } = setup(async (_p, opts) => { put(opts, '가', marked('g1')); return result({ 가: ['a'], 나: ['b'], 다: ['c'] }); });
    const out = await collectWithAutoWiden(payload, options, deps);
    expect(calls(deps)).toHaveLength(1);
    expect(out.widen).toBeUndefined();
    expect(out.images).toEqual({ 가: ['a'], 나: ['b'], 다: ['c'] });
    expect(out.stats.creditedFallbacks).toBeUndefined();
  });
});
