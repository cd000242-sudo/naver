/**
 * [2026-12-04 customer report] "The thumbnail gets the AI mark, the subheading images do not."
 *
 * Root cause (this PC's publish logs, 11/13 and 11/20, engine openai-image): the image tab's
 * "generate all" loop (generateOne) kept only the image URL from the engine result and dropped
 * the engine name. The thumbnail slot got its provider elsewhere, so only it was marked; every
 * body image reached publish as "provider=없음 → 마크 스킵".
 *
 * The fix carries the engine name (and the collected flag) from the result into the slot.
 * A real photo must never be marked, so the search / collect branches stay untouched and the
 * shopping branch takes only what the result itself says.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { isAiGeneratedImage } from '../automation/imageProvenance';

const ROOT = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(ROOT, 'renderer/modules/headingImageGen.ts'), 'utf-8');

const start = source.indexOf('const generateOne = async (heading: any, i: number)');
const end = source.indexOf('const gsTabItems = gsPrefetchBatchProvider(imageSource)', start);
const generateOne = source.slice(start, end);
const between = (from: string, to: string): string => {
  const a = generateOne.indexOf(from);
  const b = generateOne.indexOf(to, a + from.length);
  return a >= 0 && b > a ? generateOne.slice(a, b) : '';
};

describe('이미지 탭 소제목 이미지는 그린 엔진 이름을 싣고 발행까지 간다', () => {
  it('generateOne 조각을 찾았다', () => {
    expect(start).toBeGreaterThan(0);
    expect(end).toBeGreaterThan(start);
  });

  it('돌려주는 칸에 엔진 꼬리표가 실리고, 썸네일 디렉터 · 수집 꼬리표가 그 뒤에서 덮어쓴다', () => {
    const returned = between('return {', 'index: i');
    const engine = returned.indexOf('...engineMeta');
    const director = returned.indexOf('...takeThumbnailDirectorMeta(');
    const collected = returned.indexOf('...collectedMeta');
    expect(engine).toBeGreaterThanOrEqual(0);
    expect(director).toBeGreaterThan(engine);
    expect(collected).toBeGreaterThan(director);
  });

  it('AI 엔진 분기 6곳이 결과의 엔진 이름을 받고, 없으면 고른 엔진으로 채운다', () => {
    const fromResult = generateOne.split('engineMeta = headingEngineMeta(imageResult.images[0], imageSource)').length - 1;
    expect(fromResult).toBe(5); // nano-banana-pro · openai-image · imagefx · flow · the grouped engines
    expect(generateOne).toContain('engineMeta = headingEngineMeta(gsTabReady, imageSource)'); // batch prefetch
  });

  it('쇼핑 분기는 결과가 말한 값만 싣는다 — 막힌 엔진은 수집 사진을 돌려주므로 고른 엔진으로 채우지 않는다', () => {
    const shopping = between('} else if (isShoppingConnectForCurrentPost()) {', "} else if (imageSource === 'pollinations'");
    expect(shopping).toContain("engineMeta = headingEngineMeta(imageResult.images[0], '')");
    expect(shopping).not.toContain('headingEngineMeta(imageResult.images[0], imageSource)');
  });

  it('실사진을 가져오는 분기(관련 사진 찾기 · 네이버 검색)는 엔진 꼬리표를 붙이지 않는다', () => {
    const collectReady = between('} else if (collectTabReady) {', '} else if (isShoppingConnectForCurrentPost()) {');
    const searchTail = between("} else if (imageSource === 'collect-photos') {", '// 진행률 업데이트');
    expect(collectReady).not.toBe('');
    expect(searchTail).not.toBe('');
    expect(collectReady).not.toContain('engineMeta =');
    expect(searchTail).not.toContain('engineMeta =');
  });

  it('도우미는 엔진 이름과 수집 표시만 옮긴다', () => {
    const helper = between('const headingEngineMeta = (', 'const generateOne = async') || source.slice(
      source.indexOf('const headingEngineMeta = ('),
      source.indexOf('const generateOne = async'),
    );
    expect(helper).toContain("String(image?.provider || fallbackProvider || '').trim()");
    expect(helper).toContain('image?.isCollected === true ? { isCollected: true } : {}');
  });
});

describe('발행 단계 판정 — 꼬리표가 있어야 표시된다', () => {
  it('엔진 이름이 실린 소제목 사진은 AI 표시 대상이다', () => {
    expect(isAiGeneratedImage({ provider: 'openai-image' })).toBe(true);
    expect(isAiGeneratedImage({ provider: 'codex-image' })).toBe(true);
  });

  it('엔진 이름이 없으면(고치기 전 상태) 표시하지 않는다', () => {
    expect(isAiGeneratedImage({})).toBe(false);
  });

  it('수집 표시가 있으면 엔진 이름이 있어도 표시하지 않는다', () => {
    expect(isAiGeneratedImage({ provider: 'openai-image', isCollected: true })).toBe(false);
    expect(isAiGeneratedImage({ provider: 'collected', isCollected: true })).toBe(false);
  });
});
