/**
 * [2026-12-25] "10분 동안 찾고 결과는 하나도 없어": the whole collection as one bounded job that does not leave a heading
 * empty while something usable was seen. Network-free: search, capture and the picture check are fakes.
 */
import { describe, expect, it, vi } from 'vitest';
import { collectComplete, type CompleteDeps } from '../main/services/issueCollectComplete';
import { officialTargets, type OfficialPassDeps } from '../main/services/issueOfficialPass';
import { fillFromSeen, fillLastResort, type LastResortDeps } from '../main/services/issueLastResort';
import { collectWithAutoWiden, TIME_UP, TIME_UP_LINE } from '../main/services/issueCollectWiden';
import { addOverlayOnly, applyCreditedFallback, createCreditedFallbackSink } from '../crawler/issueHarness/creditedFallback';
import { parseVerdicts } from '../crawler/issueHarness/visionGate';
import { buildEntityVisionPrompt } from '../crawler/issueHarness/entityVisionPrompt';
import { VisionEngineUnavailableError } from '../crawler/issueHarness/visionEngineError';
import type { IssueCandidateImage, IssueHarnessResult, IssueQueryPlan } from '../crawler/issueHarness/types';

const stats = { totalCandidates: 1, afterFilter: 1, perSource: {}, aiPlanUsed: true } as never;
const photo = (url: string, over: Partial<IssueCandidateImage> = {}): IssueCandidateImage => ({ url, sourceName: 'naver', query: 'q', pageUrl: 'https://news.example.com/1', ...over });
const fetched = (candidate: IssueCandidateImage, dhash: bigint, over = {}) => ({ candidate, buffer: Buffer.alloc(0), width: 900, height: 700, dhash, ...over }) as never;
const HASH = { a: 0x0n, b: 0xffffffffn, c: 0xffffffff00000000n };
const headings = [{ title: '요금 비교', body: '월 20달러' }, { title: '해지 방법', body: '설정에서' }];
const plan = (subjectType: IssueQueryPlan['subjectType'], over: Partial<IssueQueryPlan> = {}): IssueQueryPlan => ({ mainSubject: '클로드', romanizedSubject: '', contextSummary: '', programName: '', subjectType, aiGenerated: true,
  querySets: headings.map(h => ({ heading: h.title, koreanQuery: `클로드 ${h.title}`, englishQuery: '', fandomQuery: '', eventQuery: '', broaderQuery: '클로드', recommendedImages: 1 })), ...over });
const found = (images: Record<string, string[]>): IssueHarnessResult => ({ images, candidates: Object.fromEntries(Object.entries(images).map(([k, v]) => [k, v.map(url => photo(url))])), stats });
const noNews: LastResortDeps = { news: async () => [], capture: async () => [] };
const deps = (over: Partial<CompleteDeps>, p = plan('celebrity')): CompleteDeps => ({ plan: async () => p, newRegistry: () => ({ hashes: [] }), search: async () => found({}), lastResort: noNews, ...over });
const payload = { title: '클로드 요금제', headings };

const official = (over: Partial<OfficialPassDeps> = {}): OfficialPassDeps => ({
  search: async () => [], capture: async () => [photo('cap1', { sourceName: 'page-capture', pageUrl: 'https://claude.com/pricing' })],
  load: async candidate => fetched(candidate, HASH.a),
  match: async (_s, shots) => ({ placed: [{ heading: '요금 비교', shot: shots[0], fit: 90 }], spare: [] }), ...over,
});

