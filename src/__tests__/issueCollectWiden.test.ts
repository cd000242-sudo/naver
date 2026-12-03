/**
 * 이미지 탭 "AI 자동 수집": one way only — trusted places first, and only the headings that are still empty are
 * searched again with every source. Network-free: the collector and the plan stage are fakes.
 */
import { describe, expect, it, vi } from 'vitest';
import {
  buildWidenScope,
  collectWithAutoWiden,
  mapProgressBand,
  mergeWidenedResult,
  pickEmptyHeadings,
  widenNoticeLine,
  widenResultLine,
  widenStoppedLine,
  type IssueWidenDeps,
} from '../main/services/issueCollectWiden';
import { COLLECT_PHOTOS_SCOPE } from '../main/services/collectPhotosEngine';
import { VisionEngineUnavailableError } from '../crawler/issueHarness/visionEngineError';
import type { IssueHarnessResult, IssueQueryPlan } from '../crawler/issueHarness/types';

const stats = (over: Record<string, unknown> = {}) => ({ totalCandidates: 10, afterFilter: 8, perSource: { naver: 2 }, aiPlanUsed: true, cleanTotal: 2, ...over });
const result = (images: Record<string, string[]>, over: Partial<IssueHarnessResult> = {}): IssueHarnessResult => ({
  images,
  candidates: Object.fromEntries(Object.entries(images).map(([h, urls]) => [h, urls.map((url) => ({ url, sourceName: 'naver', query: 'q' }))])),
  stats: stats() as never,
  ...over,
});
const heading = (title: string) => ({ title, body: `${title} 본문` });
const querySet = (title: string) => ({ heading: title, koreanQuery: title, englishQuery: '', fandomQuery: '', eventQuery: '', broaderQuery: '', recommendedImages: 1 });
const plan = (titles: string[]): IssueQueryPlan => ({ mainSubject: '김연아', romanizedSubject: '', contextSummary: '', programName: '', querySets: titles.map(querySet), aiGenerated: true });

describe('pickEmptyHeadings', () => {
  it('사진이 없거나 항목 자체가 없는 소제목만, 원래 순서대로 고른다', () => {
    const picked = pickEmptyHeadings([heading('가'), heading('나'), heading('다'), heading('라')], { 가: ['u1'], 나: [], 라: ['u2'] });
    expect(picked.map((h) => h.title)).toEqual(['나', '다']);
  });

  it('다 채워졌으면 빈 목록이다', () => {
    expect(pickEmptyHeadings([heading('가')], { 가: ['u1'] })).toEqual([]);
  });
});

describe('안내 문구', () => {
  it('넓혔을 때 한 줄', () => {
    expect(widenNoticeLine(3)).toBe('🔎 빈 소제목 3개 — 블로그 · 커뮤니티 · 해외까지 넓혀 찾습니다');
  });

  it('결과 줄과 멈춤 줄', () => {
    expect(widenResultLine(2, 3)).toBe('🔎 넓혀 찾기 결과: 빈 소제목 3개 중 2개를 채웠습니다');
    expect(widenStoppedLine('한도 소진')).toContain('한도 소진');
    expect(widenStoppedLine('한도 소진')).toContain('앞서 찾은 사진은 그대로');
  });
});

describe('mapProgressBand', () => {
  it('0~100 을 주어진 띠 안으로 줄이고 범위를 벗어난 값은 띠 끝에 맞춘다', () => {
    expect(mapProgressBand(0, 95, 99)).toBe(95);
    expect(mapProgressBand(100, 95, 99)).toBe(99);
    expect(mapProgressBand(50, 90, 100)).toBe(95);
    expect(mapProgressBand(-5, 95, 99)).toBe(95);
    expect(mapProgressBand(250, 95, 99)).toBe(99);
  });
});

