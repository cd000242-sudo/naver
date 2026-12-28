// src/renderer/modules/todayHomeBlogCategories.ts
// [2026-12-28] The user's own blog categories for the publish window of 「오늘의 홈판」. The publish tab forgets its list on
// every start and needs a button press; here the list is remembered per NAVER id and read again when the window opens.
import { markRealBlogCategoryOption } from '../utils/realBlogCategoryPolicy.js';

export interface TodayHomeBlogCategory { readonly id: string; readonly name: string }

const TODAY_HOME_CATEGORY_KEYS = { lists: 'todayHome.blogCategories', last: 'todayHome.lastBlogCategory' } as const;

/** The list is read from the blog again after this long, so a renamed or removed category does not stay for good. */
const TODAY_HOME_CATEGORY_FRESH_MS = 30 * 60 * 1000;
const todayHomeCategoryReadAt = new Map<string, number>();
export const todayHomeCategoriesFresh = (naverId: string): boolean => Date.now() - (todayHomeCategoryReadAt.get(naverId) ?? 0) < TODAY_HOME_CATEGORY_FRESH_MS;

function todayHomeReadMap(key: string): Record<string, unknown> {
  try {
    const value = JSON.parse(localStorage.getItem(key) || '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch { return {}; }
}
function todayHomeWriteMap(key: string, value: Record<string, unknown>): void {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* only the memory is lost */ }
}

function todayHomeCleanCategories(value: unknown): TodayHomeBlogCategory[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => ({ id: String((item as any)?.id ?? '').trim(), name: String((item as any)?.name ?? '').trim() }))
    .filter((item) => item.name !== '')
    .slice(0, 300);
}

/** The id the publish button will use: what is typed on the publish tab, else the saved one. */
export async function todayHomeNaverId(): Promise<string> {
  const typed = (document.getElementById('naver-id') as HTMLInputElement | null)?.value?.trim();
  if (typed) return typed;
  try { return String((await (window as any).api?.getConfig?.())?.savedNaverId || '').trim(); } catch { return ''; }
}

export function todayHomeSavedCategories(naverId: string): TodayHomeBlogCategory[] {
  return todayHomeCleanCategories(todayHomeReadMap(TODAY_HOME_CATEGORY_KEYS.lists)[naverId]);
}

/** Empty when the blog could not be read. A list we already have is never replaced by nothing. */
export async function todayHomeFetchCategories(naverId: string): Promise<TodayHomeBlogCategory[]> {
  const reply = await (window as any).api?.fetchBlogCategories?.({ naverId });
  const list = reply?.success ? todayHomeCleanCategories(reply.categories) : [];
  if (list.length > 0) {
    todayHomeCategoryReadAt.set(naverId, Date.now());
    todayHomeWriteMap(TODAY_HOME_CATEGORY_KEYS.lists, { ...todayHomeReadMap(TODAY_HOME_CATEGORY_KEYS.lists), [naverId]: list });
  }
  return list;
}

/** People keep one category per topic, so the last choice is remembered for each tab of the board. */
const todayHomeLastKey = (naverId: string, group: string): string => `${naverId}|${group}`;
export function todayHomeLastCategory(naverId: string, group: string): string {
  const value = todayHomeReadMap(TODAY_HOME_CATEGORY_KEYS.last)[todayHomeLastKey(naverId, group)];
  return typeof value === 'string' ? value : '';
}
export function todayHomeRememberCategory(naverId: string, group: string, name: string): void {
  todayHomeWriteMap(TODAY_HOME_CATEGORY_KEYS.last, { ...todayHomeReadMap(TODAY_HOME_CATEGORY_KEYS.last), [todayHomeLastKey(naverId, group)]: name });
}

/** Puts the list and the choice on the publish tab's own control, which is what the publish run reads. */
export function todayHomePutBlogCategory(list: readonly TodayHomeBlogCategory[], name: string): boolean {
  const select = document.getElementById('real-blog-category-select') as HTMLSelectElement | null;
  if (!select) return false;
  if (list.length > 0) {
    while (select.options.length > 1) select.remove(1);
    for (const category of list) {
      const option = document.createElement('option');
      option.value = category.name;
      option.textContent = category.name;
      markRealBlogCategoryOption(option, category.id);
      select.appendChild(option);
    }
    const box = document.getElementById('real-category-dropdown-container');
    if (box) box.style.display = 'block';
  }
  select.value = name;
  if (select.selectedIndex < 0) select.selectedIndex = 0;
  select.dispatchEvent(new Event('change', { bubbles: true }));
  return select.value === name;
}
