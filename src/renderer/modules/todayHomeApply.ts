// src/renderer/modules/todayHomeApply.ts
// [2026-12-28] 「바로 발행하기」: puts one angle of 「오늘의 홈판」 on the publish tab and, when asked, presses its own button.
// The publish run stays the only publish path: this module fills the controls a person would fill and nothing else.
import { applyLewordPickExtras } from './lewordPickApply.js';
import { applyPublishFlow } from './publishFlowChooser.js';
import { todayHomePutImageEngine } from './todayHomeImages.js';
import { todayHomePutBlogCategory, type TodayHomeBlogCategory } from './todayHomeBlogCategories.js';
import { todayHomeRequest, type TodayHomeAngle, type TodayHomeStory } from './todayHomeData.js';

export interface TodayHomePick {
  readonly story: TodayHomeStory;
  readonly angle: TodayHomeAngle;
  /** '' = let the app write a title for this angle. */
  readonly title: string;
  readonly blogCategories: readonly TodayHomeBlogCategory[];
  readonly blogCategory: string;
  readonly imageEngine: string;
  readonly publishMode: 'publish' | 'draft';
}

/** Changing the writing mode redraws the category list 100 ms later (tailUIUtils), so the category is set after that. */
const TODAY_HOME_MODE_SETTLE_MS = 160;

function todayHomeField<T extends HTMLElement>(id: string): T | null {
  return document.getElementById(id) as T | null;
}
function todayHomeSetValue(field: HTMLInputElement | HTMLTextAreaElement | null, value: string): void {
  if (!field || field.value === value) return;
  field.value = value;
  field.dispatchEvent(new Event('input', { bubbles: true }));
}

/** Leftovers of an earlier article decide what the run writes about: an address wins over a keyword, a shop link turns it into a shopping post. */
function todayHomeClearOldInputs(): void {
  document.querySelectorAll<HTMLInputElement>('#unified-url-fields-container .unified-url-input').forEach((field) => todayHomeSetValue(field, ''));
  for (const id of ['shopping-connect-affiliate-link', 'batch-link-input', 'shopping-connect-manual-title', 'unified-title']) {
    todayHomeSetValue(todayHomeField<HTMLInputElement>(id), '');
  }
  for (const id of ['fullauto-keyword-as-title', 'fullauto-keyword-title-prefix']) {
    const box = todayHomeField<HTMLInputElement>(id);
    if (box?.checked) { box.checked = false; box.dispatchEvent(new Event('change', { bubbles: true })); }
  }
}

/** Two block headings, or the title block, make it a writing guide: ours after an edit, or one pasted for another topic. */
const TODAY_HOME_GUIDE_HEAD = /^\[[^\]\n]{1,20}\][ \t]*$/gm;
function todayHomeIsGuide(text: string): boolean {
  const heads = text.match(TODAY_HOME_GUIDE_HEAD) ?? [];
  return heads.length >= 2 || heads.some((head) => head.trim() === '[제목]' || head.trim() === '[소재]');
}

/** What the person wrote in the request box themselves. It goes in front of the guide; an earlier guide does not. */
export function todayHomeOwnRequest(): string {
  const area = todayHomeField<HTMLTextAreaElement>('unified-extra-request');
  const text = area?.value.trim() || '';
  if (!todayHomeIsGuide(text)) return text;
  const own = area?.dataset.todayHomeOwn || '';
  return own && text.startsWith(own) ? own : '';
}

function todayHomeFillRequest(pick: TodayHomePick): string {
  const area = todayHomeField<HTMLTextAreaElement>('unified-extra-request');
  const own = todayHomeOwnRequest();
  const select = todayHomeField<HTMLSelectElement>('unified-article-type');
  if (select && select.value && select.dataset.lewordAutoCategory !== select.value) {
    // Chosen for an earlier article. This topic names its own category, so it is handed over as ours to change.
    select.dataset.lewordAutoCategory = select.value;
    select.dataset.lewordPrevCategoryText = '카테고리 선택하기';
  }
  if (area) area.value = '';
  const applied = applyLewordPickExtras({ requestText: todayHomeRequest(pick.angle, pick.title, own), field: pick.story.field });
  if (area) {
    if (own) area.dataset.todayHomeOwn = own;
    else delete area.dataset.todayHomeOwn;
  }
  return applied.categoryLabel;
}

export interface TodayHomeApplied { readonly keyword: string; readonly field: string; readonly blogCategory: boolean; readonly image: boolean }

/** Fills the publish tab. Nothing is started here. */
export async function todayHomeFillPublishTab(pick: TodayHomePick): Promise<TodayHomeApplied> {
  todayHomeClearOldInputs();
  const mode = todayHomeField<HTMLInputElement>('unified-content-mode');
  if (mode?.value !== 'homefeed') {
    document.querySelector<HTMLButtonElement>('.content-mode-btn[data-mode="homefeed"]')?.click();
    await new Promise<void>((resolve) => { setTimeout(resolve, TODAY_HOME_MODE_SETTLE_MS); });
  }
  const keyword = todayHomeField<HTMLInputElement>('unified-keywords');
  if (keyword) {
    // The origin labels this keyword in the exposure tracking, like a pick from the LEWORD board.
    keyword.dataset.keywordOrigin = 'leword';
    keyword.dataset.keywordOriginValue = pick.angle.keyword;
    todayHomeSetValue(keyword, pick.angle.keyword);
  }
  const field = todayHomeFillRequest(pick);
  const blogCategory = todayHomePutBlogCategory(pick.blogCategories, pick.blogCategory);
  const image = todayHomePutImageEngine(pick.imageEngine);
  document.querySelector<HTMLButtonElement>(`.publish-mode-btn[data-mode="${pick.publishMode}"]`)?.click();
  // The run presses the full-auto button itself, so the screen stays on the owner's default: write, check, publish.
  (window as any).syncPublishMode?.('semi-auto');
  return { keyword: keyword?.value ?? '', field, blogCategory, image };
}

/**
 * Opens the publish tab where the filled boxes are. The tab starts on "bring your own article", which hides them, so the
 * writing flow is shown for this article only: the person's own choice of flow is not stored over.
 */
export function todayHomeOpenPublishTab(toKeyword = false): void {
  document.querySelector<HTMLButtonElement>('.tab-button[data-tab="unified"]')?.click();
  applyPublishFlow('app', document, null);
  (window as any).switchGenerationTab?.('keyword');
  if (toKeyword) todayHomeField('unified-keywords')?.scrollIntoView?.({ block: 'center' });
}

/** Presses the publish button of the publish tab. The button locks itself when it takes the press; how the run ends is told by an event. */
export function todayHomeStartPublish(): boolean {
  const button = todayHomeField<HTMLButtonElement>('full-auto-publish-btn');
  if (!button || button.disabled) return false;
  button.click();
  return button.disabled;
}
