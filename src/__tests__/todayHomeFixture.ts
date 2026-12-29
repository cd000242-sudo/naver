import { vi } from 'vitest';
import type { TodayHomeAngle, TodayHomeStory } from '../renderer/modules/todayHomeData.js';

export const todayHomeAngleOf = (over: Partial<TodayHomeAngle> = {}): TodayHomeAngle => ({
  kind: '돈과 값', why: '받을 돈이 덜 알려졌다', titles: ['50억 박동원 보내고 받은 건 5억', '박동원 보상금 셈법'], keyword: '박동원 보상선수 현금 5억', photo: '입단식',
  guide: '[소재]\n박동원이 두산으로 옮겼다\n\n[이 글의 각도]\n- 돈과 값: 받을 돈\n\n[찾아 둔 사실]\n- 보상금은 5억이다\n\n[사진]\n- 첫 사진: 입단식', ...over,
});
export const todayHomeStoryOf = (id: string, over: Partial<TodayHomeStory> = {}): TodayHomeStory => ({
  id, group: '스포츠·게임', field: '스포츠', tier: 0, publishedAt: '2026-12-28T00:00:00Z', signs: ['6곳이 다룸'], words: ['5억'], seen: `${id} 소재`,
  angles: [todayHomeAngleOf(), todayHomeAngleOf({ kind: '다음 일', titles: ['구본혁 트레이드는 없다'], keyword: '구본혁 트레이드설' })], ...over,
});

/** The first screen, as public/index.html names it. */
export const TODAY_HOME_HTML = '<button class="tab-button" data-tab="main"></button><section id="today-home"><h2 id="today-home-title"></h2><p id="today-home-when"></p><button id="today-home-leword"></button><button id="today-home-reload"></button><button id="today-home-calendar-btn">달력 · 메모</button><div id="today-home-board"><nav id="today-home-drawers"></nav><div id="today-home-list"></div></div></section><section id="today-home-calendar" hidden></section>';

/** The controls of the publish tab that the publish run reads, as public/index.html names them. */
export const PUBLISH_TAB_HTML = `
  <button class="tab-button" data-tab="unified"></button>
  <input id="naver-id"><input id="unified-keywords"><input id="shopping-connect-affiliate-link"><input id="batch-link-input"><input id="shopping-connect-manual-title">
  <div id="content-generation-tabs" style="display:none"></div><div id="unified-url-fields-container"><input class="unified-url-input"></div>
  <input type="checkbox" id="keyword-as-title"><input type="checkbox" id="keyword-title-prefix">
  <input type="checkbox" id="fullauto-keyword-as-title"><input type="checkbox" id="fullauto-keyword-title-prefix">
  <textarea id="unified-extra-request"></textarea><input id="unified-generated-title"><textarea id="unified-generated-content"></textarea>
  <textarea id="unified-hook-sentence"></textarea><textarea id="unified-personal-experience"></textarea>
  <input type="hidden" id="unified-content-mode" value="seo"><button class="content-mode-btn" data-mode="homefeed"></button><button class="content-mode-btn" data-mode="seo"></button><button class="content-mode-btn" data-mode="affiliate" disabled></button>
  <select id="unified-article-type" data-user-selected="false"><option value="">고르기</option><option value="sports">스포츠</option><option value="health">건강·의학</option><option value="shopping_review">상품리뷰</option></select>
  <button id="open-category-modal-btn"><span id="selected-category-text">카테고리 선택하기</span></button>
  <div id="selected-categories-display" style="display:none"><span id="selected-category-name"></span></div>
  <div id="real-category-dropdown-container" style="display:none"><select id="real-blog-category-select"><option value="">분석된 카테고리를 선택하세요</option></select></div>
  <select id="image-source-select"><option value="codex-image" selected>Codex 구독 이미지</option><option value="collect-photos">관련 사진 찾기</option><option value="flow">Google Flow</option><option value="local-folder">내 폴더</option></select>
  <input type="checkbox" id="unified-skip-images" checked>
  <input type="hidden" id="unified-publish-mode" value="schedule"><button class="publish-mode-btn" data-mode="publish"></button><button class="publish-mode-btn" data-mode="draft"></button>
  <button id="unified-stop-btn" style="display:none"></button><button id="full-auto-publish-btn"></button>
  <button id="open-login-manage"></button><dialog id="today-home-sheet"></dialog><dialog id="today-home-link"></dialog>`;

export const todayHomeMine = [{ id: '7', name: '야구 이야기' }, { id: '8', name: '일상' }];
export const el = <T extends HTMLElement = HTMLInputElement>(id: string) => document.getElementById(id) as T;
const TODAY_HOME_REAL_NOW = Date.now.bind(Date);
let todayHomeClock = 0;

/** A publish tab with the handlers the real one has. Call in beforeEach. */
export function todayHomeStage(): void {
  localStorage.clear();
  document.body.innerHTML = PUBLISH_TAB_HTML;
  const mode = el('unified-content-mode');
  document.querySelectorAll<HTMLElement>('.content-mode-btn').forEach((button) => button.addEventListener('click', () => {
    mode.value = button.dataset.mode!;
    if (mode.value !== 'affiliate') setTimeout(() => { el<HTMLSelectElement>('unified-article-type').value = ''; }, 100);
  }));
  // As tailUIUtils does it: the shopping mode opens for a review category, a moment after the category changes.
  el('unified-article-type').addEventListener('change', () => setTimeout(() => {
    document.querySelector<HTMLButtonElement>('.content-mode-btn[data-mode="affiliate"]')!.disabled = !['shopping_review', 'sports', 'health'].includes(el('unified-article-type').value);
  }, 100));
  document.querySelectorAll<HTMLElement>('.publish-mode-btn').forEach((button) => button.addEventListener('click', () => { el('unified-publish-mode').value = button.dataset.mode!; }));
  el('full-auto-publish-btn').addEventListener('click', () => { (el('full-auto-publish-btn') as unknown as HTMLButtonElement).disabled = true; });
  (window as any).api = {
    getConfig: async () => ({ savedNaverId: 'someone', imageCollectConsent: { version: 3, agreedAt: '2026-12-01T00:00:00Z' } }),
    fetchBlogCategories: vi.fn(async () => ({ success: true, categories: todayHomeMine })),
  };
  (window as any).syncPublishMode = vi.fn();
  (window as any).toastManager = { success: vi.fn(), error: vi.fn(), warning: vi.fn() };
  (window as any).switchGenerationTab = vi.fn();
  (window as any).getAccountMode = () => 'single';
  (window as any).currentStructuredContent = null;
  (window as any).isContinuousMode = false;
  (window as any).resetAllFields = vi.fn(() => { (window as any).currentStructuredContent = null; });
  window.confirm = vi.fn(() => true);
  // The publish tab is left alone for a few seconds after an article is up. Each test starts well after the one before.
  todayHomeClock += 60_000;
  vi.spyOn(Date, 'now').mockImplementation(() => TODAY_HOME_REAL_NOW() + todayHomeClock);
}
