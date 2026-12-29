// src/renderer/modules/todayHomeSheet.ts
// [2026-12-28] The publish window of 「오늘의 홈판」: keeps the choices, then hands them to todayHomeApply.
import { collectEngineAllowPick, COLLECT_ENGINE_VALUE } from './imageCollectEngineConsent.js';
import {
  todayHomeCategoriesFresh, todayHomeFetchCategories, todayHomeLastCategory, todayHomeNaverId, todayHomeRememberCategory, todayHomeSavedCategories,
} from './todayHomeBlogCategories.js';
import { todayHomeFillPublishTab, todayHomeOpenPublishTab, todayHomeOwnRequest, todayHomeStartPublish } from './todayHomeApply.js';
import { todayHomeIsCollect, todayHomeLastImage, todayHomeRememberImage } from './todayHomeImages.js';
import { todayHomeAskLeftovers, todayHomeBlocked, todayHomeBusy, todayHomeWhenPublished } from './todayHomeRun.js';
import { imgSyncEnginePickedByUser } from '../../runtime/imageSettingsSync.js';
import { todayHomeSheetHtml, type TodayHomeEngineOption, type TodayHomeSheetState } from './todayHomeSheetView.js';
import type { TodayHomeAngle, TodayHomeStory } from './todayHomeData.js';

let todayHomeSheetState: TodayHomeSheetState | null = null;
let todayHomeSheetDone: (story: TodayHomeStory, angle: TodayHomeAngle) => void = () => undefined;

const todayHomeSheetRoot = (): HTMLDialogElement | null => document.getElementById('today-home-sheet') as HTMLDialogElement | null;

/** The engines of the image tab, so a new engine shows up here by itself. A folder of photos is not something to draw with. */
function todayHomeEngines(): TodayHomeEngineOption[] {
  const select = document.getElementById('image-source-select') as HTMLSelectElement | null;
  return Array.from(select?.options ?? [])
    .filter((option) => option.value && !todayHomeIsCollect(option.value) && option.value !== 'local-folder')
    .map((option) => ({ value: option.value, label: (option.textContent || option.value).trim() }));
}

function todayHomeSheetPaint(next: Partial<TodayHomeSheetState> = {}): void {
  const root = todayHomeSheetRoot();
  if (!root || !todayHomeSheetState) return;
  todayHomeSheetState = { ...todayHomeSheetState, ...next };
  const wasOpen = root.querySelector('details')?.open === true;
  const top = root.querySelector('.today-home-sheet-body')?.scrollTop ?? 0;
  root.innerHTML = todayHomeSheetHtml(todayHomeSheetState);
  const details = root.querySelector('details');
  if (details) details.open = wasOpen;
  const body = root.querySelector('.today-home-sheet-body');
  if (body) body.scrollTop = top;
}

function todayHomeSheetShow(): void {
  const root = todayHomeSheetRoot();
  if (!root || root.open) return;
  if (typeof root.showModal === 'function') root.showModal();
  else root.setAttribute('open', '');
}
function todayHomeSheetHide(): void {
  const root = todayHomeSheetRoot();
  if (root?.open) root.close();
}

async function todayHomeLoadCategories(force: boolean): Promise<void> {
  const naverId = await todayHomeNaverId();
  if (!todayHomeSheetState) return;
  const { story } = todayHomeSheetState;
  const saved = naverId ? todayHomeSavedCategories(naverId) : [];
  const last = naverId ? todayHomeLastCategory(naverId, story.group) : '';
  const keep = (list: readonly { name: string }[], name: string): string => (list.some((item) => item.name === name) ? name : '');
  todayHomeSheetPaint({ naverId, categories: saved, category: keep(saved, todayHomeSheetState.category || last), loading: !!naverId && (force || saved.length === 0), categoryNote: '' });
  if (!naverId || (!force && saved.length > 0 && todayHomeCategoriesFresh(naverId))) return;
  let list: Awaited<ReturnType<typeof todayHomeFetchCategories>> = [];
  try { list = await todayHomeFetchCategories(naverId); } catch (error) { console.warn('[TodayHome] 카테고리 불러오기 실패:', (error as Error)?.message); }
  if (!todayHomeSheetState || todayHomeSheetState.naverId !== naverId) return;
  // The remembered list was checked in the background: the window is left alone when it was right, or could not be checked.
  if (!todayHomeSheetState.loading && (list.length === 0 || JSON.stringify(list) === JSON.stringify(todayHomeSheetState.categories))) return;
  const shown = list.length > 0 ? list : todayHomeSheetState.categories;
  const wanted = todayHomeSheetState.category || last;
  const category = keep(shown, wanted);
  const failed = shown.length > 0 ? '카테고리를 새로 불러오지 못해 전에 받아 둔 목록입니다.' : '카테고리를 불러오지 못했습니다. 이대로 발행하면 블로그의 기본 카테고리에 올라갑니다.';
  const gone = wanted && !category ? `「${wanted}」 카테고리가 블로그에 없습니다. 다시 골라 주세요.` : '';
  todayHomeSheetPaint({ loading: false, categories: shown, category, categoryNote: list.length > 0 ? gone : failed });
}

