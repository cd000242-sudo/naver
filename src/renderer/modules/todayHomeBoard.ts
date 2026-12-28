// src/renderer/modules/todayHomeBoard.ts
// [2026-12-28 owner] "달력은 안 쓰는 것 같은데 … 홈판 키워드를 카테고리별로 보여 주는 게 낫지 않을까": the first screen shows
// today's home-feed topics. The clock, the calendar and the saved memos stay on the same tab behind 「달력 · 메모」.
import {
  TODAY_HOME_ALL, todayHomeAngleKey, todayHomeMarkUsed, todayHomeOrder, todayHomeSeed, todayHomeUsed, todayHomeWhen,
  type TodayHomeBoardData, type TodayHomeStory,
} from './todayHomeData.js';
import { TODAY_HOME_PAGE_SIZE, todayHomeListHtml, todayHomeTabsHtml } from './todayHomeView.js';
import { initTodayHomeRun } from './todayHomeRun.js';
import { todayHomeOpenSheet } from './todayHomeSheet.js';
import { todayHomeFillPictures } from './todayHomePictures.js';

interface TodayHomeBoardState {
  readonly stories: readonly TodayHomeStory[];
  readonly group: string;
  readonly shown: number;
  readonly loadedAt: number;
  /** When the topics on the screen were made. */
  readonly madeAt: string;
}
let todayHomeState: TodayHomeBoardState = { stories: [], group: TODAY_HOME_ALL, shown: TODAY_HOME_PAGE_SIZE, loadedAt: 0, madeAt: '' };
let todayHomeLoading = false;
/** The app often stays open overnight: coming back to it after this long reads the topics again. */
const TODAY_HOME_RELOAD_MS = 30 * 60 * 1000;
/** The home-feed page of LEWORD, where these topics come from. */
const TODAY_HOME_LEWORD_URL = 'https://www.leaderspro.kr/leword?tab=homefeed';

const todayHomeEl = (id: string): HTMLElement | null => document.getElementById(id);

function todayHomePaint(next: Partial<TodayHomeBoardState> = {}): void {
  todayHomeState = { ...todayHomeState, ...next };
  const tabs = todayHomeEl('today-home-tabs'), list = todayHomeEl('today-home-list');
  if (!tabs || !list) return;
  const { stories, group, shown } = todayHomeState;
  tabs.innerHTML = stories.length > 0 ? todayHomeTabsHtml(stories, group) : '';
  list.innerHTML = todayHomeListHtml(stories, group, shown, todayHomeUsed());
  todayHomeFillPictures(list);
}

function todayHomeSay(text: string): void {
  const line = todayHomeEl('today-home-when');
  if (line) line.textContent = text;
}

export async function todayHomeLoad(force = false): Promise<void> {
  if (todayHomeLoading) return;
  todayHomeLoading = true;
  const button = todayHomeEl('today-home-reload') as HTMLButtonElement | null;
  if (button) button.disabled = true;
  if (todayHomeState.stories.length === 0) todayHomeSay('글감을 불러오는 중입니다');
  try {
    const reply = await (window as any).api?.getHomefeedToday?.(force);
    if (!reply?.success || !reply.board) throw new Error(reply?.message || '글감을 받지 못했습니다. 다시 불러오기를 눌러 주세요.');
    const board = reply.board as TodayHomeBoardData;
    const stories = todayHomeOrder(board.stories, todayHomeSeed(), todayHomeUsed());
    const group = stories.some((story) => story.group === todayHomeState.group) ? todayHomeState.group : TODAY_HOME_ALL;
    todayHomePaint({ stories, group, loadedAt: Date.now(), madeAt: board.generatedAt });
    todayHomeSay(`${todayHomeWhen(board.generatedAt)}에 새로 고침${reply.saved ? ' (인터넷이 안 되어 전에 받아 둔 글감입니다)' : ''}`);
  } catch (error) {
    // Topics that are already on the screen stay there, with the time they are from.
    const why = ((error as Error)?.message || '글감을 받지 못했습니다').replace(/\.$/, '');
    todayHomeSay(todayHomeState.stories.length > 0 ? `${why}. 아래는 ${todayHomeWhen(todayHomeState.madeAt)} 글감입니다.` : `${why}.`);
    const list = todayHomeEl('today-home-list');
    if (list && todayHomeState.stories.length === 0) list.innerHTML = '';
  } finally {
    todayHomeLoading = false;
    if (button) button.disabled = false;
  }
}

async function todayHomeOpenLeword(): Promise<void> {
  const reply = await (window as any).api?.openExternalUrl?.(TODAY_HOME_LEWORD_URL)?.catch(() => null);
  if (!reply?.success) todayHomeSay('LEWORD를 열지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.');
}

function todayHomeSetCalendar(open: boolean): void {
  const board = todayHomeEl('today-home-board'), calendar = todayHomeEl('today-home-calendar'), button = todayHomeEl('today-home-calendar-btn');
  if (!board || !calendar || !button) return;
  board.hidden = open;
  calendar.hidden = !open;
  button.textContent = open ? '홈판 글감 보기' : '달력 · 메모';
  button.setAttribute('aria-expanded', String(open));
}

function todayHomeClick(event: Event): void {
  const target = event.target as HTMLElement;
  const group = target.closest<HTMLElement>('[data-group]')?.dataset.group;
  if (group) {
    todayHomePaint({ group, shown: TODAY_HOME_PAGE_SIZE });
    if (target.closest('.today-home-open')) todayHomeEl('today-home-tabs')?.scrollIntoView({ block: 'start' });
    return;
  }
  if (target.closest('.today-home-more')) { todayHomePaint({ shown: todayHomeState.shown + TODAY_HOME_PAGE_SIZE }); return; }
  const go = target.closest<HTMLElement>('.today-home-go');
  const story = go ? todayHomeState.stories.find((item) => item.id === go.dataset.story) : undefined;
  const angle = story?.angles[Number(go?.dataset.angle)];
  if (!story || !angle) return;
  todayHomeOpenSheet(story, angle, (doneStory, doneAngle) => {
    todayHomeMarkUsed(todayHomeAngleKey(doneStory, doneAngle));
    todayHomePaint();
  });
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
  const stale = (): boolean => Date.now() - todayHomeState.loadedAt > TODAY_HOME_RELOAD_MS;
  window.addEventListener('focus', () => { if (stale()) void todayHomeLoad(); });
  document.querySelector('.tab-button[data-tab="main"]')?.addEventListener('click', () => { if (stale()) void todayHomeLoad(); });
  void todayHomeLoad();
}