describe('공식 화면 먼저', () => {
  it('사람이 아닌 주제는 공식 화면을 먼저 넣고, 남은 소제목만 사진을 찾는다', async () => {
    const search = vi.fn(async (_payload: { headings: Array<{ title: string }> }) => found({ '해지 방법': ['p1'] }));
    const result = await collectComplete(payload, {}, deps({ search: search as never, official: official() }, plan('entity', { officialPages: ['https://claude.com/pricing'] })));
    expect(search.mock.calls[0][0].headings.map(h => h.title)).toEqual(['해지 방법']);
    expect(result.images).toEqual({ '요금 비교': ['cap1'], '해지 방법': ['p1'] });
  });

  it('인물 글은 공식 화면 단계를 지나가지 않는다', async () => {
    const capture = vi.fn(async () => []);
    await collectComplete(payload, {}, deps({ official: official({ capture }) }, plan('celebrity', { officialPages: ['https://claude.com/pricing'] })));
    expect(capture).not.toHaveBeenCalled();
  });

  it('캡처가 실패해도 사진 찾기는 그대로 돈다', async () => {
    const result = await collectComplete(payload, {}, deps({ search: async () => found({ '요금 비교': ['p1'], '해지 방법': ['p2'] }), official: official({ capture: async () => { throw new Error('browser'); } }) }, plan('entity', { officialPages: ['https://claude.com/pricing'] })));
    expect(result.images['요금 비교']).toEqual(['p1']);
  });

  it('검색으로 찾은 주소는 같은 회사 누리집이거나 공공기관일 때만 연다', async () => {
    const targets = await officialTargets(plan('entity', { officialPages: ['https://claude.com/pricing'], officialQueries: ['클로드 요금'] }),
      async () => ['https://support.claude.com/ko/a', 'https://blog.example.com/b', 'https://www.muan.go.kr/c', 'https://claude.com/login']);
    expect(targets.map(t => t.url)).toEqual(['https://claude.com/pricing', 'https://support.claude.com/ko/a', 'https://www.muan.go.kr/c']);
  });
});

describe('빈칸을 남기지 않는다', () => {
  const sinkWith = (...rows: Array<[string, IssueCandidateImage, bigint, object?]>) => {
    const sink = createCreditedFallbackSink();
    for (const [heading, candidate, hash, over] of rows) addOverlayOnly(sink, heading, fetched(candidate, hash, over), true);
    return sink;
  };

  it('차점 사진은 예전 대체 단계에서는 쓰지 않고, 마지막 단계에서만 쓴다', () => {
    const sink = sinkWith(['요금 비교', photo('near1'), HASH.a]);
    expect(applyCreditedFallback(found({}), sink, ['요금 비교']).count).toBe(0);
    expect(fillFromSeen(['요금 비교'], sink, new Set(), [], true).map(f => f.candidate.url)).toEqual(['near1']);
  });

  it('자기 소제목의 사진이 먼저이고, 없으면 같은 주제의 다른 소제목 사진을 쓴다. 같은 사진은 두 번 쓰지 않는다', () => {
    const sink = sinkWith(['요금 비교', photo('n1'), HASH.a, { relevanceScore: 60 }], ['요금 비교', photo('n1copy'), HASH.a, { relevanceScore: 55 }], ['요금 비교', photo('n2'), HASH.b, { relevanceScore: 40 }]);
    expect(fillFromSeen(['요금 비교', '해지 방법'], sink, new Set(), [], true).map(f => [f.heading, f.candidate.url])).toEqual([['요금 비교', 'n1'], ['해지 방법', 'n2']]);
  });

  it('일반인 글은 다른 소제목의 사진을 빌려 오지 않는다', () => {
    expect(fillFromSeen(['해지 방법'], sinkWith(['요금 비교', photo('n1'), HASH.a]), new Set(), [], false)).toEqual([]);
  });

  it('쓸 사진이 전혀 없으면 제목에 주제가 있는 기사 첫 화면을 쓴다', async () => {
    const capture = vi.fn(async (targets: ReadonlyArray<{ url: string; headings?: readonly string[] }>) => targets.map(t => photo(`shot-${t.url}`, { query: t.headings?.[0] ?? '', pageUrl: t.url })));
    const lines: string[] = [];
    const result = await fillLastResort(payload, plan('entity'), found({ '요금 비교': ['p1'] }), createCreditedFallbackSink(), { hashes: [] }, { log: m => lines.push(m) },
      { news: async () => [{ title: '챗GPT 소식', url: 'https://n.example.com/x' }, { title: '클로드 해지 늘었다', url: 'https://n.example.com/y' }], capture: capture as never });
    expect(result.images['해지 방법']).toEqual(['shot-https://n.example.com/y']);
    expect(result.images['요금 비교']).toEqual(['p1']);
    expect(lines.join()).toContain('해지 방법');
  });

  it('사장님이 취소하면 아무것도 더하지 않는다', async () => {
    const stop = new AbortController();
    const news = vi.fn(async () => []);
    await collectComplete(payload, { signal: stop.signal }, deps({ search: async () => { stop.abort(); return found({}); }, lastResort: { news, capture: async () => [] } }));
    expect(news).not.toHaveBeenCalled();
  });
});

