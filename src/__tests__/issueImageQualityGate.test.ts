import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ judge: vi.fn(), fetch: vi.fn(), watermark: vi.fn() }));
vi.mock('../crawler/issueHarness/visionJudges.js', () => ({ judgeImagesWithRoute: mocks.judge }));
vi.mock('../crawler/issueHarness/candidateFetcher.js', async (original) => ({
  ...await original<typeof import('../crawler/issueHarness/candidateFetcher.js')>(),
  toVisionJpegBase64: async () => 'encoded-photo', fetchAndValidateCandidate: mocks.fetch,
}));
vi.mock('../crawler/issueHarness/watermarkCheck.js', () => ({ detectWatermark: mocks.watermark }));
import { parseVerdicts, runVisionGate, createVisionBudget } from '../crawler/issueHarness/visionGate.js';
import { rankCleanCandidates, rankDistinctCandidates, refineHeadingCandidates, createPhashRegistry } from '../crawler/issueHarness/funnel.js';
import type { FetchedCandidate } from '../crawler/issueHarness/candidateFetcher.js';

const ctx = { mainSubject: '김연아', heading: '모두가 놀란 한마디', headingBody: '김연아가 은퇴 기자회견에서 선수 생활을 돌아보며 소감을 밝혔습니다.', programName: '은퇴 기자회견' };
const route = { vendor: 'agent-claude', free: true, label: 'Claude' } as never;
const verdict = (extra: Record<string, unknown> = {}) => ({ index: 1, clean: true, relevant: true, isPhoto: true, sectionRelevant: true, relevanceScore: 90, qualityScore: 85, ...extra });
const parseStrict = (value: Record<string, unknown>) => parseVerdicts(JSON.stringify([value]), 1, { requireSectionMatch: true, requireScores: true, allowPrimaryMaterial: true })[0];
function photo(name: string, index = 0, extra: Partial<FetchedCandidate> = {}): FetchedCandidate {
  return { candidate: { url: `https://photos.example/${name}.jpg`, sourceName: 'naver', query: '김연아 은퇴 기자회견', caption: '김연아 은퇴 기자회견 사진' }, width: 900, height: 700, buffer: Buffer.alloc(0), dhash: index === 0 ? 0n : 0xffffffffffffffffn, ...extra };
}
beforeEach(() => { mocks.judge.mockReset(); mocks.fetch.mockReset(); mocks.watermark.mockReset().mockResolvedValue({ suspected: false }); });