describe('buildWidenScope — 앞서 본 것은 다시 보지 않는다', () => {
  const scope = buildWidenScope(new Set(['https://img.example.com/known.jpg']));
  const pass = (c: Record<string, unknown>) => scope.candidateFilter!({ query: 'q', ...c } as never);

  it('모든 출처를 돌린다(허용 목록 없음)', () => {
    expect(scope.allowedSources).toBeUndefined();
  });

  it('좁은 범위가 이미 검사한 사진(좁은 출처 + 뉴스·공식 페이지)은 빠진다', () => {
    expect(pass({ url: 'https://imgnews.naver.net/a.jpg', pageUrl: 'https://www.yna.co.kr/view/1', sourceName: 'naver' })).toBe(false);
    expect(pass({ url: 'https://img.example.com/b.jpg', sourceName: 'daum' })).toBe(false);
  });

  it('좁은 범위가 거른 블로그·카페 사진은 들어온다', () => {
    expect(pass({ url: 'https://blogfiles.pstatic.net/c.jpg', pageUrl: 'https://blog.naver.com/x/1', sourceName: 'naver' })).toBe(true);
  });

  it('좁은 범위에 없던 출처(해외 검색·커뮤니티 등)는 들어온다', () => {
    expect(pass({ url: 'https://img.example.com/d.jpg', sourceName: 'duckduckgo' })).toBe(true);
    expect(pass({ url: 'https://img.example.com/e.jpg', sourceName: 'reddit' })).toBe(true);
  });

  it('이미 찾은 주소는 어느 출처에서 와도 빠진다', () => {
    expect(pass({ url: 'https://img.example.com/known.jpg', sourceName: 'duckduckgo' })).toBe(false);
  });

  it('좁은 범위의 허용 출처 목록과 짝이 맞는다(어긋나면 겹치거나 빠뜨린다)', () => {
    for (const name of COLLECT_PHOTOS_SCOPE.allowedSources ?? []) {
      expect(pass({ url: `https://news.example.com/${name}.jpg`, pageUrl: 'https://www.yna.co.kr/view/1', sourceName: name })).toBe(false);
    }
  });
});

describe('mergeWidenedResult', () => {
  const first = result({ 가: ['a1'], 나: [], 다: [] });
  const second = result({ 나: ['b1', 'a1'], 다: [] }, { stats: stats({ totalCandidates: 5, afterFilter: 4, perSource: { reddit: 1, naver: 1 }, cleanTotal: 1 }) as never });

  it('빈 소제목만 바꾸고 이미 채워진 소제목은 그대로 둔다', () => {
    const merged = mergeWidenedResult(first, second, ['나', '다']);
    expect(merged.images['가']).toEqual(['a1']);
    expect(merged.images['나']).toEqual(['b1']);
    expect(merged.images['다']).toEqual([]);
  });

  it('앞서 배치된 같은 사진은 두 번 넣지 않는다', () => {
    const merged = mergeWidenedResult(first, second, ['나', '다']);
    expect(Object.values(merged.images).flat().filter((u) => u === 'a1')).toHaveLength(1);
    expect(merged.candidates['나'].map((c) => c.url)).toEqual(['b1']);
  });

  it('통계는 합치고 원본은 건드리지 않는다', () => {
    const before = JSON.stringify(first);
    const merged = mergeWidenedResult(first, second, ['나', '다']);
    expect(merged.stats.totalCandidates).toBe(15);
    expect(merged.stats.cleanTotal).toBe(3);
    expect(merged.stats.perSource).toEqual({ naver: 3, reddit: 1 });
    expect(JSON.stringify(first)).toBe(before);
  });
});

