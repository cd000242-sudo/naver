// src/renderer/modules/todayHomeApply.ts
// [2026-12-28] 「바로 발행하기」: puts one angle of 「오늘의 홈판」 on the publish tab and, when asked, presses its own button.
// The publish run stays the only publish path: this module fills the controls a person would fill and nothing else.
import { applyLewordPickExtras } from './lewordPickApply.js';
import { applyPublishFlow } from './publishFlowChooser.js';
import { todayHomePutImageEngine } from './todayHomeImages.js';
import { todayHomePutBlogCategory, type TodayHomeBlogCategory } from './todayHomeBlogCategories.js';
import { todayHomeRequest, type TodayHomeAngle, type TodayHomeStory } from './todayHomeData.js';
import { todayHomeClearTitleOptions, todayHomePutTitle } from './todayHomeTitle.js';

export interface TodayHomePick {
  readonly story: TodayHomeStory;
  readonly angle: TodayHomeAngle;
  /** '' = let the app write a title for this angle. */
  readonly title: string;
  readonly blogCategories: readonly TodayHomeBlogCategory[];
  readonly blogCategory: string;
  readonly imageEngine: string;
  readonly publishMode: 'publish' | 'draft';
  /** 「발행 화면에서 손보기」: the keyword box shows the picked title, which is then used as it is (todayHomeTitle.ts). */
  readonly titleInKeyword?: boolean;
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
  todayHomeClearTitleOptions();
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

/** `guide` gets the person's own text and says what the whole box should hold. */
function todayHomeFillRequest(guide: (own: string) => string, topic: string): string {
  const area = todayHomeField<HTMLTextAreaElement>('unified-extra-request');
  const own = todayHomeOwnRequest();
  const select = todayHomeField<HTMLSelectElement>('unified-article-type');
  if (select && select.value && select.dataset.lewordAutoCategory !== select.value) {
    // Chosen for an earlier article. This topic names its own category, so it is handed over as ours to change.
    select.dataset.lewordAutoCategory = select.value;
    select.dataset.lewordPrevCategoryText = '카테고리 선택하기';
  }
  const text = guide(own);
  if (area) {
    // Only the person's own words: they are put back as theirs, or the next LEWORD pick would take them for an old guide.
    const kept = text === own ? own : '';
    if (text === own) delete area.dataset.lewordFilled;
    if (area.value !== kept) { area.value = kept; if (text === own) area.dispatchEvent(new Event('input', { bubbles: true })); }
  }
  const applied = applyLewordPickExtras({ requestText: text === own ? '' : text, field: topic });
  if (area) {
    if (own) area.dataset.todayHomeOwn = own;
    else delete area.dataset.todayHomeOwn;
  }
  return applied.categoryLabel;
}

export interface TodayHomeApplied { readonly keyword: string; readonly field: string; readonly blogCategory: boolean; readonly image: boolean }

const todayHomeSettle = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, TODAY_HOME_MODE_SETTLE_MS); });
async function todayHomeSetWritingMode(name: 'homefeed' | 'seo' | 'affiliate' | 'business'): Promise<void> {
  if (todayHomeField<HTMLInputElement>('unified-content-mode')?.value === name) return;
  document.querySelector<HTMLButtonElement>(`.content-mode-btn[data-mode="${name}"]`)?.click();
  await todayHomeSettle();
}
/** The origin labels this keyword in the exposure tracking, like a pick from the LEWORD board. `shown` = what the box says when it leads with a product name. */
function todayHomeMarkOrigin(keyword: string, shown = ''): void {
  const field = todayHomeField<HTMLInputElement>('unified-keywords');
  if (!field) return;
  field.dataset.keywordOrigin = 'leword';
  field.dataset.keywordOriginValue = keyword;
  field.dataset.keywordOriginText = shown;
}

/** Fills the publish tab. Nothing is started here. */
export async function todayHomeFillPublishTab(pick: TodayHomePick): Promise<TodayHomeApplied> {
  todayHomeClearOldInputs();
  await todayHomeSetWritingMode('homefeed');
  const keyword = todayHomeField<HTMLInputElement>('unified-keywords');
  todayHomeMarkOrigin(pick.angle.keyword);
  if (pick.titleInKeyword && pick.title) todayHomePutTitle(pick.title, pick.angle.keyword);
  else todayHomeSetValue(keyword, pick.angle.keyword);
  const field = todayHomeFillRequest((own) => todayHomeRequest(pick.angle, pick.title, own), pick.story.field);
  const blogCategory = todayHomePutBlogCategory(pick.blogCategories, pick.blogCategory);
  const image = todayHomePutImageEngine(pick.imageEngine);
  document.querySelector<HTMLButtonElement>(`.publish-mode-btn[data-mode="${pick.publishMode}"]`)?.click();
  // The run presses the full-auto button itself, so the screen stays on the owner's default: write, check, publish.
  (window as any).syncPublishMode?.('semi-auto');
  return { keyword: keyword?.value ?? '', field, blogCategory, image };
}

