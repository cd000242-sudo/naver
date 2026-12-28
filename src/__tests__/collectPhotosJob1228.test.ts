/**
 * [2026-12-28 owner] "This has to work by itself." Full auto asked for one photo at a time, three times per slot, and one
 * heading without a photo held the whole post. The photo engine now gets the article once, and an empty heading is a result.
 */
import { readFileSync } from 'fs';
import { describe, expect, it, vi } from 'vitest';
import { COLLECT_JOB_TIMEOUT_MS, collectJobApplies, collectJobRun, collectJobSlots } from '../image/fullAuto/collectPhotosJob';
import { buildFullAutoImageSlots, reconcileFullAutoSlotsWithImages, summarizeFullAutoImageSlots, updateFullAutoImageSlot } from '../image/fullAuto/fullAutoImageSlots';
import { evaluateFullAutoImageReadiness, verifyFullAutoHeadingMapping } from '../image/fullAuto/fullAutoPublishDecision';
import { runFullAutoImages } from '../image/fullAuto/fullAutoImageRunner';
import { gstopEngineLabel } from '../generationStop/stopClassifier';

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const items = [
  { heading: '제목', isThumbnail: true, originalIndex: 0 },
  { heading: '올림머리', isThumbnail: false, originalIndex: 1 },
  { heading: '마이크', isThumbnail: false, originalIndex: 2 },
];
const photo = (heading: string, isThumbnail = false) => ({ heading, isThumbnail, filePath: `C:/${heading}.jpg`, provider: 'collected' });

function run(images: unknown[], extra: object = {}) {
  const slots: Array<{ index: number; state: string }> = [];
  const request = vi.fn(async (_items: readonly unknown[]) => ({ success: true, images } as { success: boolean; images?: unknown[]; message?: string }));
  const ledger = new Map<string, unknown>();
  const result = collectJobRun({ items, ledger, ledgerKey: item => String(item.heading), request, onProgress: () => {}, onSlot: (index, slot) => slots.push({ index, state: slot.state }), ...extra });
  return { result, slots, request, ledger };
}

describe('글 전체를 한 번에 맡긴다', () => {
  it('이 엔진일 때만, 쇼핑 글이 아닐 때만', () => {
    expect(collectJobApplies('collect-photos', false)).toBe(true);
    expect(collectJobApplies('collect-photos', true)).toBe(false);
    expect(collectJobApplies('codex-image', false)).toBe(false);
    expect(COLLECT_JOB_TIMEOUT_MS).toBeGreaterThanOrEqual(10 * 60_000);
  });

  it('대표 칸을 맨 앞에 붙이고, 이미 있으면 그대로 둔다', () => {
    const body = [{ title: '마이크', content: '돌잡이' }];
    expect(collectJobSlots('제목', '도입부', body)).toEqual([{ title: '제목', content: '도입부', isThumbnail: true }, ...body]);
    expect(collectJobSlots('', '', body)[0].title).toBe('🖼️ 썸네일');
    const full = [{ title: '제목', isThumbnail: true }, ...body];
    expect(collectJobSlots('제목', '도입부', full)).toEqual(full);
  });

  it('요청은 한 번이고, 받은 사진을 제 칸에 넣고, 못 찾은 소제목은 「맞는 사진 없음」이다', async () => {
    const { result, slots, request, ledger } = run([photo('마이크'), photo('제목', true)]);
    expect((await result).map(image => [image.heading, image.isThumbnail, image.originalIndex])).toEqual([['제목', true, 0], ['마이크', false, 2]]);
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0][0]).toEqual(items);
    expect(slots).toEqual([{ index: 0, state: 'SUCCESS' }, { index: 1, state: 'NO_PHOTO' }, { index: 2, state: 'SUCCESS' }]);
    expect([...ledger.keys()]).toEqual(['제목', '마이크']);
  });

  it('대표 사진만 못 찾았으면 본문 첫 사진이 대표로 올라간다 (같은 사진을 두 번 쓰지 않는다)', async () => {
    const { result, slots } = run([photo('올림머리'), photo('마이크')]);
    expect((await result).map(image => [image.heading, image.isThumbnail, image.filePath])).toEqual([['제목', true, 'C:/올림머리.jpg'], ['마이크', false, 'C:/마이크.jpg']]);
    expect(slots.map(slot => slot.state)).toEqual(['SUCCESS', 'NO_PHOTO', 'SUCCESS']);
  });

  it('한 장도 없으면 대표 칸이 실패로 남아 글이 저절로 나가지 않는다', async () => {
    const { result, slots } = run([]);
    expect(await result).toEqual([]);
    expect(slots.map(slot => slot.state)).toEqual(['FAILED', 'NO_PHOTO', 'NO_PHOTO']);
  });

  it('사진 심사가 멈추면 그 까닭 그대로 멈춘다 (빈 칸으로 넘어가지 않는다)', async () => {
    const request = vi.fn(async () => ({ success: false, message: 'Claude 구독 사용 한도가 소진돼 사진 검사를 못 했어요.' }));
    const { result, slots } = run([], { request });
    await expect(result).rejects.toThrow('한도가 소진');
    expect(slots).toEqual([]);
  });

  it('이어서 할 때 이미 찾은 칸은 다시 찾지 않고, 멈춤을 누르면 부르지 않는다', async () => {
    const ledger = new Map<string, unknown>([['제목', photo('제목', true)]]);
    const again = run([photo('마이크')], { ledger });
    expect((await again.result).map(image => image.heading)).toEqual(['제목', '마이크']);
    expect(again.request.mock.calls[0][0]).toEqual(items.slice(1));
    const stopped = run([photo('마이크')], { stopCheck: () => true });
    expect(await stopped.result).toEqual([]);
    expect(stopped.request).not.toHaveBeenCalled();
  });
});

