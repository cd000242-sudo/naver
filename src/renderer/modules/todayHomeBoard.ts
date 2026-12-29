// src/renderer/modules/todayHomeBoard.ts
// [2026-12-28 owner] "달력은 안 쓰는 것 같은데 … 홈판 키워드를 카테고리별로 보여 주는 게 낫지 않을까": the first screen shows
// today's home-feed topics. The clock, the calendar and the saved memos stay on the same tab behind 「달력 · 메모」.
// [2026-12-29 owner] "카테고리는 서랍형으로 좌측에, 제휴랑 네이버 추천 황금키워드도 추가해서": three drawers on the left, one open.
import {
  TODAY_HOME_ALL, todayHomeAngleKey, todayHomeGroups, todayHomeMarkUsed, todayHomeOrder, todayHomeSeed, todayHomeUsed, todayHomeWhen,
  type TodayHomeBoardData, type TodayHomeStory,
} from './todayHomeData.js';
import { TODAY_HOME_PAGE_SIZE, todayHomeListHtml } from './todayHomeView.js';
import { todayHomeFillWord, todayHomeOpenPublishTab } from './todayHomeApply.js';
import { initTodayHomeRun, todayHomeAskLeftovers, todayHomeBusy, todayHomeWhenPublished } from './todayHomeRun.js';
import { todayHomeOpenSheet } from './todayHomeSheet.js';
import { todayHomeFillPictures } from './todayHomePictures.js';
import { todayHomeShelf, todayHomeShelfKey, todayHomeShelfLoad, todayHomeShelfRows, type TodayHomeShelfItem, type TodayHomeShelfKind } from './todayHomeShelf.js';
import { TODAY_HOME_SHELF_PAGE, todayHomeDrawersHtml, todayHomeShelfHtml, type TodayHomeDrawer, type TodayHomeDrawerId } from './todayHomeShelfView.js';
import { todayHomeStartLink } from './todayHomeLink.js';
import type { TodayHomeLane } from './todayHomeLinkView.js';

interface TodayHomeSpot { readonly group: string; readonly shown: number }
interface TodayHomeBoardState {
  readonly stories: readonly TodayHomeStory[];
  readonly loadedAt: number;
  /** What is said about the topics: when they were made, or why they are missing. */
  readonly note: string;
  readonly open: TodayHomeDrawerId;
  /** Every drawer keeps its own category and how far it was opened. */
  readonly spots: Readonly<Record<TodayHomeDrawerId, TodayHomeSpot>>;
}
const TODAY_HOME_DRAWERS: Readonly<Record<TodayHomeDrawerId, { readonly name: string; readonly title: string; readonly page: number; readonly leword: string }>> = {
  feed: { name: '홈판 글감', title: '오늘의 홈판 글감', page: TODAY_HOME_PAGE_SIZE, leword: 'homefeed' },
  words: { name: '네이버 추천 황금키워드', title: '네이버 추천 황금키워드', page: TODAY_HOME_SHELF_PAGE, leword: 'picks' },
  goods: { name: '제휴 황금키워드', title: '제휴 황금키워드', page: TODAY_HOME_SHELF_PAGE, leword: 'affiliate' },
};
const todayHomeSpot = (id: TodayHomeDrawerId, group = TODAY_HOME_ALL): TodayHomeSpot => ({ group, shown: TODAY_HOME_DRAWERS[id].page });
let todayHomeState: TodayHomeBoardState = {
  stories: [], loadedAt: 0, note: '', open: 'feed', spots: { feed: todayHomeSpot('feed'), words: todayHomeSpot('words'), goods: todayHomeSpot('goods') },
};
/** When the topics on the screen were made. */
let todayHomeMadeAt = '';
const todayHomeLoading = new Set<TodayHomeDrawerId>();
/** The app often stays open overnight: coming back to it after this long reads the topics again. */
const TODAY_HOME_RELOAD_MS = 30 * 60 * 1000;

const todayHomeEl = (id: string): HTMLElement | null => document.getElementById(id);

function todayHomeDrawerList(): TodayHomeDrawer[] {
  const shelf = (id: TodayHomeShelfKind) => (todayHomeShelf(id).shelf?.groups ?? []).map((group) => ({ name: group.name, count: group.items.length }));
  return [
    { id: 'feed', name: TODAY_HOME_DRAWERS.feed.name, groups: todayHomeGroups(todayHomeState.stories).map((group) => ({ name: group.name, count: group.stories.length })) },
    { id: 'words', name: TODAY_HOME_DRAWERS.words.name, groups: shelf('words') },
    { id: 'goods', name: TODAY_HOME_DRAWERS.goods.name, groups: shelf('goods') },
  ];
}

