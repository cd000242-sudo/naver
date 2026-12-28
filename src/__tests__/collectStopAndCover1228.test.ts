/**
 * [2026-12-28] Review of the whole-article photo search: the stop button has to reach a search that runs for minutes,
 * a stop is asked about once, the cover chooses first, and a title with a comma in it is still a title.
 */
import { readFileSync } from 'fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { applyCreditedFallback, createCreditedFallbackSink, type OverlayOnlyEntry } from '../crawler/issueHarness/creditedFallback';
import { gstopClassify } from '../generationStop/stopClassifier';
import { collectJobRun } from '../image/fullAuto/collectPhotosJob';
import type { GenerateImagesOptions } from '../image/types';
import { abortCollectedPhotos } from '../main/services/collectPhotosAbort';
import { generateCollectedPhotos, type CollectPhotosRuntime } from '../main/services/collectPhotosEngine';
import type { DailyCollectDeps } from '../main/services/dailyImageCollect';
import { buildImageCollectConsent } from '../runtime/collectPhotosPolicy';

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const TITLE = '결국, 한다감 임신 발표한 날';
const items = [{ heading: TITLE, prompt: 'p', isThumbnail: true }, { heading: '발표', prompt: 'p' }];
const request = (extra: object = {}) => ({ provider: 'collect-photos', items, postTitle: TITLE, collectWholeArticle: true, ...extra }) as unknown as GenerateImagesOptions;

function engine(collect: CollectPhotosRuntime['collect']) {
  const signals: AbortSignal[] = [];
  const runtime: CollectPhotosRuntime = {
    loadConsent: async () => buildImageCollectConsent(new Date('2026-12-01T00:00:00Z')),
    buildDeps: context => { signals.push(context.signal); return {} as DailyCollectDeps; },
    collect, readPreview: async () => '', log: () => {},
  };
  return { runtime, signals };
}

describe('[중지]가 사진 찾기에 닿는다', () => {
  beforeEach(() => { vi.useRealTimers(); });

  it('도는 중인 사진 찾기가 바로 끝난다 (끊을 수 없는 단계는 기다리지 않는다)', async () => {
    const { runtime, signals } = engine(() => new Promise(() => {}));
    const running = generateCollectedPhotos(request(), undefined, runtime);
    await vi.waitFor(() => expect(signals).toHaveLength(1));
    abortCollectedPhotos();
    await expect(running).rejects.toThrow('PUBLISH_CANCELLED');
    expect(signals[0].aborted).toBe(true);
  });

  it('끝난 사진 찾기는 남아 있지 않고, 중지 뒤 새로 시작한 것은 멈추지 않는다', async () => {
    const { runtime, signals } = engine(async () => []);
    await generateCollectedPhotos(request(), undefined, runtime);
    abortCollectedPhotos();
    expect(signals[0].aborted).toBe(false);
    expect(await generateCollectedPhotos(request(), undefined, runtime)).toEqual([]);
  });

  it('화면의 중지 버튼이 부르는 함수가 사진 찾기도 멈춘다', () => {
    const body = read('imageGenerator.ts').split('export async function abortImageGeneration')[1].split('\n}\n')[0];
    expect(body).toContain('abortCollectedPhotos()');
  });

  it('화면은 [중지]를 누르면 몇 분짜리 답을 기다리지 않는다', async () => {
    let stopped = false;
    const onSlot = vi.fn();
    const running = collectJobRun({ items: [{ heading: '발표', originalIndex: 0 }], ledgerKey: item => String(item.heading),
      request: () => new Promise(() => {}), stopCheck: () => stopped, onSlot });
    stopped = true;
    expect(await running).toEqual([]);
    expect(onSlot).not.toHaveBeenCalled();
  });

  it('중지 때문에 난 오류는 삼키고, 중지가 아닌 오류는 그대로 알린다', async () => {
    let stopped = false;
    const failing = (stop: boolean) => collectJobRun({ items: [{ heading: '발표' }], ledgerKey: item => String(item.heading), stopCheck: () => stopped,
      request: async () => { stopped = stop; throw new Error('PUBLISH_CANCELLED'); } });
    expect(await failing(true)).toEqual([]);
    stopped = false;
    await expect(failing(false)).rejects.toThrow('PUBLISH_CANCELLED');
  });

  it('사용자가 멈춘 것은 「멈췄어요」 창의 대상이 아니다', () => {
    expect(gstopClassify(new Error('PUBLISH_CANCELLED'), 'image', 'collect-photos')).toBeNull();
  });
});

it('자동 발행에서 멈춤 창은 한 번만 뜬다', () => {
  const caught = read('renderer/modules/fullAutoFlow.ts').split('catch (imgError) {')[1];
  const rethrow = caught.indexOf("imgError?.name === 'GstopHaltedError'");
  expect(rethrow).toBeGreaterThan(-1);
  expect(rethrow).toBeLessThan(caught.indexOf('handOffImageStop'));
});

describe('표지가 먼저 고른다', () => {
  const entry = (url: string, relevanceScore: number, evidenceLevel: OverlayOnlyEntry['evidenceLevel'] = 'direct'): OverlayOnlyEntry =>
    ({ candidate: { url, pageUrl: `${url}/page`, sourceName: 'naver', query: '' }, evidenceLevel, relevanceScore });
  const empty = { images: {}, candidates: {}, stats: { totalCandidates: 0, afterFilter: 0, perSource: {}, aiPlanUsed: true, visionUsed: true } };
  const place = (cover: OverlayOnlyEntry[], body: OverlayOnlyEntry[]) => {
    const sink = createCreditedFallbackSink();
    sink.set('🖼️ 썸네일', cover); sink.set('발표', body);
    return applyCreditedFallback(empty, sink, ['발표', '🖼️ 썸네일']).result.images;
  };

  it('표지에 맞는 사진이 하나뿐이면 본문이 다른 사진으로 비켜 준다', () => {
    expect(place([entry('https://a.kr/1', 70)], [entry('https://a.kr/1', 75), entry('https://a.kr/2', 60)]))
      .toEqual({ '🖼️ 썸네일': ['https://a.kr/1'], 발표: ['https://a.kr/2'] });
  });

  it('본문의 실제 장면은 표지의 인물 사진보다 여전히 먼저다', () => {
    expect(place([entry('https://a.kr/1', 90, 'portrait')], [entry('https://a.kr/1', 75)])).toEqual({ 발표: ['https://a.kr/1'] });
  });
});

it('쉼표가 든 제목을 잘라 키워드로 쓰지 않는다', async () => {
  const collect = vi.fn(async (_input: object) => []);
  await generateCollectedPhotos(request({ globalSubject: TITLE }), undefined, engine(collect).runtime);
  expect(collect.mock.calls[0][0]).not.toHaveProperty('mainKeyword');
  await generateCollectedPhotos(request({ globalSubject: '한다감 임신, 한다감' }), undefined, engine(collect).runtime);
  expect(collect.mock.calls[1][0]).toMatchObject({ mainKeyword: '한다감 임신' });
});
