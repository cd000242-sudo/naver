// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHeadingImageCaption } from '../renderer/modules/headingImageCaption.js';
import { ImageManager } from '../renderer/modules/imageManagerCore.js';
import { getStableImageKey, IMAGE_CAPTION_MAX_LENGTH } from '../renderer/utils/imageHelpers.js';
import { autosaveContent, createBackup, loadAutosavedContent, BACKUP_KEY_PREFIX } from '../renderer/utils/errorAndAutosave.js';
import { issueCollectMissingRequired } from '../renderer/modules/issueCollectPlacement.js';

beforeEach(() => {
  document.body.innerHTML = '<div class="prompt-item"><div class="generated-images-container"><div class="generated-image"></div><div class="images-grid"></div></div></div>';
  localStorage.clear();
  vi.stubGlobal('getStableImageKey', getStableImageKey);
  vi.stubGlobal('IMAGE_CAPTION_MAX_LENGTH', IMAGE_CAPTION_MAX_LENGTH);
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); document.body.replaceChildren(); });

function setup(images = [{ heading: '본문', url: 'https://img.test/a.jpg', caption: '첫 사진' }, { heading: '본문', url: 'https://img.test/b.jpg', caption: '둘째 사진' }] as any[]) {
  const manager = Object.assign(Object.create(ImageManager), {
    imageMap: new Map([['본문', images]]), headings: ['본문'],
    resolveHeadingKey: (title: string) => title,
    syncGeneratedImagesArray: vi.fn(),
  });
  (window as any).imageManagementGeneratedImages = images.map(image => ({ ...image }));
  const card = document.querySelector<HTMLElement>('.prompt-item')!;
  const render = (index = 0) => renderHeadingImageCaption(card, '본문', manager.getImages('본문')[index], manager);
  const input = () => card.querySelector<HTMLInputElement>('.heading-image-source-caption-input')!;
  return { manager, card, render, input };
}