function todayHomeNote(): string {
  const { open, note } = todayHomeState;
  if (open === 'feed') return note;
  const { shelf, saved, problem } = todayHomeShelf(open);
  if (!shelf) return problem || '키워드를 불러오는 중입니다';
  const at = todayHomeWhen(shelf.builtAt);
  if (problem) return `${problem.replace(/\.$/, '')}. 아래는 ${at} 키워드입니다.`;
  return `${at}에 새로 고침${saved ? ' (인터넷이 안 되어 전에 받아 둔 키워드입니다)' : ''}`;
}

function todayHomePaint(next: Partial<TodayHomeBoardState> = {}): void {
  todayHomeState = { ...todayHomeState, ...next };
  const drawers = todayHomeEl('today-home-drawers'), list = todayHomeEl('today-home-list');
  if (!drawers || !list) return;
  const { stories, open, spots } = todayHomeState;
  const { group, shown } = spots[open];
  // Drawn anew each time: a long category list stays where the person scrolled it, and the keyboard on what was pressed.
  const at = drawers.querySelector('.today-home-drawer-list')?.scrollTop ?? 0;
  const pressed = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('#today-home-drawers button')?.dataset;
  drawers.innerHTML = todayHomeDrawersHtml(todayHomeDrawerList(), open, group);
  const categories = drawers.querySelector('.today-home-drawer-list');
  if (categories) categories.scrollTop = at;
  if (pressed) [...drawers.querySelectorAll<HTMLElement>('button')].find((button) => button.dataset.group === pressed.group && button.dataset.drawer === pressed.drawer)?.focus({ preventScroll: true });
  const title = todayHomeEl('today-home-title'), when = todayHomeEl('today-home-when'), reload = todayHomeEl('today-home-reload') as HTMLButtonElement | null;
  if (title) title.textContent = TODAY_HOME_DRAWERS[open].title;
  if (when) when.textContent = todayHomeNote();
  if (reload) reload.disabled = todayHomeLoading.has(open);
  if (open === 'feed') {
    list.innerHTML = stories.length > 0 || todayHomeState.loadedAt > 0 ? todayHomeListHtml(stories, group, shown, todayHomeUsed()) : '';
    todayHomeFillPictures(list);
    return;
  }
  list.innerHTML = todayHomeShelf(open).shelf ? todayHomeShelfHtml(open, todayHomeShelfRows(open, group, todayHomeSeed(), todayHomeUsed()), group, shown) : '';
}

/** A category that is gone after a reload must not leave an empty list. */
function todayHomeKeepSpot(id: TodayHomeDrawerId): Pick<TodayHomeBoardState, 'spots'> {
  const spot = todayHomeState.spots[id];
  const known = spot.group === TODAY_HOME_ALL || todayHomeDrawerList().find((drawer) => drawer.id === id)?.groups.some((group) => group.name === spot.group);
  return { spots: known ? todayHomeState.spots : { ...todayHomeState.spots, [id]: todayHomeSpot(id) } };
}

async function todayHomeLoadFeed(force: boolean): Promise<void> {
  try {
    const reply = await (window as any).api?.getHomefeedToday?.(force);
    if (!reply?.success || !reply.board) throw new Error(reply?.message || '글감을 받지 못했습니다. 다시 불러오기를 눌러 주세요.');
    const board = reply.board as TodayHomeBoardData;
    todayHomeState = {
      ...todayHomeState, stories: todayHomeOrder(board.stories, todayHomeSeed(), todayHomeUsed()), loadedAt: Date.now(),
      note: `${todayHomeWhen(board.generatedAt)}에 새로 고침${reply.saved ? ' (인터넷이 안 되어 전에 받아 둔 글감입니다)' : ''}`,
    };
    todayHomeMadeAt = board.generatedAt;
  } catch (error) {
    // Topics that are already on the screen stay there, with the time they are from.
    const why = ((error as Error)?.message || '글감을 받지 못했습니다').replace(/\.$/, '');
    todayHomeState = { ...todayHomeState, note: todayHomeState.stories.length > 0 ? `${why}. 아래는 ${todayHomeWhen(todayHomeMadeAt)} 글감입니다.` : `${why}.` };
  }
}

export async function todayHomeLoad(force = false, id: TodayHomeDrawerId = todayHomeState.open): Promise<void> {
  if (todayHomeLoading.has(id)) return;
  todayHomeLoading.add(id);
  if (id === 'feed' && todayHomeState.stories.length === 0) todayHomePaint({ note: '글감을 불러오는 중입니다' });
  else todayHomePaint();
  try {
    if (id === 'feed') await todayHomeLoadFeed(force);
    else await todayHomeShelfLoad(id, force);
  } finally {
    todayHomeLoading.delete(id);
    todayHomePaint(todayHomeKeepSpot(id));
  }
}

const todayHomeStale = (id: TodayHomeDrawerId): boolean => Date.now() - (id === 'feed' ? todayHomeState.loadedAt : todayHomeShelf(id).loadedAt) > TODAY_HOME_RELOAD_MS;

function todayHomeOpenDrawer(id: TodayHomeDrawerId): void {
  if (id === todayHomeState.open) return;
  todayHomePaint({ open: id });
  todayHomeEl('today-home-drawers')?.querySelector('.today-home-drawer-list')?.scrollTo?.(0, 0);
  if (todayHomeStale(id)) void todayHomeLoad(false, id);
}