describe('맞는 사진이 없는 소제목은 발행을 막지 않는다', () => {
  const policy = { imagesEnabled: true, thumbnail: { enabled: true }, sections: { scope: 'all' } } as never;
  const plan = () => buildFullAutoImageSlots({ title: '제목', headings: ['올림머리', '마이크'], policy });

  it('칸 상태가 남고, 발행 판단은 통과한다', () => {
    const marked = updateFullAutoImageSlot(plan(), 'h2-1', { state: 'NO_PHOTO', reason: '맞는 사진 없음' });
    const settled = reconcileFullAutoSlotsWithImages(marked, [photo('제목', true), photo('마이크')]);
    expect(settled.map(slot => slot.state)).toEqual(['SUCCESS', 'NO_PHOTO', 'SUCCESS']);
    expect(evaluateFullAutoImageReadiness(settled, policy)).toMatchObject({ status: 'IMAGE_READY', reasons: [] });
    expect(summarizeFullAutoImageSlots(settled)).toMatchObject({ done: 2, planned: 3, failed: 0 });
    // Nothing can be misplaced in a heading without a photo.
    expect(verifyFullAutoHeadingMapping(settled, ['올림머리에 원피스', '마이크'])).toEqual([]);
  });

  it('실행기가 그 상태를 받아 자동 발행으로 판단한다', async () => {
    const result = await runFullAutoImages({ article: { selectedTitle: '제목', headings: [{ title: '올림머리' }, { title: '마이크' }] }, provider: 'collect-photos', policy } as never,
      async (_provider, _headings, _title, options) => {
        (options.onSlotResult as (event: object) => void)({ key: 'h2-1', state: 'NO_PHOTO', reason: '맞는 사진 없음' });
        return [photo('제목', true), photo('마이크')];
      });
    expect(result.decision.decision).toBe('AUTO_PUBLISH');
    expect(result.slots.map(slot => slot.state)).toEqual(['SUCCESS', 'NO_PHOTO', 'SUCCESS']);
  });
});

describe('배선', () => {
  const mam = read('renderer/modules/multiAccountManager.ts');
  it('전자동 · 연속 · 다중 계정이 함께 쓰는 함수가 칸별 반복 전에 한 번에 맡긴다', () => {
    const at = mam.indexOf('await collectJobRun({');
    expect(at).toBeGreaterThan(mam.indexOf('const shoppingBatchPlan'));
    expect(at).toBeLessThan(mam.indexOf('const gsPrefetchIndexes'));
    expect(mam.slice(at, at + 1600)).toMatch(/collectWholeArticle: true/);
    expect(mam.slice(at, at + 1600)).toMatch(/imageGenerationTimeoutMs: COLLECT_JOB_TIMEOUT_MS/);
    // A photo is searched, never drawn: no English drawing prompt is paid for.
    expect(mam).toMatch(/if \(collectsWholeArticle\) \{\s*rawPrompt = title;/);
  });

  it('반자동 글과 한 편 실행도 같은 함수로 넘긴다 (칸별 요청 · 재시도로 가지 않는다)', () => {
    const flow = read('renderer/modules/fullAutoFlow.ts');
    const stage = flow.slice(flow.indexOf('이미지 생성 시작 (엔진:'));
    expect(stage.indexOf('collectJobApplies(currentProvider, isShoppingAiMode)')).toBeGreaterThan(0);
    expect(stage.indexOf('collectJobApplies(currentProvider, isShoppingAiMode)')).toBeLessThan(stage.indexOf('전용 썸네일 별도 생성 중'));
    const headings = flow.slice(flow.indexOf('async function generateAIImagesForHeadings'));
    expect(headings.indexOf('collectJobApplies(imageSource, isShoppingConnect)')).toBeGreaterThan(0);
    expect(headings.indexOf('collectJobApplies(imageSource, isShoppingConnect)')).toBeLessThan(headings.indexOf('전용 AI 썸네일 생성 중'));
    // A search that takes minutes is not started over by itself.
    expect(flow).toMatch(/provider === 'muse-web-image' \|\| provider === 'collect-photos'\) return 1;/);
  });

  it('이미지 탭의 「관련 사진 찾기」도 글 전체를 맡긴다', () => {
    const tab = read('renderer/modules/headingImageGen.ts');
    const at = tab.indexOf('const collectRequest = {');
    expect(tab.slice(at, at + 500)).toMatch(/collectWholeArticle: true[\s\S]*imageGenerationTimeoutMs: COLLECT_JOB_TIMEOUT_MS/);
  });

  it('화면 묶음에 등록돼 있고, 멈춤 창에 한글 이름이 나온다', () => {
    expect(read('../scripts/copy-static.mjs')).toMatch(/label: 'image\/fullAuto\/collectPhotosJob\.js'/);
    expect(read('contentQualityV3/candidateRuntimeFingerprint.ts')).toContain("'src/image/fullAuto/collectPhotosJob.ts'");
    expect(gstopEngineLabel('collect-photos')).toBe('관련 사진 찾기');
  });
});