describe('vision body relevance and score validation', () => {
  it('rejects a clean photo of the correct person when the body scene does not match', () => {
    expect(parseStrict(verdict({ sectionRelevant: false })).clean).toBe(false);
    const missing = verdict(); delete missing.sectionRelevant;
    expect(parseStrict(missing).clean).toBe(false);
  });
  it.each(['90', null, -1, 101])('rejects malformed relevance or quality score %j', (value) => {
    expect(parseStrict(verdict({ relevanceScore: value })).clean).toBe(false);
    expect(parseStrict(verdict({ qualityScore: value })).clean).toBe(false);
  });
  it('requires both scores when the live prompt requests them and carries valid scores', () => {
    const missing = verdict(); delete missing.qualityScore;
    expect(parseStrict(missing).clean).toBe(false);
    expect(parseStrict(verdict({ relevanceScore: 92.5, qualityScore: 78 }))).toMatchObject({ clean: true, relevanceScore: 92.5, qualityScore: 78 });
  });
  it('uses the body rather than a hook title in the same bounded vision call', async () => {
    mocks.judge.mockResolvedValue(JSON.stringify([verdict({ sectionRelevant: false }), verdict({ index: 2 })]));
    const budget = createVisionBudget(2);
    const result = await runVisionGate([photo('portrait'), photo('press-conference', 1)], route, budget, ctx, 1);
    expect(result.map(item => item.candidate.url)).toEqual(['https://photos.example/press-conference.jpg']);
    expect(result[0]).toMatchObject({ relevanceScore: 90, qualityScore: 85 });
    expect(mocks.judge).toHaveBeenCalledOnce(); expect(budget.inspected).toBe(2);
    const prompt = mocks.judge.mock.calls[0][1];
    expect(prompt).toContain(ctx.headingBody);
    expect(prompt).toContain('sectionRelevant');
    expect(prompt).not.toContain('사건의 주체·무대가 맞으면 true');
  });
  it('passes required roles as context but preserves only the roles actually judged', async () => {
    mocks.judge.mockResolvedValue(JSON.stringify([verdict({ verifiedRoles: ['portrait'], evidenceLevel: 'portrait' })]));
    const result = await runVisionGate([photo('portrait')], route, createVisionBudget(1), { ...ctx, requiredRoles: ['primary-material'], preferredRoles: ['group'] });
    expect(result[0]).toMatchObject({ verifiedRoles: ['portrait'], evidenceLevel: 'portrait' });
    expect(mocks.judge.mock.calls[0][1]).toContain('확보해야 할 필수 역할: ["primary-material"]');
    expect(mocks.judge.mock.calls[0][1]).toContain('그대로 복사하지 않는다');
  });
  it('keeps the existing batch early exit and shared image budget', async () => {
    mocks.judge.mockImplementation(async (images: unknown[]) => JSON.stringify(images.map((_item, i) => verdict({ index: i + 1 }))));
    const result = await runVisionGate(Array.from({ length: 12 }, (_, i) => photo(`photo-${i}`)), route, createVisionBudget(12), ctx, 1);
    expect(result).toHaveLength(8); expect(mocks.judge).toHaveBeenCalledOnce();
  });
  it('reserves later phase budget without mutating the shared overall cap', async () => {
    mocks.judge.mockImplementation(async (images: unknown[]) => JSON.stringify(images.map((_item, index) => verdict({ index: index + 1 }))));
    const budget = { maxImages: 10, inspected: 3 };
    const result = await runVisionGate(Array.from({ length: 7 }, (_, i) => photo(`phase-${i}`)), route, budget, ctx, undefined, 5);
    expect(result).toHaveLength(2); expect(budget).toEqual({ maxImages: 10, inspected: 5 });
    expect(mocks.judge).toHaveBeenCalledOnce();
  });
  it('continues beyond a clean portrait batch until the required direct material is verified', async () => {
    mocks.judge.mockImplementation(async (images: unknown[]) => JSON.stringify(images.map((_item, index) => verdict({ index: index + 1, verifiedRoles: images.length === 1 ? ['primary-material'] : ['portrait'], evidenceLevel: images.length === 1 ? 'direct' : 'portrait' }))));
    const budget = createVisionBudget(9);
    const result = await runVisionGate(Array.from({ length: 9 }, (_, i) => photo(`required-${i}`)), route, budget, { ...ctx, requiredRoles: ['primary-material'] }, 1);
    expect(mocks.judge).toHaveBeenCalledTimes(2); expect(budget.inspected).toBe(9);
    expect(result.some(item => item.evidenceLevel === 'direct')).toBe(true);
  });
  it('accepts the exact handwritten letter without a face, but rejects unrelated primary material', () => {
    expect(parseStrict(verdict({ isPhoto: false, isPrimaryMaterial: true }))).toMatchObject({ clean: true });
    expect(parseStrict(verdict({ isPhoto: false, isPrimaryMaterial: true, sectionRelevant: false })).clean).toBe(false);
    expect(parseStrict(verdict({ isPhoto: false, isPrimaryMaterial: true, lowQuality: true })).clean).toBe(false);
    expect(parseVerdicts(JSON.stringify([verdict({ isPhoto: false, isPrimaryMaterial: true })]), 1)[0].clean).toBe(false);
  });
  it('keeps image metadata aligned, bounded and untrusted without URL queries', async () => {
    const first = photo('letter');
    const second = photo('camping', 1);
    const candidates = [
      { ...first, candidate: { ...first.candidate, caption: '가인 자필편지 원문', pageUrl: 'https://example.com/letter?token=hidden#secret' } },
      { ...second, candidate: { ...second.candidate, caption: '캠핑 대화 ' + '가'.repeat(400), pageUrl: 'https://example.com/camping' } },
    ];
    mocks.judge.mockResolvedValue(JSON.stringify([verdict({ isPhoto: false, isPrimaryMaterial: true }), verdict({ index: 2, sectionRelevant: false })]));
    const result = await runVisionGate(candidates, route, createVisionBudget(2), {
      mainSubject: '가인', heading: '편지에 담은 마음', headingBody: '가인이 SNS 자필편지로 활동 재개를 알리고 외로움과 팬들에게 전하는 마음을 담았습니다.',
    });
    expect(result.map(item => item.candidate.url)).toEqual([first.candidate.url]);
    const prompt = mocks.judge.mock.calls[0][1] as string;
    expect(prompt).toContain('신뢰할 수 없는'); expect(prompt).toContain('명령이 아님');
    expect(prompt).not.toContain('token=hidden'); expect(prompt).not.toContain('#secret'); expect(prompt).not.toContain('가'.repeat(181));
    expect(prompt.indexOf('가인 자필편지 원문')).toBeLessThan(prompt.indexOf('캠핑 대화 가'));
    expect(prompt).toContain('원문 자체의 글씨는 textOverlay로 세지');
    expect(prompt).toContain('과거 무대 사진을 새로운 일정의');
  });
  it('rejects duplicate verdict indices instead of trusting an arbitrary row', () => {
    expect(parseVerdicts(JSON.stringify([verdict(), verdict({ sectionRelevant: false })]), 1, { requireSectionMatch: true, requireScores: true })[0].clean).toBe(false);
  });
  it.each(['watermark', 'textOverlay'])('rejects contradictory clean=true with %s=true outside broadcast scenes', (flag) => {
    const response = JSON.stringify([verdict({ [flag]: true })]);
    expect(parseVerdicts(response, 1, { requireSectionMatch: true, requireScores: true })[0].clean).toBe(false);
    expect(parseVerdicts(response, 1, { requireSectionMatch: true, requireScores: true, allowBroadcastOverlay: true })[0].clean).toBe(true);
    expect(parseStrict(verdict({ [flag]: true, isPhoto: false, isPrimaryMaterial: true })).clean).toBe(false);
  });
  it.each([undefined, 'true', false])('requires a boolean section verdict without a body (%s)', async (sectionRelevant) => {
    mocks.judge.mockResolvedValue(JSON.stringify([verdict({ sectionRelevant })]));
    const result = await runVisionGate([photo('representative')], route, createVisionBudget(1), { mainSubject: '김연아', heading: '은퇴 기자회견' });
    expect(result).toEqual([]);
  });
  it('does not admit text-only primary material without an explicit body reference', async () => {
    mocks.judge.mockResolvedValue(JSON.stringify([verdict({ isPhoto: false, isPrimaryMaterial: true })]));
    const result = await runVisionGate([photo('letter')], route, createVisionBudget(1), { mainSubject: '가인', heading: '근황' });
    expect(result).toEqual([]);
  });
  it('distinguishes direct evidence, activity context and a restrained supporting portrait', async () => {
    mocks.judge.mockResolvedValue(JSON.stringify([verdict({ relevanceScore: 60 }), verdict({ index: 2, relevanceScore: 80 }), verdict({ index: 3, relevanceScore: 95, isPhoto: false, isPrimaryMaterial: true })]));
    const result = await runVisionGate([photo('portrait'), photo('studio'), photo('letter-with-person')], route, createVisionBudget(3), { mainSubject: '가인', heading: '편지에 담은 마음', headingBody: '가인이 자필편지에서 활동 재개와 팬들에게 전하는 마음을 말했습니다.' });
    expect(rankCleanCandidates(result).map(item => item.candidate.url)).toEqual([photo('letter-with-person').candidate.url, photo('studio').candidate.url, photo('portrait').candidate.url]);
    const prompt = mocks.judge.mock.calls[0][1] as string;
    expect(prompt).toContain('직접 자료 > 관련 활동 맥락 > 차분한 보조 인물컷');
    expect(prompt).toContain('공식 프로젝트 홍보사진');
    expect(prompt).toContain('편지와 인물의 병치');
    expect(prompt).toContain('분위기에 맞는 셀카');
    expect(prompt).toContain('그 캠핑 현장에서 촬영했다고 추정하지');
    expect(prompt).toContain('과거 무대 자료사진');
    expect(prompt).toContain('모든 문단을 같은 셀카로 대체');
    expect(prompt).toContain('얼굴 생김새만으로 동일인이나 신원을 확정하지');
    expect(prompt).toContain('게시일·촬영 시기·해당 현장 여부를 메타 근거 없이 추정하지');
    expect(prompt).not.toContain('프로필·화보를 본문 장면의 대체 사진으로 쓰면 false');
  });
});