describe('시간 제한', () => {
  it('끝나지 않는 사진 찾기는 정한 시간에 멈추고, 그때까지 넣은 사진을 돌려준다', async () => {
    let reason: unknown;
    const search: CompleteDeps['search'] = (_p, options) => new Promise(() => {
      options.onPhotosPlaced?.('요금 비교', [fetched(photo('early'), HASH.a)]);
      options.signal?.addEventListener('abort', () => { reason = options.signal?.reason; });
    });
    const result = await collectComplete(payload, {}, deps({ search, time: { person: { softMs: 5, hardMs: 20 }, entity: { softMs: 5, hardMs: 20 } } as never, graceMs: 5 }));
    expect(result.images).toEqual({ '요금 비교': ['early'] });
    expect(reason).toBe(TIME_UP);
  });

  it('보강은 적어도 한 바퀴 돌고, 시간이 지났으면 다음 바퀴를 시작하지 않는다', async () => {
    const collect = vi.fn(async () => found({}));
    const result = await collectWithAutoWiden(payload, { softStopAt: Date.now() - 1 }, { collect, plan: async () => plan('celebrity'), newRegistry: () => ({ hashes: [] }) });
    expect(collect).toHaveBeenCalledTimes(2);
    expect(result.widen?.lines).toContain(TIME_UP_LINE);
  });

  it('검사 한도가 끝나면 이미 넣은 공식 화면은 지키고, 아무것도 없으면 예전처럼 알린다', async () => {
    const search = async () => { throw new VisionEngineUnavailableError('rate_limit', '한도', 'agent-claude' as never); };
    const entity = plan('entity', { officialPages: ['https://claude.com/pricing'] });
    expect((await collectComplete(payload, {}, deps({ search, official: official() }, entity))).images['요금 비교']).toEqual(['cap1']);
    await expect(collectComplete(payload, {}, deps({ search }))).rejects.toBeInstanceOf(VisionEngineUnavailableError);
  });
});

describe('사람이 아닌 주제의 사진 판정', () => {
  const answer = (over: object) => JSON.stringify([{ index: 1, relevant: true, sectionRelevant: true, relevanceScore: 90, qualityScore: 85, isPhoto: false, isPrimaryMaterial: true, clean: true, watermark: false, textOverlay: false, lowQuality: false, evidenceLevel: 'direct', ...over }]);
  const judge = (over: object) => parseVerdicts(answer(over), 1, { requireSectionMatch: true, requireScores: true, allowPrimaryMaterial: true, entity: true })[0];
  it('공식 화면 · 요금표가 통과한다', () => { expect(judge({}).clean).toBe(true); });
  it('숫자가 본문과 다른 화면은 통과도, 차점도 아니다', () => {
    const verdict = judge({ captionConflict: true, clean: false });
    expect(verdict.clean).toBe(false);
    expect(verdict.near).toBeUndefined();
  });
  it('문단과만 안 맞는 화면은 차점으로 남는다', () => { expect(judge({ sectionRelevant: false, clean: false })).toMatchObject({ clean: false, near: true }); });
  it('인물 글에서는 사진이 아닌 것은 차점이 되지 못한다', () => {
    expect(parseVerdicts(answer({ sectionRelevant: false, clean: false }), 1, { requireSectionMatch: true, requireScores: true })[0].near).toBeUndefined();
  });
  it('질문은 화면 캡처를 이유로 떨어뜨리지 말라고 하고, 찾는 자료를 싣는다', () => {
    const prompt = buildEntityVisionPrompt({ mainSubject: '클로드', heading: '요금 비교', headingBody: '월 20달러', sceneNeed: '공식 요금표 화면', subjectType: 'entity' }, ['설명'], false, new Date('2026-12-24T16:00:00Z'));
    expect(prompt).toContain('오늘 날짜: 2026-12-25');
    expect(prompt).toContain('화면 캡처라는 이유로 true 로 하지 않는다');
    expect(prompt).toContain('captionConflict');
    expect(prompt).toContain('지난 회차 포스터');
    expect(prompt).toContain('월 20달러');
  });
});
