import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  issueCollectKeptLine, issueCollectReplacedLine, issueCollectSlotAction, issueCollectSummaryLine,
} from '../renderer/modules/issueCollectPlacement.js';

/**
 * v2.11.421 — owner 2026-12-02 "왜 하나도 배치가 안 됐지": the collector found clean photos for four slots, every one
 * of those slots already held a picture, and the run ended with "0개 배치". A slot that holds a picture an image
 * engine drew now takes the real photo (owner rule: real photos first); a slot that already holds a real photo or
 * one the owner put in is left alone, and the last line says which happened instead of a bare zero.
 */
describe('칸에 이미 이미지가 있을 때', () => {
  it('비어 있으면 넣는다', () => {
    expect(issueCollectSlotAction([])).toBe('place');
    expect(issueCollectSlotAction(undefined)).toBe('place');
  });

  it.each(['nano-banana-2', 'flow', 'codex-image', 'openai-image', 'genspark', 'dropshot', 'gemini-cli-image', 'imagefx', 'ldb-image-ultra'])(
    '엔진(%s)이 그린 그림이면 실제 사진으로 바꾼다', (provider) => {
      expect(issueCollectSlotAction([{ provider, filePath: 'a.png' }])).toBe('replace-ai');
    });

  it.each([
    ['수집한 실제 사진(표시)', { provider: 'nano-banana-2', isCollected: true }],
    ['수집 엔진', { provider: 'collected' }],
    ['썸네일 감독이 실제 사진으로 만든 표지', { provider: 'collected-image-with-text' }],
    ['이전 이슈 수집', { source: 'issue-endgame', provider: '' }],
    ['주소로 수집', { provider: 'x', source: 'url-only-collect' }],
    ['공식 문서 캡처', { provider: 'x', source: 'doc-capture' }],
    ['직접 넣은 파일', { provider: 'local' }],
    ['내 폴더', { provider: 'local-folder' }],
    ['저장해 둔 이미지', { provider: 'saved' }],
    ['네이버 검색 사진', { provider: 'naver' }],
    ['표 · 배너', { provider: 'comparison-table' }],
    ['어디서 왔는지 모르는 이미지', { filePath: 'a.png' }],
  ])('%s → 그대로 둔다', (_name, image) => {
    expect(issueCollectSlotAction([image])).toBe('keep-existing');
  });

  it('맨 앞(대표) 이미지로 판단한다', () => {
    expect(issueCollectSlotAction([{ provider: 'local' }, { provider: 'flow' }])).toBe('keep-existing');
    expect(issueCollectSlotAction([{ provider: 'flow' }, { provider: 'local' }])).toBe('replace-ai');
  });
});

describe('기록 문구', () => {
  it('바꾼 칸 · 그대로 둔 칸을 따로 말한다', () => {
    expect(issueCollectReplacedLine('소제목 A')).toContain('AI 이미지를 실제 사진으로 바꿨습니다');
    expect(issueCollectKeptLine('소제목 A')).toContain('이미 실제 사진');
    expect(issueCollectKeptLine('소제목 A')).not.toContain('UI 배치 생략');
  });

  it('마지막 줄: 넣은 칸 · 바꾼 칸 · 그대로 둔 칸 · 못 찾은 칸 · 저장 장수', () => {
    const line = issueCollectSummaryLine({ placed: 1, replaced: 3, kept: 0, empty: 2, savedToDisk: 5 });
    expect(line).toContain('4칸 배치');
    expect(line).toContain('AI 이미지 3칸을 실제 사진으로 바꿈');
    expect(line).toContain('맞는 사진을 못 찾은 칸 2');
    expect(line).toContain('5장 저장');
  });

  it('전부 이미 실제 사진이면 0이라고만 하지 않고 이유를 말한다', () => {
    const line = issueCollectSummaryLine({ placed: 0, replaced: 0, kept: 4, empty: 2, savedToDisk: 5 });
    expect(line).toContain('0칸 배치');
    expect(line).toContain('이미 실제 사진이 있어 그대로 둔 칸 4');
  });

  it('없는 항목은 적지 않는다', () => {
    const line = issueCollectSummaryLine({ placed: 6, replaced: 0, kept: 0, empty: 0, savedToDisk: 12 });
    expect(line).not.toContain('바꿈');
    expect(line).not.toContain('그대로 둔');
    expect(line).not.toContain('못 찾은');
  });
});

describe('배선(소스)', () => {
  const mode = readFileSync(path.resolve('src/renderer/modules/issueCollectMode.ts'), 'utf8');
  const copy = readFileSync(path.resolve('scripts/copy-static.mjs'), 'utf8');

  it('수집 모드가 칸마다 판단을 묻고, AI 그림은 대표 이미지를 바꾼다', () => {
    expect(mode).toContain('issueCollectSlotAction(');
    expect(mode).toContain('ImageManager?.setImage?.(heading, entry)');
    expect(mode).not.toContain('UI 배치 생략');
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