/** 추천 황금키워드: a word people search for, so it is written in the search mode. Pictures and category stay as they were set. */
export async function todayHomeFillWord(word: string, topic: string): Promise<string> {
  todayHomeClearOldInputs();
  await todayHomeSetWritingMode('seo');
  todayHomeMarkOrigin(word);
  todayHomeSetValue(todayHomeField<HTMLInputElement>('unified-keywords'), word);
  todayHomeFillRequest((own) => own, topic);
  (window as any).syncPublishMode?.('semi-auto');
  return word;
}

/** 「손님이 찾는 글감」: one trouble of a customer, written in the shop mode. The category the person chose stays. */
export async function todayHomeFillCustomer(word: string, request: string): Promise<void> {
  const own = todayHomeOwnRequest();
  todayHomeClearOldInputs();
  await todayHomeSetWritingMode('business');
  const keyword = todayHomeField<HTMLInputElement>('unified-keywords');
  for (const mark of ['keywordOrigin', 'keywordOriginValue', 'keywordOriginText']) delete keyword?.dataset[mark];
  todayHomeSetValue(keyword, word);
  const area = todayHomeField<HTMLTextAreaElement>('unified-extra-request');
  if (area) {
    const text = [own, request].filter(Boolean).join('\n\n');
    area.dataset.lewordFilled = text;
    if (own) area.dataset.todayHomeOwn = own;
    else delete area.dataset.todayHomeOwn;
    todayHomeSetValue(area, text);
  }
  (window as any).syncPublishMode?.('semi-auto');
}

const TODAY_HOME_GOODS_FIELD = '상품리뷰';
export interface TodayHomeGoods { readonly keyword: string; readonly name: string; readonly link: string; readonly byName: boolean }
/**
 * 제휴 황금키워드 with the member's own link. The app reads a Naver product page from the link; for a shop whose page it does
 * not open (`byName`) the product name leads the keyword box, and the searched word follows it.
 */
export async function todayHomeFillGoods(goods: TodayHomeGoods): Promise<string> {
  todayHomeClearOldInputs();
  // The shopping mode opens only for a review category, a moment after that category is chosen (tailUIUtils).
  todayHomeFillRequest((own) => own, TODAY_HOME_GOODS_FIELD);
  await todayHomeSettle();
  await todayHomeSetWritingMode('affiliate');
  const same = (text: string): string => text.replace(/\s+/g, '').toLowerCase();
  const text = !goods.byName || !goods.name ? goods.keyword
    : same(goods.name).includes(same(goods.keyword)) ? goods.name : `${goods.name}, ${goods.keyword}`;
  todayHomeMarkOrigin(goods.keyword, text);
  todayHomeSetValue(todayHomeField<HTMLInputElement>('unified-keywords'), text);
  todayHomeSetValue(document.querySelector<HTMLInputElement>('#unified-url-fields-container .unified-url-input'), goods.link);
  todayHomeSetValue(todayHomeField<HTMLInputElement>('shopping-connect-affiliate-link'), goods.link);
  (window as any).syncPublishMode?.('semi-auto');
  return text;
}

/**
 * Opens the publish tab where the filled boxes are. The tab starts on "bring your own article", which hides them, so the
 * writing flow is shown for this article only: the person's own choice of flow is not stored over.
 */
export function todayHomeOpenPublishTab(toKeyword = false, source: 'keyword' | 'url' = 'keyword'): void {
  document.querySelector<HTMLButtonElement>('.tab-button[data-tab="unified"]')?.click();
  applyPublishFlow('app', document, null);
  (window as any).switchGenerationTab?.(source);
  if (!toKeyword) return;
  const box = source === 'url' ? document.querySelector<HTMLElement>('#unified-url-fields-container .unified-url-input') : todayHomeField('unified-keywords');
  box?.scrollIntoView?.({ block: 'center' });
}

/** Presses the publish button of the publish tab. The button locks itself when it takes the press; how the run ends is told by an event. */
export function todayHomeStartPublish(): boolean {
  const button = todayHomeField<HTMLButtonElement>('full-auto-publish-btn');
  if (!button || button.disabled) return false;
  button.click();
  return button.disabled;
}