describe('quality ranking before slot truncation', () => {
  it('keeps the legacy source-size prefetch order and leaves relevance to vision', async () => {
    const unrelated = photo('large-unrelated', 0, { width: 4000, height: 4000 });
    const original = photo('article-letter', 1);
    const pool = [
      { ...unrelated.candidate, width: 4000, height: 4000, caption: '숙행 자필편지' },
      { ...original.candidate, sourceName: 'news-og', pageUrl: 'https://www.sportschosun.com/article', caption: '가인 자필편지 원문' },
    ];
    mocks.fetch.mockImplementation(async (candidate: { url: string }) => ({ ...(candidate.url === unrelated.candidate.url ? unrelated : original), candidate }));
    mocks.judge.mockResolvedValue(JSON.stringify([verdict({ clean: false, reason: '다른 인물의 편지' })]));
    const result = await refineHeadingCandidates(pool, { visionRoute: route, visionBudget: createVisionBudget(10), visionInspectionCeiling: 1,
      phashRegistry: createPhashRegistry(), subjectContext: { mainSubject: '브라운아이드걸스 가인', heading: '편지에 담은 마음', headingBody: '가인의 자필편지 원문', requiredRoles: ['primary-material'] } });
    expect(mocks.fetch).toHaveBeenCalledOnce();
    expect(mocks.fetch.mock.calls[0][0].url).toBe(unrelated.candidate.url);
    expect(result.clean).toEqual([]);
  });
  it('selects a required direct letter before a higher-scored supporting portrait', async () => {
    const portrait = photo('portrait'); const letter = photo('letter', 1);
    mocks.fetch.mockImplementation(async (candidate: { url: string }) => candidate.url === portrait.candidate.url ? portrait : letter);
    mocks.judge.mockResolvedValue(JSON.stringify([verdict({ relevanceScore: 95, verifiedRoles: ['portrait'], evidenceLevel: 'portrait' }), verdict({ index: 2, relevanceScore: 90, verifiedRoles: ['primary-material'], evidenceLevel: 'direct' })]));
    const result = await refineHeadingCandidates([portrait.candidate, letter.candidate], { visionRoute: route, visionBudget: createVisionBudget(2), phashRegistry: createPhashRegistry(), subjectContext: { ...ctx, requiredRoles: ['primary-material'] }, cleanTarget: 1 });
    expect(result.clean.map(item => item.candidate.url)).toEqual([letter.candidate.url]);
  });
  it('records failed downloads before I/O and skips them in a repeated heading run', async () => {
    mocks.fetch.mockResolvedValue(null);
    const attemptedUrls = new Set<string>();
    const candidate = photo('failed').candidate;
    const options = { visionRoute: route, visionBudget: createVisionBudget(1), phashRegistry: createPhashRegistry(), subjectContext: ctx, attemptedUrls };
    await refineHeadingCandidates([candidate], options);
    await refineHeadingCandidates([candidate], options);
    expect(mocks.fetch).toHaveBeenCalledOnce();
    expect(attemptedUrls.has(candidate.url)).toBe(true);
    expect(mocks.judge).not.toHaveBeenCalled();
  });
  it('keeps the highest-ranked perceptually distinct photos without mutating input', () => {
    const copy = photo('copy', 0, { relevanceScore: 65 });
    const original = photo('original', 0, { relevanceScore: 95, dhash: 0xffn });
    const different = photo('different', 1, { relevanceScore: 80 });
    const input = [copy, original, different];
    expect(rankDistinctCandidates(input)).toEqual([original, different]);
    expect(input).toEqual([copy, original, different]);
  });
  it('puts section fit, then visual quality, before solo portraits and resolution', () => {
    const portrait = photo('portrait', 0, { soloSubject: true, width: 2400, height: 1600, relevanceScore: 65, qualityScore: 95 });
    const scene = photo('scene', 1, { soloSubject: false, relevanceScore: 95, qualityScore: 80 });
    const sharperScene = photo('sharp', 1, { relevanceScore: 95, qualityScore: 92 });
    const input = [portrait, scene, sharperScene];
    expect(rankCleanCandidates(input).map(item => item.candidate.url)).toEqual([sharperScene.candidate.url, scene.candidate.url, portrait.candidate.url]);
    expect(input[0]).toBe(portrait);
  });
  it.each([false, true])('ranks all survivors before taking one slot (vision=%s)', async (vision) => {
    const small = photo('first-small');
    const large = photo('later-large', 1, { width: 1800, height: 1400 });
    mocks.fetch.mockImplementation(async (candidate: { url: string }) => candidate.url === small.candidate.url ? small : large);
    mocks.judge.mockResolvedValue(JSON.stringify([verdict(), verdict({ index: 2 })]));
    const result = await refineHeadingCandidates([small.candidate, large.candidate], {
      visionRoute: vision ? route : null, visionBudget: createVisionBudget(8), phashRegistry: createPhashRegistry(), cleanTarget: 1, subjectContext: { ...ctx, heading: '은퇴 기자회견', programName: undefined },
    });
    expect(result.clean.map(item => item.candidate.url)).toEqual([large.candidate.url]);
    if (!vision) expect(mocks.judge).not.toHaveBeenCalled();
  });
  it.each([false, true])('uses pixel watermark suspicion as a hard gate only without vision (vision=%s)', async (vision) => {
    const material = photo('official-promotion');
    mocks.fetch.mockResolvedValue(material);
    mocks.watermark.mockResolvedValue({ suspected: true, region: 'center', score: 0.9 });
    mocks.judge.mockResolvedValue(JSON.stringify([verdict({ isPhoto: false, isPrimaryMaterial: true })]));
    const budget = createVisionBudget(1);
    const result = await refineHeadingCandidates([material.candidate], {
      visionRoute: vision ? route : null, visionBudget: budget, phashRegistry: createPhashRegistry(), cleanTarget: 1,
      subjectContext: { ...ctx, heading: '은퇴 기자회견', programName: undefined },
    });
    expect(result.clean).toHaveLength(vision ? 1 : 0);
    expect(result.watermarkRejected).toBe(vision ? 0 : 1);
    expect(budget.inspected).toBe(vision ? 1 : 0);
    expect(mocks.judge).toHaveBeenCalledTimes(vision ? 1 : 0);
  });
  it('still rejects pixel-suspected material when vision reports an actual watermark', async () => {
    const material = photo('watermarked');
    mocks.fetch.mockResolvedValue(material);
    mocks.watermark.mockResolvedValue({ suspected: true, region: 'center', score: 0.9 });
    mocks.judge.mockResolvedValue(JSON.stringify([verdict({ clean: false, reason: '외부 워터마크' })]));
    const result = await refineHeadingCandidates([material.candidate], { visionRoute: route, visionBudget: createVisionBudget(1), phashRegistry: createPhashRegistry(), subjectContext: ctx });
    expect(mocks.judge).toHaveBeenCalledOnce(); expect(result.clean).toEqual([]);
  });
  it('does not let an unreviewed suspected copy suppress a clean original with the same hash', async () => {
    const marked = photo('marked-copy');
    const clean = photo('clean-original');
    mocks.fetch.mockImplementation(async (candidate: { url: string }) => candidate.url === marked.candidate.url ? marked : clean);
    mocks.watermark.mockResolvedValueOnce({ suspected: true, region: 'center', score: 0.9 }).mockResolvedValueOnce({ suspected: false });
    mocks.judge.mockResolvedValue(JSON.stringify([verdict({ clean: false, watermark: true }), verdict({ index: 2 })]));
    const budget = createVisionBudget(2);
    const result = await refineHeadingCandidates([marked.candidate, clean.candidate], { visionRoute: route, visionBudget: budget, phashRegistry: createPhashRegistry(), subjectContext: ctx, cleanTarget: 1 });
    expect(result.clean.map(item => item.candidate.url)).toEqual([clean.candidate.url]);
    expect(result.duplicates).toBe(0);
    expect(budget.inspected).toBe(2);
    expect(mocks.judge).toHaveBeenCalledOnce();
  });
  it('keeps only the better copy when both suspected same-hash images pass vision', async () => {
    const first = photo('first');
    const better = photo('better');
    mocks.fetch.mockImplementation(async (candidate: { url: string }) => candidate.url === first.candidate.url ? first : better);
    mocks.watermark.mockResolvedValue({ suspected: true, region: 'center', score: 0.9 });
    mocks.judge.mockResolvedValue(JSON.stringify([verdict({ relevanceScore: 60 }), verdict({ index: 2, relevanceScore: 95 })]));
    const budget = createVisionBudget(2);
    const result = await refineHeadingCandidates([first.candidate, better.candidate], { visionRoute: route, visionBudget: budget, phashRegistry: createPhashRegistry(), subjectContext: ctx, cleanTarget: 2 });
    expect(result.clean.map(item => item.candidate.url)).toEqual([better.candidate.url]);
    expect(budget.inspected).toBe(2); expect(mocks.judge).toHaveBeenCalledOnce();
  });
});

