// src/renderer/modules/todayHomeShelfView.ts
// [2026-12-29] The markup of the left drawers and of the two keyword lists. Styles: public/today-home.css.
import { TODAY_HOME_ALL } from './todayHomeData.js';
import { todayHomeEscape } from './todayHomeView.js';
import type { TodayHomeShelfKind, TodayHomeShelfRow } from './todayHomeShelf.js';

export type TodayHomeDrawerId = 'feed' | TodayHomeShelfKind;
export interface TodayHomeDrawer { readonly id: TodayHomeDrawerId; readonly name: string; readonly groups: readonly { readonly name: string; readonly count: number }[] }

/** One drawer is open at a time. The names of the closed ones stay on the screen, so nothing has to be remembered. */
export function todayHomeDrawersHtml(drawers: readonly TodayHomeDrawer[], open: TodayHomeDrawerId, current: string): string {
  return drawers.map((drawer) => {
    const mine = drawer.id === open;
    const total = drawer.groups.reduce((sum, group) => sum + group.count, 0);
    const rows = mine && total > 0 ? [{ name: TODAY_HOME_ALL, count: total }, ...drawer.groups] : [];
    return `<section class="today-home-drawer"${mine ? ' data-open="true"' : ''}>`
      + `<h3><button type="button" class="today-home-drawer-head" data-drawer="${drawer.id}" aria-expanded="${mine}">${todayHomeEscape(drawer.name)}</button></h3>`
      + (rows.length > 0 ? `<div class="today-home-drawer-list">${rows.map((group) => (
        `<button type="button" class="today-home-tab" data-group="${todayHomeEscape(group.name)}" aria-pressed="${group.name === current}">`
        + `${todayHomeEscape(group.name)} <span>${group.count}</span></button>`)).join('')}</div>` : '')
      + '</section>';
  }).join('');
}

const todayHomeNumber = (value: number): string => value.toLocaleString('ko-KR');
function todayHomeFacts(row: TodayHomeShelfRow): string {
  const { volume, docs } = row.item;
  return [volume > 0 && `한 달 검색 ${todayHomeNumber(volume)}`, docs > 0 && `쓴 글 ${todayHomeNumber(docs)}`].filter(Boolean).map((fact) => `<span>${fact}</span>`).join('');
}
const todayHomeDone = (row: TodayHomeShelfRow): string => (row.done ? '<b>쓴 키워드</b> · ' : '');

function todayHomeWordHtml(row: TodayHomeShelfRow, showGroup: boolean): string {
  const { keyword, proof } = row.item;
  return `<li class="today-home-row"${row.done ? ' data-done="true"' : ''}><div class="today-home-row-text">`
    + (showGroup ? `<small>${todayHomeEscape(row.group)}</small>` : '') + `<strong>${todayHomeEscape(keyword)}</strong>`
    + (proof || row.done ? `<p>${todayHomeDone(row)}${todayHomeEscape(proof)}</p>` : '') + `<p class="today-home-facts">${todayHomeFacts(row)}</p></div>`
    + `<button type="button" class="today-home-go" data-word="${todayHomeEscape(keyword)}" data-topic="${todayHomeEscape(row.group)}" aria-label="${todayHomeEscape(keyword)} 글쓰기">글쓰기</button></li>`;
}

export const TODAY_HOME_LANES = [{ id: 'brandconnect', name: '네이버' }, { id: 'coupang', name: '쿠팡' }, { id: 'toss', name: '토스' }] as const;
function todayHomeGoodsHtml(row: TodayHomeShelfRow, showGroup: boolean): string {
  const { keyword, proof, product } = row.item;
  const lanes = TODAY_HOME_LANES.filter((lane) => product?.shop !== 'coupang' || lane.id === 'coupang');
  const price = product ? [product.price > 0 && `${todayHomeNumber(product.price)}원`, product.reviews > 0 && `후기 ${todayHomeNumber(product.reviews)}개`].filter(Boolean).join(' · ') : '';
  return `<li class="today-home-row today-home-goods"${row.done ? ' data-done="true"' : ''}>`
    + `<div class="today-home-goods-photo">${product?.image ? `<img src="${todayHomeEscape(product.image)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}</div>`
    + `<div class="today-home-row-text">${showGroup ? `<small>${todayHomeEscape(row.group)}</small>` : ''}<strong>${todayHomeEscape(keyword)}</strong>`
    + (product ? `<p class="today-home-product">${todayHomeEscape(product.name)}${price ? ` <b>${price}</b>` : ''}</p>` : '')
    + (proof || row.done ? `<p>${todayHomeDone(row)}${todayHomeEscape(proof)}</p>` : '') + `<p class="today-home-facts">${todayHomeFacts(row)}</p></div>`
    + `<div class="today-home-lanes" role="group" aria-label="${todayHomeEscape(keyword)} 내 링크로 글쓰기"><span>내 링크로 글쓰기</span>${lanes.map((lane) => (
      `<button type="button" class="today-home-go" data-lane="${lane.id}" data-goods="${todayHomeEscape(keyword)}">${lane.name}</button>`)).join('')}</div></li>`;
}

/** Two columns of six on a wide window. */
export const TODAY_HOME_SHELF_PAGE = 12;
export function todayHomeShelfHtml(kind: TodayHomeShelfKind, rows: readonly TodayHomeShelfRow[], group: string, shown: number): string {
  if (rows.length === 0) return '<p class="today-home-empty">지금은 고를 만한 키워드가 없습니다. 잠시 뒤 다시 불러오기를 눌러 주세요.</p>';
  const draw = kind === 'goods' ? todayHomeGoodsHtml : todayHomeWordHtml;
  const rest = rows.length - shown;
  return `<ul class="today-home-rows">${rows.slice(0, shown).map((row) => draw(row, group === TODAY_HOME_ALL)).join('')}</ul>`
    + (rest > 0 ? `<button type="button" class="today-home-more">${Math.min(rest, TODAY_HOME_SHELF_PAGE)}개 더 보기</button>` : '');
}