async function todayHomeOpenLeword(): Promise<void> {
  const url = `https://www.leaderspro.kr/leword?tab=${TODAY_HOME_DRAWERS[todayHomeState.open].leword}`;
  const reply = await (window as any).api?.openExternalUrl?.(url)?.catch(() => null);
  const line = todayHomeEl('today-home-when');
  if (!reply?.success && line) line.textContent = 'LEWORD를 열지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.';
}

function todayHomeSetCalendar(open: boolean): void {
  const board = todayHomeEl('today-home-board'), calendar = todayHomeEl('today-home-calendar'), button = todayHomeEl('today-home-calendar-btn');
  if (!board || !calendar || !button) return;
  board.hidden = open;
  calendar.hidden = !open;
  button.textContent = open ? '글감 보기' : '달력 · 메모';
  button.setAttribute('aria-expanded', String(open));
}

function todayHomeWritten(kind: TodayHomeShelfKind, item: TodayHomeShelfItem): void {
  todayHomeMarkUsed(todayHomeShelfKey(kind, item));
  todayHomePaint();
}
const todayHomeFind = (kind: TodayHomeShelfKind, keyword: string): TodayHomeShelfItem | undefined => (
  todayHomeShelf(kind).shelf?.groups.flatMap((group) => group.items).find((item) => item.keyword === keyword));

async function todayHomeWriteWord(item: TodayHomeShelfItem, topic: string): Promise<void> {
  const toast = (window as any).toastManager;
  const busy = todayHomeBusy();
  if (busy) { toast?.warning?.(busy); return; }
  if (!todayHomeAskLeftovers()) return;
  const text = await todayHomeFillWord(item.keyword, topic);
  todayHomeWhenPublished(text, () => todayHomeWritten('words', item));
  todayHomeOpenPublishTab(true);
  toast?.success?.(`발행 화면에 채웠습니다: ${text}`);
}

function todayHomePressed(button: HTMLElement): void {
  const { word, topic, goods, lane, story: storyId, angle: angleAt } = button.dataset;
  const picked = word ? todayHomeFind('words', word) : undefined;
  if (picked) { void todayHomeWriteWord(picked, topic || ''); return; }
  const sold = goods ? todayHomeFind('goods', goods) : undefined;
  if (sold && lane) {
    const why = todayHomeStartLink(sold, lane as TodayHomeLane, (item) => todayHomeWritten('goods', item));
    if (why) (window as any).toastManager?.warning?.(why);
    return;
  }
  const story = todayHomeState.stories.find((item) => item.id === storyId);
  const angle = story?.angles[Number(angleAt)];
  if (!story || !angle) return;
  todayHomeOpenSheet(story, angle, (doneStory, doneAngle) => {
    todayHomeMarkUsed(todayHomeAngleKey(doneStory, doneAngle));
    todayHomePaint();
  });
}

function todayHomeClick(event: Event): void {
  const target = event.target as HTMLElement;
  const { open, spots } = todayHomeState;
  const move = (spot: TodayHomeSpot): void => todayHomePaint({ spots: { ...spots, [open]: spot } });
  const drawer = target.closest<HTMLElement>('[data-drawer]')?.dataset.drawer as TodayHomeDrawerId | undefined;
  if (drawer) { todayHomeOpenDrawer(drawer); return; }
  const group = target.closest<HTMLElement>('[data-group]')?.dataset.group;
  if (group) {
    move(todayHomeSpot(open, group));
    todayHomeEl('today-home-list')?.scrollIntoView({ block: 'start' });
    return;
  }
  if (target.closest('.today-home-more')) { move({ ...spots[open], shown: spots[open].shown + TODAY_HOME_DRAWERS[open].page }); return; }
  const go = target.closest<HTMLElement>('.today-home-go');
  if (go) todayHomePressed(go);
}

export function initTodayHomeBoard(): void {
  const root = todayHomeEl('today-home');
  if (!root || root.dataset.todayHomeBound === '1') return;
  root.dataset.todayHomeBound = '1';
  initTodayHomeRun();
  root.addEventListener('click', todayHomeClick);
  todayHomeEl('today-home-reload')?.addEventListener('click', () => { void todayHomeLoad(true); });
  todayHomeEl('today-home-leword')?.addEventListener('click', () => { void todayHomeOpenLeword(); });
  todayHomeEl('today-home-calendar-btn')?.addEventListener('click', () => todayHomeSetCalendar(todayHomeEl('today-home-calendar')?.hidden === true));
  const freshen = (): void => { if (todayHomeStale(todayHomeState.open)) void todayHomeLoad(); };
  window.addEventListener('focus', freshen);
  document.querySelector('.tab-button[data-tab="main"]')?.addEventListener('click', freshen);
  void todayHomeLoad(false, 'feed');
}