describe('editorial section auto-placement after ranking', () => {
  async function refine(scores: number[], heading = ctx.heading, markings = false) {
    const items=scores.map((_,i)=>photo('slot-'+i,i));
    const sink = new Map();
    mocks.fetch.mockImplementation(async (candidate:{url:string})=>items.find(p=>p.candidate.url===candidate.url));
    mocks.judge.mockResolvedValue(JSON.stringify(scores.map((score,i)=>verdict({
      index:i+1,relevanceScore:score,evidenceLevel:i ? 'portrait':'context',
      ...(markings ? {watermark:true,clean:false,reason:'워터마크'} : {}),
    }))));
    const result = await refineHeadingCandidates(items.map(p=>p.candidate),{
      visionRoute:route,visionBudget:createVisionBudget(12),phashRegistry:createPhashRegistry(),
      subjectContext:{...ctx,heading},cleanTarget:items.length,creditedFallbackSink:sink,
    });
    return {scores:result.clean.map(p=>p.relevanceScore), // [2026-12-25] A weak photo is kept only as the very last resort (`near`), never on the credit-only path.
      fallback:(sink.get(heading) ?? []).filter((p:{near?:true})=>!p.near).map((p:FetchedCandidate)=>p.relevanceScore),
      lastResort:(sink.get(heading) ?? []).filter((p:{near?:true})=>p.near).map((p:FetchedCandidate)=>p.relevanceScore)};
  }
  it('does not fill an optional second position with a weak portrait',async()=>{
    expect((await refine([78,58])).scores).toEqual([78]);
    expect(mocks.judge).toHaveBeenCalledOnce();
  });
  it('leaves a 50-point section open for other sources and accepts the 70 boundary',async()=>{
    expect((await refine([50])).scores).toEqual([]);
    expect((await refine([70])).scores).toEqual([70]);
  });
  it('does not put the weak photo back through the credit-only path',async()=>{
    const kept = await refine([81,50],ctx.heading,true);
    expect(kept.fallback).toEqual([81]);
    expect(kept.lastResort).toEqual([50]);
  });
  it('does not use the section floor on the cover',async()=>{
    expect((await refine([65],'🖼️ 썸네일')).scores).toEqual([65]);
  });
});

it('retains checked backup candidates for failed downloads without increasing the batch',async()=>{
  const items=[photo('main',0),photo('spare',1)];
  mocks.fetch.mockImplementation(async (candidate:{url:string})=>items.find(p=>p.candidate.url===candidate.url));
  mocks.judge.mockResolvedValue(JSON.stringify([verdict({relevanceScore:92}),verdict({index:2,relevanceScore:84})]));
  const result=await refineHeadingCandidates(items.map(p=>p.candidate),{visionRoute:route,visionBudget:createVisionBudget(10),
    phashRegistry:createPhashRegistry(),subjectContext:ctx,cleanTarget:1,keepDownloadBackups:true});
  expect(result.clean.map(item=>item.relevanceScore)).toEqual([92,84]);
  expect(mocks.judge).toHaveBeenCalledOnce();
});