async function todayHomePickImage(collect: boolean): Promise<void> {
  if (!todayHomeSheetState) return;
  if (!collect) { todayHomeSheetPaint({ collect: false }); return; }
  // The copyright notice is an ordinary overlay and would open behind this window, so the window steps aside for it.
  todayHomeSheetHide();
  const agreed = await collectEngineAllowPick(COLLECT_ENGINE_VALUE);
  todayHomeSheetPaint({ collect: agreed });
  todayHomeSheetShow();
}

async function todayHomeSubmit(start: boolean): Promise<void> {
  const state = todayHomeSheetState;
  if (!state) return;
  // Before anything on the publish tab is touched, also when it is only filled.
  const blocked = start ? todayHomeBlocked() : todayHomeBusy();
  if (blocked) { todayHomeSheetPaint({ problem: blocked }); return; }
  if (start) {
    if (!state.naverId) { todayHomeSheetPaint({ problem: '네이버 아이디를 먼저 저장해 주세요.' }); return; }
    if (state.loading) { todayHomeSheetPaint({ problem: '카테고리를 불러오는 중입니다. 잠시만 기다려 주세요.' }); return; }
    if (state.categories.length > 0 && !state.category) {
      todayHomeSheetPaint({ problem: '내 블로그 카테고리를 골라 주세요.' });
      document.getElementById('today-home-blog-category')?.focus();
      return;
    }
  }
  const engine = state.collect ? COLLECT_ENGINE_VALUE : state.engine;
  // Hidden first: the copyright notice would open behind this window.
  todayHomeSheetHide();
  if (state.collect && !(await collectEngineAllowPick(engine))) { todayHomeSheetPaint({ collect: false }); todayHomeSheetShow(); return; }
  if (!todayHomeAskLeftovers()) { todayHomeSheetPaint({ problem: '쓰던 것을 그대로 두었습니다.' }); todayHomeSheetShow(); return; }
  todayHomeRememberImage(engine);
  if (state.naverId && state.category) todayHomeRememberCategory(state.naverId, state.story.group, state.category);
  const applied = await todayHomeFillPublishTab({
    story: state.story, angle: state.angle, title: state.title, blogCategories: state.categories, blogCategory: state.category,
    imageEngine: engine, publishMode: state.publishMode, titleInKeyword: !start,
  });
  todayHomeWhenPublished(applied.keyword, () => todayHomeSheetDone(state.story, state.angle));
  todayHomeOpenPublishTab(!start);
  const toast = (window as any).toastManager;
  if (!start) {
    toast?.success?.(`발행 화면에 채웠습니다: ${applied.keyword}`);
    return;
  }
  if (!todayHomeStartPublish()) toast?.error?.('발행을 시작하지 못했습니다. 글 발행하기에서 [키워드로 AI 글 생성하기]를 눌러 주세요.');
}

function todayHomeSheetBind(root: HTMLDialogElement): void {
  if (root.dataset.todayHomeBound === '1') return;
  root.dataset.todayHomeBound = '1';
  root.addEventListener('click', (event) => {
    if (event.target === root) { todayHomeSheetHide(); return; }
    const act = (event.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset.act;
    if (act === 'close') todayHomeSheetHide();
    else if (act === 'login') { todayHomeSheetHide(); document.getElementById('open-login-manage')?.click(); }
    else if (act === 'reload-categories') void todayHomeLoadCategories(true);
    else if (act === 'fill') void todayHomeSubmit(false);
    else if (act === 'publish') void todayHomeSubmit(true);
  });
  root.addEventListener('change', (event) => {
    const field = event.target as HTMLInputElement | HTMLSelectElement;
    if (field.name === 'today-home-title') todayHomeSheetPaint({ title: field.value });
    else if (field.name === 'today-home-image') void todayHomePickImage(field.value === 'collect');
    else if (field.name === 'today-home-mode') todayHomeSheetPaint({ publishMode: field.value === 'draft' ? 'draft' : 'publish' });
    else if (field.id === 'today-home-engine') todayHomeSheetPaint({ engine: field.value });
    else if (field.id === 'today-home-blog-category') todayHomeSheetPaint({ category: field.value, problem: '' });
  });
}

/** Opens the window for one angle. `done` runs when its article is up. */
export function todayHomeOpenSheet(story: TodayHomeStory, angle: TodayHomeAngle, done: (story: TodayHomeStory, angle: TodayHomeAngle) => void): void {
  const root = todayHomeSheetRoot();
  if (!root) return;
  todayHomeSheetBind(root);
  todayHomeSheetDone = done;
  const last = todayHomeLastImage();
  const current = (document.getElementById('image-source-select') as HTMLSelectElement | null)?.value || '';
  const engines = todayHomeEngines();
  const drawn = [last, current].find((value) => engines.some((item) => item.value === value));
  todayHomeSheetState = {
    story, angle, title: angle.titles[0],
    // These topics are news and people, so photos come first until a drawing engine was picked by hand (same rule as the publish run).
    collect: last ? todayHomeIsCollect(last) || drawn !== last : todayHomeIsCollect(current) || !imgSyncEnginePickedByUser(localStorage, current),
    engine: drawn || engines[0]?.value || '', engines, own: todayHomeOwnRequest(),
    publishMode: 'publish', naverId: '-', categories: [], category: '', categoryNote: '', loading: true, problem: '',
  };
  todayHomeSheetPaint();
  todayHomeSheetShow();
  void todayHomeLoadCategories(false);
}
