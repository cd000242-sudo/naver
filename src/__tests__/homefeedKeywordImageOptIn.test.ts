// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  collectKeywordHomefeedPhotos, injectAutoCollectCheckboxUI, shouldRunAutoImageSearch,
} from '../renderer/utils/semiAutoImageSearch.js';

vi.mock('../renderer/utils/shoppingConnectUtils.js', () => ({
  isShoppingConnectModeActive: () => document.querySelector<HTMLInputElement>('#unified-content-mode')?.value === 'affiliate',
}));

const getBox = () => document.querySelector<HTMLInputElement>('#semi-auto-collect-images-on-generate')!;
const mode = () => document.querySelector<HTMLInputElement>('#unified-content-mode')!;
const setMode = (name: string) => { mode().value = name; mode().dispatchEvent(new Event('change')); };
const article = { selectedTitle: '우승 뒤 첫 인터뷰', headings: [{ title: '선수단의 반응' }] };
const run = vi.fn(async () => 2);
const log = vi.fn();
const hide = vi.fn();
const start = (extra = {}) => collectKeywordHomefeedPhotos({
  content: article, keyword: '  대표팀  ', contentMode: 'homefeed', analyzed: true, ...extra,
}, { run, log, hide });

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  document.body.innerHTML = `
    <input id="unified-content-mode" type="hidden" value="homefeed">
    <input type="checkbox" id="unified-skip-images">
    <button id="ai-auto-collect-save-btn">사진 수집</button>
    <div id="tab-content-keyword"><button id="generate-manual-btn">생성</button></div>
    <div id="tab-content-url"><button id="generate-from-url-btn">주소로 생성</button></div>
    <div id="prompts-container"><div class="prompt-item" data-heading-title="우승 뒤 첫 인터뷰"></div>
    <div class="prompt-item" data-heading-title="선수단의 반응"></div></div>`;
  Object.assign(window, { currentStructuredContent: article, _contentGenerationCancelled: false });
  injectAutoCollectCheckboxUI();
});

