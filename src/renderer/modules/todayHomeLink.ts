// src/renderer/modules/todayHomeLink.ts
// [2026-12-29 owner] 「제휴마케팅도 로그인되어 있다면 바로 링크 발급해서 바로 준비되도록」, answered as "한 번 누르면 나머지 자동":
// the member's own screen opens in their browser, they press 「링크 발급」 there, and the copied link brings the rest.
import { todayHomeFillGoods, todayHomeOpenPublishTab } from './todayHomeApply.js';
import { todayHomeLaneName, todayHomeLinkHtml, type TodayHomeLane, type TodayHomeLinkState } from './todayHomeLinkView.js';
import { todayHomeAskLeftovers, todayHomeBusy, todayHomeWhenPublished } from './todayHomeRun.js';
import type { TodayHomeShelfItem } from './todayHomeShelf.js';

let todayHomeLinkState: TodayHomeLinkState | null = null;
let todayHomeLinkDone: (item: TodayHomeShelfItem) => void = () => undefined;

const todayHomeLinkRoot = (): HTMLDialogElement | null => document.getElementById('today-home-link') as HTMLDialogElement | null;
const todayHomeApi = (): any => (window as any).api;

function todayHomeLinkPaint(next: Partial<TodayHomeLinkState> = {}): void {
  const root = todayHomeLinkRoot();
  if (!root || !todayHomeLinkState) return;
  const typed = (document.getElementById('today-home-link-text') as HTMLInputElement | null)?.value ?? '';
  todayHomeLinkState = { ...todayHomeLinkState, ...next };
  root.innerHTML = todayHomeLinkHtml(todayHomeLinkState);
  const box = document.getElementById('today-home-link-text') as HTMLInputElement | null;
  if (box) box.value = typed;
  if (root.open) return;
  if (typeof root.showModal === 'function') root.showModal();
  else root.setAttribute('open', '');
}

function todayHomeLinkClose(): void {
  todayHomeLinkState = null;
  void todayHomeApi()?.stopAffiliateWait?.();
  const root = todayHomeLinkRoot();
  if (root?.open) root.close();
}

/** Coupang and Toss product pages are not read by the app: the name leads the writing, so it has to be the picked product's. */
const todayHomeByName = (lane: TodayHomeLane): boolean => lane !== 'brandconnect';

async function todayHomeLinkFill(state: TodayHomeLinkState, link: string, name: string): Promise<void> {
  const busy = todayHomeBusy();
  // The link stays in the box, so nothing that was made is lost.
  const keep = (problem: string): void => {
    todayHomeLinkState = { ...state, link: '' };
    todayHomeLinkPaint({ problem });
    const box = document.getElementById('today-home-link-text') as HTMLInputElement | null;
    if (box) box.value = link;
  };
  if (busy) { keep(busy); return; }
  if (!todayHomeAskLeftovers()) { keep('쓰던 것을 그대로 두었습니다. 「넣기」를 누르면 다시 채웁니다.'); return; }
  todayHomeLinkClose();
  const { item, lane } = state;
  const text = await todayHomeFillGoods({ keyword: item.keyword, name, link, byName: todayHomeByName(lane) });
  const done = todayHomeLinkDone;
  todayHomeWhenPublished(text, () => done(item));
  todayHomeOpenPublishTab(true, 'url');
  (window as any).toastManager?.success?.(`${todayHomeLaneName(lane)} 링크와 함께 채웠습니다: ${text}`);
}

async function todayHomeLinkArrived(link: string): Promise<void> {
  const state = todayHomeLinkState;
  if (!state) return;
  if (todayHomeByName(state.lane) && state.item.product?.shop !== 'coupang') {
    void todayHomeApi()?.stopAffiliateWait?.();
    todayHomeLinkPaint({ link, problem: '' });
    return;
  }
  await todayHomeLinkFill(state, link, state.item.product?.name ?? '');
}

/** Opens the member's screen and waits. An address with their number, copied the first time, opens the search at once. */
async function todayHomeLinkOpen(): Promise<void> {
  const state = todayHomeLinkState;
  if (!state) return;
  const { item, lane } = state;
  const mine = (): boolean => todayHomeLinkState?.item === item && todayHomeLinkState.lane === lane && !todayHomeLinkState.link;
  const word = lane === 'coupang' && item.product?.shop === 'coupang' ? item.product.name : item.keyword;
  const opened = await todayHomeApi()?.openAffiliateIssue?.(lane, word).catch(() => null);
  if (!mine()) return;
  if (!opened?.success) { todayHomeLinkPaint({ problem: opened?.message || '인터넷 창을 열지 못했습니다. 「화면 다시 열기」를 눌러 주세요.' }); return; }
  todayHomeLinkPaint({ first: opened.first === true, problem: '' });
  const found = await todayHomeApi()?.waitAffiliateLink?.(lane).catch(() => null);
  if (!mine()) return;
  if (found?.link) { await todayHomeLinkArrived(found.link); return; }
  if (found?.space) { await todayHomeLinkOpen(); return; }
  if (found?.stopped === 'timeout') todayHomeLinkPaint({ problem: '10분이 지나 기다리기를 멈췄습니다. 「화면 다시 열기」를 누르거나 링크를 붙여 넣어 주세요.' });
}

async function todayHomeLinkTake(): Promise<void> {
  const state = todayHomeLinkState;
  const text = (document.getElementById('today-home-link-text') as HTMLInputElement | null)?.value.trim() ?? '';
  if (!state) return;
  const found = text ? await todayHomeApi()?.takeAffiliateLink?.(state.lane, text).catch(() => null) : null;
  if (found?.link) await todayHomeLinkArrived(found.link);
  else if (found?.space) await todayHomeLinkOpen();
  else todayHomeLinkPaint({ problem: `${todayHomeLaneName(state.lane)}에서 만든 내 링크가 아닙니다. 다시 복사해 주세요.` });
}

function todayHomeLinkNamed(): void {
  const state = todayHomeLinkState;
  const name = (document.getElementById('today-home-goods-name') as HTMLInputElement | null)?.value.replace(/\s+/g, ' ').trim() ?? '';
  if (!state) return;
  if (name.length < 2) { todayHomeLinkPaint({ problem: '상품 이름을 적어 주세요.' }); return; }
  void todayHomeLinkFill(state, state.link, name);
}

function todayHomeLinkBind(root: HTMLDialogElement): void {
  if (root.dataset.todayHomeBound === '1') return;
  root.dataset.todayHomeBound = '1';
  // Escape closes the window by itself: the wait has to end with it.
  root.addEventListener('close', () => { if (todayHomeLinkState && !root.open) todayHomeLinkClose(); });
  root.addEventListener('click', (event) => {
    const act = (event.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset.act;
    if (act === 'close') todayHomeLinkClose();
    else if (act === 'reopen') void todayHomeLinkOpen();
    else if (act === 'take') void todayHomeLinkTake();
    else if (act === 'named') todayHomeLinkNamed();
  });
}

/** One press on 네이버 / 쿠팡 / 토스. `done` runs when the article is up. Returns why it cannot start now, '' = started. */
export function todayHomeStartLink(item: TodayHomeShelfItem, lane: TodayHomeLane, done: (item: TodayHomeShelfItem) => void): string {
  const root = todayHomeLinkRoot();
  const busy = todayHomeBusy();
  if (!root || busy) return busy;
  todayHomeLinkBind(root);
  todayHomeLinkDone = done;
  todayHomeLinkState = { item, lane, first: false, link: '', problem: '' };
  todayHomeLinkPaint();
  void todayHomeLinkOpen();
  return '';
}
