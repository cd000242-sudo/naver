import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  IMAGE_ONLY_RESET_BUTTON_ID, imageOnlyResetConfirmText, imageOnlyResetRun, imageSlotPutGenerated,
} from '../renderer/modules/imageOnlyReset.js';

/**
 * v2.11.422 — owner 2026-12-02: "이미지만 초기화시킬 수 있게 해 주고, 기존 이미지가 있는 상태에서 수집하거나
 * 생성하면 기존 이미지를 바꾼다는 개념으로 해 줘." The existing resets also drop the article; this one keeps it.
 */
const deps = (over: Partial<Parameters<typeof imageOnlyResetRun>[0]> = {}) => ({
  count: vi.fn(() => 7), confirm: vi.fn(() => true), clear: vi.fn(() => 7), refresh: vi.fn(), log: vi.fn(), ...over,
});

describe('이미지만 초기화', () => {
  it('물어본 뒤 비우고, 화면을 다시 그리고, 몇 장 비웠는지 적는다', () => {
    const d = deps();
    expect(imageOnlyResetRun(d)).toBe(7);
    expect(d.confirm).toHaveBeenCalledWith(imageOnlyResetConfirmText(7));
    expect(d.clear).toHaveBeenCalledTimes(1);
    expect(d.refresh).toHaveBeenCalledTimes(1);
    expect(d.log.mock.calls.flat().join('\n')).toContain('이미지 7장을 비웠습니다');
  });

  it('묻는 말에 글은 그대로 두고 파일은 남는다고 적혀 있다', () => {
    const text = imageOnlyResetConfirmText(3);
    expect(text).toContain('이미지 3장');
    expect(text).toContain('글과 소제목은 그대로');
    expect(text).toContain('파일은 폴더에 그대로');
  });

  it('취소하면 아무것도 하지 않는다', () => {
    const d = deps({ confirm: vi.fn(() => false) });
    expect(imageOnlyResetRun(d)).toBe(0);
    expect(d.clear).not.toHaveBeenCalled();
    expect(d.refresh).not.toHaveBeenCalled();
  });

  it('비울 이미지가 없으면 묻지 않고 알려만 준다', () => {
    const d = deps({ count: vi.fn(() => 0) });
    expect(imageOnlyResetRun(d)).toBe(0);
    expect(d.confirm).not.toHaveBeenCalled();
    expect(d.clear).not.toHaveBeenCalled();
    expect(d.log.mock.calls.flat().join('\n')).toContain('비울 이미지가 없습니다');
  });

  it('화면 다시 그리기가 실패해도 비운 결과는 그대로 알린다', () => {
    const d = deps({ refresh: vi.fn(() => { throw new Error('grid not mounted'); }) });
    expect(imageOnlyResetRun(d)).toBe(7);
    expect(d.log.mock.calls.flat().join('\n')).toContain('이미지 7장을 비웠습니다');
  });
});

describe('생성 · 수집한 한 장은 그 칸의 기존 이미지를 바꾼다', () => {
  it('보관 객체에 통째 바꾸기가 있으면 그것으로 한 장만 남긴다', () => {
    const manager = { replaceImages: vi.fn(), setImage: vi.fn(), addImage: vi.fn() };
    imageSlotPutGenerated(manager, '소제목 A', { filePath: 'new.png' });
    expect(manager.replaceImages).toHaveBeenCalledWith('소제목 A', [{ filePath: 'new.png' }]);
    expect(manager.setImage).not.toHaveBeenCalled();
    expect(manager.addImage).not.toHaveBeenCalled();
  });

  it('옛 보관 객체면 대표 이미지 바꾸기로 내려간다', () => {
    const manager = { setImage: vi.fn(), addImage: vi.fn() };
    imageSlotPutGenerated(manager, '소제목 A', { filePath: 'new.png' });
    expect(manager.setImage).toHaveBeenCalledTimes(1);
    expect(manager.addImage).not.toHaveBeenCalled();
  });
});

describe('배선(소스)', () => {
  const read = (rel: string) => readFileSync(path.resolve(rel), 'utf8');
  const core = read('src/renderer/modules/imageManagerCore.ts');
  const gen = read('src/renderer/modules/headingImageGen.ts');
  const copy = read('scripts/copy-static.mjs');
  const html = read('public/index.html');

  it('화면에 버튼이 있고 이름이 짧다', () => {
    expect(html).toContain(`id="${IMAGE_ONLY_RESET_BUTTON_ID}"`);
    expect(html).toContain('이미지만 초기화');
  });

  it('이미지만 비우기는 글과 소제목을 건드리지 않는다', () => {
    const body = core.slice(core.indexOf('clearImagesOnly(): number {'), core.indexOf('clearImagesOnly(): number {') + 900);
    expect(body).toContain('this.imageMap.clear()');
    expect(body).not.toContain('currentStructuredContent');
    expect(body).not.toContain('this.headings = []');
    expect(body).toContain("pushImageHistorySnapshot('ImageManager.clearImagesOnly')");
  });

  it('통째 바꾸기는 빈 목록이면 칸을 비우고 "건너뜀" 표시를 남기지 않는다', () => {
    const body = core.slice(core.indexOf('replaceImages(headingTitle: string, images: any[]): void {'), core.indexOf('clearImagesOnly(): number {'));
    expect(body).toContain('this.unsetHeadings.delete(titleKey)');
    expect(body).toContain('else this.imageMap.delete(titleKey)');
    expect(body).not.toContain('this.unsetHeadings.add(');
  });

  it('"프롬프트대로 이미지 생성하기"와 주소 수집이 칸을 통째로 바꾼다', () => {
    expect(gen).toContain('imageSlotPutGenerated(ImageManager, heading.title, {');
    expect(gen).toMatch(/imageSlotPutGenerated\(ImageManager, heading, \{[\s\S]{0,500}source: 'url-only-collect'/u);
    expect(gen).not.toMatch(/ImageManager\.addImage\(heading, \{[\s\S]{0,500}source: 'url-only-collect'/u);
  });

  it('새 모듈은 이미지 화면 모듈보다 먼저 묶음에 들어간다', () => {
    const at = copy.indexOf("'imageOnlyReset.js'");
    expect(at).toBeGreaterThan(0);
    expect(at).toBeLessThan(copy.indexOf("'headingImageGen.js'"));
  });
});