describe('heading card photo source', () => {
  it('saves on input to only the selected image, preserving focus and the original array', () => {
    const c = setup(); const original = c.manager.imageMap.get('본문'); c.render(1);
    c.input().focus(); c.input().value = '사진 제공: 작가'; c.input().dispatchEvent(new Event('input', { bubbles: true }));
    expect(c.manager.getImages('본문').map((image: any) => image.caption)).toEqual(['첫 사진', '사진 제공: 작가']);
    expect(original[1].caption).toBe('둘째 사진');
    expect(document.activeElement).toBe(c.input());
    expect((window as any).imageManagementGeneratedImages[1]).toMatchObject({ caption: '사진 제공: 작가', captionTouched: true });
  });
  it('loads each selected photo, keeps the same field on rerender and isolates a replacement photo', () => {
    const c = setup(); c.render(); const input = c.input(); c.render(1);
    expect(c.input()).toBe(input); expect(input.value).toBe('둘째 사진');
    input.value = '새 출처'; input.dispatchEvent(new Event('input')); c.render(); expect(input.value).toBe('첫 사진');
    c.manager.imageMap.set('본문', [{ heading: '본문', url: 'https://img.test/new.jpg' }]); c.render(); expect(input.value).toBe('');
  });
  it('prefills collected sources and preserves explicit clearing across rerender and JSON restoration', () => {
    const c = setup([{ heading: '본문', url: 'https://images.test/a.jpg', sourceUrl: 'https://www.publisher.test/article', isCollected: true }]);
    c.render(); expect(c.input().value).toBe('publisher.test');
    c.input().value = ''; c.input().dispatchEvent(new Event('input'));
    const restored = JSON.parse(JSON.stringify(c.manager.getAllImages())); c.manager.imageMap.set('본문', restored); c.render();
    expect(c.input().value).toBe(''); expect(restored[0]).toMatchObject({ caption: '', captionTouched: true });
  });
  it('hides the field for a removed image and rejects stale edits instead of updating a replacement', () => {
    const c = setup(); c.render(); c.manager.imageMap.set('본문', [{ heading: '본문', url: 'https://img.test/new.jpg', caption: '새 사진' }]);
    c.input().value = '옛 사진'; c.input().dispatchEvent(new Event('input'));
    expect(c.manager.getImages('본문')[0].caption).toBe('새 사진'); expect(c.card.textContent).toContain('다시 선택');
    renderHeadingImageCaption(c.card, '본문', null, c.manager); expect(c.input().closest<HTMLElement>('.heading-image-source-caption')!.hidden).toBe(true);
  });
  it('treats source text as text, caps length, and prevents form submission by Enter', () => {
    const c = setup(); c.render(); c.input().value = '<img src=x onerror=alert(1)>' + '가'.repeat(250);
    c.input().dispatchEvent(new Event('input')); expect(c.manager.getImages('본문')[0].caption.length).toBe(200);
    c.input().dispatchEvent(new Event('change')); expect(c.input().value.length).toBe(200); expect(c.card.querySelector('img')).toBeNull();
    const key = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true, bubbles: true }); c.input().dispatchEvent(key); expect(key.defaultPrevented).toBe(true);
  });
  it('reports save failure without leaking internal errors', () => {
    const c = setup(); c.render(); c.manager.setImageCaption = () => { throw new Error('private credential'); };
    c.input().value = '출처'; c.input().dispatchEvent(new Event('input')); expect(c.card.textContent).toContain('저장하지 못'); expect(c.card.textContent).not.toContain('private credential');
  });
  it('keeps typing and clicking inside the caption field from selecting the photo card', () => {
    const c = setup(); c.render(); const bubbled = vi.fn();
    for (const type of ['click', 'mousedown', 'keydown']) {
      c.card.addEventListener(type, bubbled);
      c.input().dispatchEvent(type === 'keydown' ? new KeyboardEvent(type, { key: 'a', bubbles: true }) : new MouseEvent(type, { bubbles: true }));
    }
    expect(bubbled).not.toHaveBeenCalled();
  });
  it('handles a missing container and a failed source prefill without inventing saved text', () => {
    const c = setup([{ heading: '본문', url: 'https://images.test/a.jpg', isCollected: true }]);
    c.manager.setImageCaptionPrefill = () => { throw new Error('private filesystem error'); };
    c.render(); expect(c.input().value).toBe(''); expect(c.card.textContent).toContain('직접 입력');
    expect(c.card.textContent).not.toContain('private filesystem');
    renderHeadingImageCaption(document.createElement('div'), '본문', null, c.manager);
  });
  it('keeps source metadata in slim autosave and scheduled backups', () => {
    const image = { heading: '본문', filePath: 'C:/photo.jpg', provider: 'local', caption: '작가 제공', captionTouched: true, verifiedRoles: ['primary-material'], evidenceLevel: 'direct', previewDataUrl: 'x'.repeat(4 * 1024 * 1024) };
    const structuredContent = { selectedTitle: '제목', bodyPlain: '원고', headings: [{ title: '본문', content: '내용' }] };
    autosaveContent({ timestamp: 1, mode: 'semi-auto', structuredContent, generatedImages: [image] } as any);
    expect(loadAutosavedContent()?.generatedImages?.[0]).toMatchObject({ caption: '작가 제공', captionTouched: true });
    (window as any).currentStructuredContent = structuredContent; (window as any).imageManagementGeneratedImages = [image]; createBackup();
    const key = Object.keys(localStorage).find(key => key.startsWith(BACKUP_KEY_PREFIX))!;
    expect(JSON.parse(localStorage.getItem(key)!).generatedImages[0]).toMatchObject({ caption: '작가 제공', captionTouched: true });
    const coverage = { requirements: [{ heading: '본문', roles: ['primary-material'] }] };
    for (const restored of [loadAutosavedContent(), JSON.parse(localStorage.getItem(key)!)]) {
      expect(issueCollectMissingRequired(coverage, () => restored!.generatedImages)).toBe(0);
    }
  });
});