describe('collectWithAutoWiden', () => {
  const payload = { title: '김연아 은퇴', headings: [heading('가'), heading('나'), heading('다')], mainKeyword: '김연아', paidVisionCheck: false };
  const visionRoute = { label: 'test', free: true, vendor: 'agent-claude' } as never;

  function setup(collect: IssueWidenDeps['collect']) {
    const registry = { hashes: [] as bigint[] };
    const deps: IssueWidenDeps = {
      collect: vi.fn(collect),
      plan: vi.fn(async () => plan(['가', '나', '다'])),
      newRegistry: vi.fn(() => registry),
    };
    const progress: Array<{ percent: number; message: string }> = [];
    const options = { scope: COLLECT_PHOTOS_SCOPE, visionRoute, youtubeSceneCapture: true, instagramPhotoCapture: true, onProgress: (info: { percent: number; message: string }) => progress.push(info) };
    return { deps, options, progress, registry };
  }
  const calls = (deps: IssueWidenDeps) => (deps.collect as unknown as ReturnType<typeof vi.fn>).mock.calls as Array<[typeof payload, Record<string, any>]>;

  it('다 채워졌으면 한 번만 돌고 넓히지 않으며 안내 줄도 없다', async () => {
    const { deps, options, progress } = setup(async () => result({ 가: ['a'], 나: ['b'], 다: ['c'] }));
    const out = await collectWithAutoWiden(payload, options, deps);
    expect(calls(deps)).toHaveLength(1);
    expect(out.widen).toBeUndefined();
    expect(progress.some((p) => p.message.includes('넓혀 찾습니다'))).toBe(false);
    expect(calls(deps)[0][1].scope).toBe(COLLECT_PHOTOS_SCOPE);
  });

  it('검색어 플랜은 한 번만 만들어 두 실행이 함께 쓴다(빈 소제목 몫만 덜어서)', async () => {
    const { deps, options } = setup(async (_payload, opts) => (opts.scope === COLLECT_PHOTOS_SCOPE ? result({ 가: ['a'], 나: [], 다: [] }) : result({ 나: ['b'], 다: [] })));
    await collectWithAutoWiden(payload, options, deps);
    expect(deps.plan).toHaveBeenCalledTimes(1);
    expect(calls(deps)[0][1].plan.querySets.map((q: { heading: string }) => q.heading)).toEqual(['가', '나', '다']);
    expect(calls(deps)[1][1].plan.querySets.map((q: { heading: string }) => q.heading)).toEqual(['나', '다']);
    expect(calls(deps)[1][1].plan.mainSubject).toBe('김연아');
  });

  it('빈 소제목만 모아 한 번 더 — 전체 출처, 같은 검사 방식, 같은 중복 목록, 영상·인스타 재캡처 없음', async () => {
    const { deps, options, registry } = setup(async (_payload, opts) => (opts.scope === COLLECT_PHOTOS_SCOPE ? result({ 가: ['a'], 나: [], 다: [] }) : result({ 나: ['b'], 다: [] })));
    const out = await collectWithAutoWiden(payload, options, deps);
    const [firstCall, secondCall] = calls(deps);
    expect(firstCall[1].phashRegistry).toBe(registry);
    expect(secondCall[0].headings.map((h) => h.title)).toEqual(['나', '다']);
    expect(secondCall[0].headings[0].body).toBe('나 본문');
    expect(secondCall[0].paidVisionCheck).toBe(false);
    expect(secondCall[1].scope).not.toBe(COLLECT_PHOTOS_SCOPE);
    expect(secondCall[1].scope.allowedSources).toBeUndefined();
    expect(secondCall[1].visionRoute).toBe(visionRoute);
    expect(secondCall[1].phashRegistry).toBe(registry);
    expect(secondCall[1].youtubeSceneCapture).toBe(true);
    expect(secondCall[1].youtubeSceneSession).toBe(firstCall[1].youtubeSceneSession);
    expect(secondCall[1].instagramPhotoCapture).toBe(true);
    expect(secondCall[1].instagramSourceSession).toBe(firstCall[1].instagramSourceSession);
    expect(out.images).toEqual({ 가: ['a'], 나: ['b'], 다: [] });
    expect(out.widen).toMatchObject({ emptyCount: 2, filledCount: 1 });
    expect(out.widen?.lines).toEqual(expect.arrayContaining([widenNoticeLine(2), widenResultLine(1, 2)]));
  });

  it('넓힌 실행이 쓰는 걸러내기는 앞 실행이 배치한 주소를 알고 있다', async () => {
    const { deps, options } = setup(async (_payload, opts) => (opts.scope === COLLECT_PHOTOS_SCOPE ? result({ 가: ['https://img.example.com/a.jpg'], 나: [] }) : result({ 나: [] })));
    await collectWithAutoWiden({ ...payload, headings: [heading('가'), heading('나')] }, options, deps);
    const filter = calls(deps)[1][1].scope.candidateFilter;
    expect(filter({ url: 'https://img.example.com/a.jpg', sourceName: 'duckduckgo', query: 'q' })).toBe(false);
    expect(filter({ url: 'https://img.example.com/z.jpg', sourceName: 'duckduckgo', query: 'q' })).toBe(true);
  });

  it('진행 기록: 안내 한 줄 뒤 넓힌 실행의 진행은 95~99 안에서만 움직인다', async () => {
    const { deps, options, progress } = setup(async (_payload, opts) => {
      if (opts.scope === COLLECT_PHOTOS_SCOPE) return result({ 가: ['a'], 나: [], 다: [] });
      opts.onProgress?.({ percent: 10, message: '🔍 [1/2] "나"' });
      opts.onProgress?.({ percent: 95, message: '🧹 정리' });
      return result({ 나: [], 다: [] });
    });
    await collectWithAutoWiden(payload, options, deps);
    const notice = progress.findIndex((p) => p.message === widenNoticeLine(2));
    expect(notice).toBeGreaterThanOrEqual(0);
    expect(progress.filter((p) => p.message === widenNoticeLine(2))).toHaveLength(1);
    for (const p of progress.slice(notice)) { expect(p.percent).toBeGreaterThanOrEqual(65); expect(p.percent).toBeLessThanOrEqual(95); }
  });

  it('넓힌 실행이 멈춰도 앞서 찾은 사진은 그대로 돌려주고 이유를 알린다', async () => {
    const stop = new VisionEngineUnavailableError('rate_limit', { vendor: 'agent-claude', label: 'Claude 구독' } as never, 'Claude 구독 사용 한도가 소진됐어요.');
    const { deps, options, progress } = setup(async (_payload, opts) => {
      if (opts.scope === COLLECT_PHOTOS_SCOPE) return result({ 가: ['a'], 나: [], 다: [] });
      throw stop;
    });
    const out = await collectWithAutoWiden(payload, options, deps);
    expect(out.images).toEqual({ 가: ['a'], 나: [], 다: [] });
    expect(out.widen?.filledCount).toBe(0);
    expect(out.widen?.lines).toEqual(expect.arrayContaining([widenNoticeLine(2), widenStoppedLine('Claude 구독 사용 한도가 소진됐어요.')]));
    expect(calls(deps)).toHaveLength(2); // A provider usage limit cannot be recovered by changing the search query.
    expect(progress.some((p) => p.message === widenStoppedLine('Claude 구독 사용 한도가 소진됐어요.'))).toBe(true);
  });

  it('첫 실행이 멈추면 그대로 던진다(화면이 "다른 방식으로 다시"를 묻는 길)', async () => {
    const stop = new VisionEngineUnavailableError('login', { vendor: 'agent-codex', label: 'Codex 구독' } as never, '로그인이 필요해요.');
    const { deps, options } = setup(async () => { throw stop; });
    await expect(collectWithAutoWiden(payload, options, deps)).rejects.toBe(stop);
    expect(calls(deps)).toHaveLength(1);
  });

  it('넓혀도 못 채우면 그 사실을 결과 줄로 남긴다', async () => {
    const { deps, options } = setup(async (_payload, opts) => (opts.scope === COLLECT_PHOTOS_SCOPE ? result({ 가: ['a'], 나: [], 다: [] }) : result({ 나: [], 다: [] })));
    const out = await collectWithAutoWiden(payload, options, deps);
    expect(out.widen?.lines).toEqual(expect.arrayContaining([widenNoticeLine(2), widenResultLine(0, 2)]));
    expect(calls(deps)).toHaveLength(3); // Two distinct strategies with no new evidence terminate the search.
  });
});
