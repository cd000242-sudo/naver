import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { issueCollectReplacedLine, issueCollectSlotAction, issueCollectSummaryLine } from '../renderer/modules/issueCollectPlacement.js';

/**
 * v2.11.421 — owner 2026-12-02 "왜 하나도 배치가 안 됐지": the collector found clean photos for four slots, every one
 * of those slots already held a picture, and the run ended with "0개 배치".
 * v2.11.422 — owner 2026-12-02 "기존 이미지가 있는 상태에서 수집하거나 생성하면 기존 이미지를 바꾼다는 개념으로":
 * a slot for which photos were found takes them whatever it held; a slot with no clean photo keeps what it has.
 */
describe('칸에 이미 이미지가 있을 때', () => {
  it('비어 있으면 넣는다', () => {
    expect(issueCollectSlotAction([])).toBe('place');
    expect(issueCollectSlotAction(undefined)).toBe('place');
    expect(issueCollectSlotAction(null)).toBe('place');
  });

  it.each([
    ['엔진이 그린 그림', { provider: 'nano-banana-2' }],
    ['엔진 이름이 없는 그림("프롬프트대로 생성"으로 만든 것)', { filePath: 'a.png' }],
    ['전에 수집한 실제 사진', { provider: 'collected', isCollected: true }],
    ['직접 넣은 파일', { provider: 'local' }],
  ])('%s → 새 사진으로 바꾼다', (_name, image) => {
    expect(issueCollectSlotAction([image])).toBe('replace');
  });
});

describe('기록 문구', () => {
  it('바꾼 칸을 따로 말한다', () => {
    expect(issueCollectReplacedLine('소제목 A')).toContain('기존 이미지를 찾은 사진으로 바꿨습니다');
  });

  it('마지막 줄: 배치한 칸 · 그중 바꾼 칸 · 못 찾은 칸 · 저장 장수', () => {
    const line = issueCollectSummaryLine({ placed: 1, replaced: 3, empty: 2, savedToDisk: 5 });
    expect(line).toContain('4칸 배치');
    expect(line).toContain('그중 3칸은 기존 이미지를 바꿈');
    expect(line).toContain('맞는 사진을 못 찾은 칸 2(그대로 둠)');
    expect(line).toContain('5장 저장');
  });

  it('없는 항목은 적지 않는다', () => {
    const line = issueCollectSummaryLine({ placed: 6, replaced: 0, empty: 0, savedToDisk: 12 });
    expect(line).not.toContain('바꿈');
    expect(line).not.toContain('못 찾은');
  });
});

describe('배선(소스)', () => {
  const mode = readFileSync(path.resolve('src/renderer/modules/issueCollectMode.ts'), 'utf8');
  const copy = readFileSync(path.resolve('scripts/copy-static.mjs'), 'utf8');

  it('수집 모드가 칸마다 판단을 묻고, 이미지가 있던 칸은 통째로 바꾼다', () => {
    expect(mode).toContain('issueCollectSlotAction(');
    expect(mode).toContain('ImageManager.replaceImages(heading, entries)');
    expect(mode).not.toContain('UI 배치 생략');
    expect(mode).not.toContain('keep-existing');
  });

  it('바꾼 칸이 있으면 화면은 전체 이미지 목록으로 다시 그린다(다른 칸의 이미지를 지우지 않게)', () => {
    expect(mode).toMatch(/replacedCount > 0[\s\S]{0,160}getAllImages/u);
  });

  it('새 모듈은 수집 모드보다 먼저 묶음에 들어간다', () => {
    const at = copy.indexOf("'issueCollectPlacement.js'");
    expect(at).toBeGreaterThan(0);
    expect(at).toBeLessThan(copy.indexOf("'issueCollectMode.js'"));
  });

  it('수집 모드 파일은 300줄을 넘지 않는다', () => {
    expect(mode.split('\n').length).toBeLessThanOrEqual(300);
  });
});