describe('글 생성 뒤 사진 자동 배치', () => {
  it('필드 입력이 정규화해 교체한 원고를 즉시 고정하고 소제목 분석 후에도 같은 참조를 사용한다', async () => {
    const source = readFileSync('src/renderer/modules/contentGeneration.ts', 'utf8');
    const flow = source.slice(source.indexOf('export async function generateContentFromKeywords('));
    expect(flow).toMatch(/fillSemiAutoFields\(structuredContent\);\s*const keywordPhotoDraft = \(window as any\).currentStructuredContent;/);
    expect(flow).toContain('content: keywordPhotoDraft, keyword: searchQuery');
    getBox().click();
    const normalized = { ...article, bodyPlain: '정규화한 본문' };
    Object.assign(window, { currentStructuredContent: normalized });
    await start({ content: normalized });
    expect(run).toHaveBeenCalledOnce();
    Object.assign(window, { currentStructuredContent: { ...normalized } });
    await start({ content: normalized });
    expect(run).toHaveBeenCalledOnce();
  });
  it('글 생성 버튼 바로 앞에 한 번만 표시하고 처음에는 수집하지 않는다', async () => {
    injectAutoCollectCheckboxUI();
    expect(document.querySelectorAll('#semi-auto-collect-images-on-generate')).toHaveLength(1);
    expect(document.querySelector('#generate-manual-btn')?.previousElementSibling?.contains(getBox())).toBe(true);
    expect(getBox().checked).toBe(false);
    await start();
    expect(run).not.toHaveBeenCalled();
  });
  // [owner 2026-12-31] The box had been tied to homefeed, so it was gone on the mode the app starts with (SEO).
  it.each(['seo', 'homefeed', 'mate', 'custom', 'business'])('%s 모드에서도 칸이 보인다', name => {
    setMode(name);
    expect(getBox().parentElement?.style.display).toBe('flex');
  });
  it('선택을 기억하고 쇼핑 커넥트에서만 감춘다', async () => {
    getBox().click();
    getBox().parentElement!.remove();
    injectAutoCollectCheckboxUI();
    expect(getBox().checked).toBe(true);
    setMode('affiliate');
    expect(getBox().parentElement?.style.display).toBe('none');
    setMode('seo');
    expect(getBox().parentElement?.style.display).toBe('flex');
    expect(getBox().checked).toBe(true);
  });
  it('업체 홍보는 따로 기억한다 — 다른 글에서 켜 두어도 남의 사진이 섞이지 않게 꺼진 채 시작한다', async () => {
    getBox().click();
    setMode('business');
    expect(getBox().checked).toBe(false);
    await start({ contentMode: 'business' });
    expect(run).not.toHaveBeenCalled();
    getBox().click();
    await start({ contentMode: 'business' });
    expect(run).toHaveBeenCalledOnce();
    getBox().click();
    setMode('homefeed');
    expect(getBox().checked).toBe(true);
  });
  it.each(['seo', 'mate', 'custom'])('%s 글도 켜 두면 사진까지 이어서 채운다', async name => {
    setMode(name);
    getBox().click();
    await start({ contentMode: name });
    expect(run).toHaveBeenCalledOnce();
  });
  it('주소로 생성 버튼 앞에도 같은 칸이 있고 어느 쪽을 눌러도 둘이 같이 바뀐다', async () => {
    const urlBox = () => document.querySelector<HTMLInputElement>('#semi-auto-collect-images-on-generate-url')!;
    injectAutoCollectCheckboxUI();
    expect(document.querySelectorAll('#semi-auto-collect-images-on-generate-url')).toHaveLength(1);
    expect(document.querySelector('#generate-from-url-btn')?.previousElementSibling?.contains(urlBox())).toBe(true);
    urlBox().click();
    expect(getBox().checked).toBe(true);
    await start({ keyword: '우승 뒤 첫 인터뷰' });
    expect(run).toHaveBeenCalledOnce();
    getBox().click();
    expect(urlBox().checked).toBe(false);
    setMode('seo');
    expect(urlBox().parentElement?.style.display).toBe('flex');
    setMode('affiliate');
    expect(urlBox().parentElement?.style.display).toBe('none');
  });
  it('주소로 만든 글도 완성된 원고를 고정해 같은 수집으로 넘긴다', () => {
    const source = readFileSync('src/renderer/modules/contentGeneration.ts', 'utf8');
    const flow = source.slice(source.indexOf('export async function generateContentFromUrl('), source.indexOf('export async function normalizeKeywordsForGeneration('));
    expect(flow).toMatch(/fillSemiAutoFields\(structuredContent\);\s*const urlPhotoDraft = \(window as any\)\.currentStructuredContent;/);
    // An address is not a search word: without a typed keyword the finished title is used, as the image tab button does.
    expect(flow).toContain('content: urlPhotoDraft, keyword: coreKeyword || structuredContent.selectedTitle');
    // Refilling the fields after minutes of collecting would throw away what the owner typed meanwhile.
    const renderer = readFileSync('src/renderer/renderer.ts', 'utf8');
    const click = renderer.slice(renderer.indexOf("generateFromUrlBtn.addEventListener('click'"), renderer.indexOf("generateFromUrlBtn.textContent = '🔄 URL로 AI 글 생성하기'"));
    expect(click).not.toMatch(/^\s*fillSemiAutoFields\(/m);
  });
  it('원래 검색어와 완성된 제목을 전달하고 URL 경로의 기존 수집은 켜지지 않는다', async () => {
    getBox().click();
    expect(shouldRunAutoImageSearch(false)).toBe(false);
    await start();
    expect(hide).toHaveBeenCalledOnce();
    expect(run).toHaveBeenCalledExactlyOnceWith(article.selectedTitle, log, {
      onlyEmptyHeadings: true, mainKeyword: '대표팀', isCurrentDraft: expect.any(Function), direct: true,
    });
    const guard = (run.mock.calls[0] as unknown as [string, unknown, { isCurrentDraft: () => boolean }])[2].isCurrentDraft;
    expect(guard()).toBe(true);
    Object.assign(window, { currentStructuredContent: { ...article } });
    expect(guard()).toBe(false);
  });
  it.each([{ suppressModal: true }, { contentMode: 'affiliate' }, { analyzed: false }, { keyword: '  ' }])(
    '자동화, 쇼핑 글, 분석 실패, 검색어 없음에서는 수집하지 않는다 %o', async extra => {
      getBox().click();
      await start(extra);
      expect(run).not.toHaveBeenCalled();
      expect(hide).not.toHaveBeenCalled();
    });
  it('원고 변경, 취소, 이미지 건너뛰기, 제휴 모드에서는 수집하지 않는다', async () => {
    getBox().click();
    Object.assign(window, { currentStructuredContent: {} });
    await start();
    Object.assign(window, { currentStructuredContent: article, _contentGenerationCancelled: true });
    await start();
    Object.assign(window, { _contentGenerationCancelled: false });
    const skip = document.querySelector<HTMLInputElement>('#unified-skip-images')!;
    skip.checked = true;
    await start();
    skip.checked = false;
    mode().value = 'affiliate';
    await start();
    expect(run).not.toHaveBeenCalled();
  });
  it('수집 중 중복 요청을 막고 오류 후 수동 수집 버튼을 복구한다', async () => {
    getBox().click();
    const manual = document.querySelector<HTMLButtonElement>('#ai-auto-collect-save-btn')!;
    run.mockImplementationOnce(async () => {
      expect(manual.disabled).toBe(true);
      await start();
      throw new Error('network');
    });
    await expect(start()).rejects.toThrow('network');
    expect(run).toHaveBeenCalledOnce();
    expect(manual.disabled).toBe(false);
    manual.disabled = true;
    await start();
    expect(run).toHaveBeenCalledOnce();
    expect(manual.disabled).toBe(true);
  });
  it('소제목이 바뀌면 다른 원고의 사진을 수집하지 않는다', async () => {
    getBox().click();
    document.querySelectorAll<HTMLElement>('.prompt-item')[1].dataset.headingTitle = '다른 소제목';
    await start();
    expect(run).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledOnce();
  });
});
