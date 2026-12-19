/**
 * Credited fallback, stage 1 — what the vision gate and the funnel hand over: a photo rejected ONLY for a watermark /
 * text overlay is flagged `overlayOnly` and reaches the shared sink, while the clean-photo result stays untouched.
 * Network-free: the judge, the fetcher and the pixel check are mocked.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ judge: vi.fn(), fetch: vi.fn(), watermark: vi.fn() }));
vi.mock('../crawler/issueHarness/visionJudges.js', () => ({ judgeImagesWithRoute: mocks.judge }));
vi.mock('../crawler/issueHarness/candidateFetcher.js', async (original) => ({
  ...await original<typeof import('../crawler/issueHarness/candidateFetcher.js')>(),
  toVisionJpegBase64: async () => 'encoded-photo', fetchAndValidateCandidate: mocks.fetch,
}));
vi.mock('../crawler/issueHarness/watermarkCheck.js', () => ({ detectWatermark: mocks.watermark }));
import { createVisionBudget, parseVerdicts, runVisionGate } from '../crawler/issueHarness/visionGate.js';
import { createPhashRegistry, refineHeadingCandidates } from '../crawler/issueHarness/funnel.js';
import { createCreditedFallbackSink } from '../crawler/issueHarness/creditedFallback.js';
import type { FetchedCandidate } from '../crawler/issueHarness/candidateFetcher.js';

const strict = { requireSectionMatch: true, requireScores: true, allowPrimaryMaterial: true };
const verdict = (extra: Record<string, unknown> = {}) => ({ index: 1, relevant: true, sectionRelevant: true, isPhoto: true, relevanceScore: 90, qualityScore: 85, clean: false, ...extra });
const parse = (value: Record<string, unknown>, options: Parameters<typeof parseVerdicts>[2] = strict) => parseVerdicts(JSON.stringify([value]), 1, options)[0];
const ctx = { mainSubject: '김연아', heading: '은퇴 기자회견', headingBody: '김연아가 은퇴 기자회견에서 소감을 밝혔습니다.' };
const route = { vendor: 'agent-claude', free: true, label: 'Claude' } as never;
function photo(name: string, dhash = 0n): FetchedCandidate {
  return { candidate: { url: `https://photos.example/${name}.jpg`, pageUrl: `https://news.example/${name}`, sourceName: 'naver', query: 'q', caption: '김연아 기자회견' }, width: 900, height: 700, buffer: Buffer.alloc(0), dhash };
}

beforeEach(() => {
  mocks.judge.mockReset(); mocks.fetch.mockReset(); mocks.watermark.mockReset().mockResolvedValue({ suspected: false });
  vi.spyOn(console, 'log').mockImplementation(() => {}); vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('parseVerdicts — overlayOnly', () => {
  it('does not count a downloaded but unseen batch as already inspected', async () => {
    mocks.judge.mockResolvedValue(JSON.stringify([verdict({clean:true})]));
    const seen = new Set<string>();
    await runVisionGate([photo('first'),photo('other')],route,createVisionBudget(1),ctx,1,undefined,undefined,seen);
    expect([...seen]).toEqual([photo('first').candidate.url]);
  });
  it('keeps a verified scene but drops portrait collages and unrelated subtitles on episode sections', async () => {
    mocks.judge.mockResolvedValue(JSON.stringify([
      verdict({ index: 1, watermark: true, soloSubject: false, evidenceLevel: 'portrait' }),
      verdict({ index: 2, watermark: true, soloSubject: true, evidenceLevel: 'portrait', captionConflict: true }),
      verdict({ index: 3, textOverlay: true, soloSubject: false, evidenceLevel: 'context' }),
    ]));
    const saved: FetchedCandidate[] = [];
    await runVisionGate([photo('grid'), photo('subtitle'), photo('talk')], route, createVisionBudget(3), {
      originalTopic: '나솔 35기 영수', mainSubject: '영수', heading: '선택', headingBody: '영수에게 손도장을 남겼어요.',
    }, undefined, undefined, item => saved.push(item));
    expect(saved.map(item => item.candidate.url)).toEqual([photo('talk').candidate.url]);
  });
  it('retains the scene grade and lead visibility on a credited photo', async () => {
    mocks.judge.mockResolvedValue(JSON.stringify([verdict({ watermark: true, soloSubject: true, evidenceLevel: 'direct' })]));
    const saved: FetchedCandidate[] = [];
    await runVisionGate([photo('interview')], route, createVisionBudget(1), ctx, undefined, undefined, item => saved.push(item));
    expect(saved[0]).toMatchObject({ soloSubject: true, evidenceLevel: 'direct' });
  });
  it.each(['watermark', 'textOverlay'])('marks a relevant, real, sharp photo rejected only for %s', (flag) => {
    expect(parse(verdict({ [flag]: true }))).toMatchObject({ clean: false, overlayOnly: true, reason: 'watermark-or-overlay', relevanceScore: 90, qualityScore: 85 });
  });

  it('does not read the model\'s own clean value: overlayOnly is the same for clean=true and clean=false', () => {
    expect(parse(verdict({ watermark: true, clean: true }))).toMatchObject({ clean: false, overlayOnly: true });
    expect(parse(verdict({ watermark: true, clean: false }))).toMatchObject({ clean: false, overlayOnly: true });
  });

  it('accepts primary material (a letter without a face) only where the gate allows it', () => {
    const letter = verdict({ watermark: true, isPhoto: false, isPrimaryMaterial: true });
    expect(parse(letter).overlayOnly).toBe(true);
    expect(parse(letter, { requireSectionMatch: true, requireScores: true }).overlayOnly).toBeUndefined();
  });

  it.each([
    ['irrelevant subject', { relevant: false }],
    ['relevance missing', { relevant: undefined }],
    ['wrong section', { sectionRelevant: false }],
    ['not a photo', { isPhoto: false }],
    ['low quality', { lowQuality: true }],
    ['malformed relevance score', { relevanceScore: '90' }],
    ['out-of-range quality score', { qualityScore: 101 }],
    ['missing score under requireScores', { qualityScore: undefined }],
  ])('never marks a photo that also fails for another reason: %s', (_name, extra) => {
    const parsed = parse(verdict({ watermark: true, ...extra }));
    expect(parsed.clean).toBe(false);
    expect(parsed.overlayOnly).toBeUndefined();
  });

  it('leaves clean photos, broadcast scenes and unreadable answers unmarked, and keeps their clean value', () => {
    expect(parse(verdict({ clean: true }))).toMatchObject({ clean: true });
    expect(parse(verdict({ clean: true })).overlayOnly).toBeUndefined();
    const scene = parse(verdict({ clean: true, textOverlay: true }), { ...strict, allowBroadcastOverlay: true });
    expect(scene.clean).toBe(true);
    expect(scene.overlayOnly).toBeUndefined();
    expect(parseVerdicts('not json', 2).every((v) => v.overlayOnly === undefined && !v.clean)).toBe(true);
    expect(parseVerdicts('[]', 1)[0]).toEqual({ clean: false, reason: 'no-verdict' });
    expect(parseVerdicts(JSON.stringify([verdict({ watermark: true }), verdict({ watermark: true })]), 1, strict)[0].overlayOnly).toBeUndefined();
  });
});

describe('runVisionGate — onOverlayOnly callback', () => {
  const verdicts = [
    verdict({ index: 1, clean: true }),
    verdict({ index: 2, watermark: true, relevanceScore: 80, qualityScore: 60 }),
    verdict({ index: 3, watermark: true, relevant: false }),
    verdict({ index: 4, textOverlay: true, relevanceScore: 70, qualityScore: 90 }),
  ];
  const items = () => ['clean', 'marked', 'unrelated', 'captioned'].map((name, i) => photo(name, i === 0 ? 0n : BigInt(i) * 0xffffn));

  it('hands over only the overlay-only photos, with their scores; the return value is the clean list as before', async () => {
    mocks.judge.mockResolvedValue(JSON.stringify(verdicts));
    const seen: FetchedCandidate[] = [];
    const budget = createVisionBudget(4);
    const result = await runVisionGate(items(), route, budget, ctx, undefined, undefined, (item) => seen.push(item));
    expect(result.map((r) => r.candidate.url)).toEqual(['https://photos.example/clean.jpg']);
    expect(seen.map((s) => [s.candidate.url, s.relevanceScore, s.qualityScore])).toEqual([
      ['https://photos.example/marked.jpg', 80, 60],
      ['https://photos.example/captioned.jpg', 70, 90],
    ]);
    expect(budget.inspected).toBe(4);
  });

  it('behaves identically without a callback', async () => {
    mocks.judge.mockResolvedValue(JSON.stringify(verdicts));
    const result = await runVisionGate(items(), route, createVisionBudget(4), ctx);
    expect(result.map((r) => r.candidate.url)).toEqual(['https://photos.example/clean.jpg']);
  });
});

describe('refineHeadingCandidates — the sink is filled under the heading', () => {
  const base = (extra: Record<string, unknown> = {}) => ({ visionRoute: route, visionBudget: createVisionBudget(10), phashRegistry: createPhashRegistry(), subjectContext: ctx, ...extra });
  const serve = () => mocks.fetch.mockImplementation(async (candidate: { url: string }) => ({ ...photo('marked'), candidate }));

  it('stores a watermark-only photo (candidate, scores, hash) and still returns no clean photo', async () => {
    serve();
    mocks.judge.mockResolvedValue(JSON.stringify([verdict({ watermark: true, relevanceScore: 88, qualityScore: 71 })]));
    const sink = createCreditedFallbackSink();
    const result = await refineHeadingCandidates([photo('marked').candidate], base({ creditedFallbackSink: sink }) as never);
    expect(result.clean).toEqual([]);
    expect([...sink.keys()]).toEqual(['은퇴 기자회견']);
    expect(sink.get('은퇴 기자회견')).toEqual([expect.objectContaining({
      relevanceScore: 88, qualityScore: 71, dhash: 0n,
      candidate: expect.objectContaining({ url: 'https://photos.example/marked.jpg', pageUrl: 'https://news.example/marked', width: 900, height: 700 }),
    })]);
  });

  it('runs fine without a sink (every other caller of the funnel)', async () => {
    serve();
    mocks.judge.mockResolvedValue(JSON.stringify([verdict({ watermark: true })]));
    await expect(refineHeadingCandidates([photo('marked').candidate], base() as never)).resolves.toMatchObject({ clean: [] });
  });

  it('collects nothing on the free caption route (no relevance verdict exists there)', async () => {
    serve();
    const sink = createCreditedFallbackSink();
    const result = await refineHeadingCandidates([photo('marked').candidate], base({ visionRoute: null, creditedFallbackSink: sink }) as never);
    expect(mocks.judge).not.toHaveBeenCalled();
    expect(sink.size).toBe(0);
    expect(result.visionUsed).toBe(false);
  });
});
