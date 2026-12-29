// src/renderer/modules/todayHomeShelf.ts
// [2026-12-29 owner] 「제휴랑 네이버 추천 황금키워드도 추가해서 볼 수 있게」: the keyword lists behind the second and third drawer.
// The rows come measured from the main process (analytics/lewordShelf.ts). Here: loading, order on this PC, and the page.
import type { LewordShelf, LewordShelfItem } from '../../analytics/lewordShelf.js';
import { TODAY_HOME_ALL, todayHomeHash } from './todayHomeData.js';

export type TodayHomeShelfKind = 'words' | 'goods';
export type TodayHomeShelfItem = LewordShelfItem;
export interface TodayHomeShelfRow { readonly item: TodayHomeShelfItem; readonly group: string; readonly done: boolean }
export interface TodayHomeShelfState { readonly shelf: LewordShelf | null; readonly loadedAt: number; readonly saved: boolean; readonly problem: string }

const TODAY_HOME_SHELF_EMPTY: TodayHomeShelfState = { shelf: null, loadedAt: 0, saved: false, problem: '' };
let todayHomeShelves: Readonly<Record<TodayHomeShelfKind, TodayHomeShelfState>> = { words: TODAY_HOME_SHELF_EMPTY, goods: TODAY_HOME_SHELF_EMPTY };

export const todayHomeShelf = (kind: TodayHomeShelfKind): TodayHomeShelfState => todayHomeShelves[kind];
export const todayHomeShelfKey = (kind: TodayHomeShelfKind, item: TodayHomeShelfItem): string => `${kind}|${item.keyword}`;

/** Rows that are on the screen stay there when a new download fails; the reason is said beside them. */
export async function todayHomeShelfLoad(kind: TodayHomeShelfKind, force = false): Promise<TodayHomeShelfState> {
  let next: TodayHomeShelfState;
  try {
    const reply = await (window as any).api?.getLewordShelf?.(kind, force);
    if (!reply?.success || !reply.shelf) throw new Error(reply?.message || '키워드를 받지 못했습니다. 다시 불러오기를 눌러 주세요.');
    next = { shelf: reply.shelf as LewordShelf, loadedAt: Date.now(), saved: reply.saved === true, problem: '' };
  } catch (error) {
    next = { ...todayHomeShelves[kind], problem: (error as Error)?.message || '키워드를 받지 못했습니다.' };
  }
  todayHomeShelves = { ...todayHomeShelves, [kind]: next };
  return next;
}

/** Proven searches first, then a different order on every PC, so not everybody writes about the same word. Written ones go last. */
export function todayHomeShelfRows(kind: TodayHomeShelfKind, group: string, seed: string, used: ReadonlySet<string>): TodayHomeShelfRow[] {
  const groups = todayHomeShelves[kind].shelf?.groups ?? [];
  const seen = new Set<string>();
  return groups.filter((item) => group === TODAY_HOME_ALL || item.name === group)
    .flatMap((from) => from.items.map((item) => ({ item, group: from.name, done: used.has(todayHomeShelfKey(kind, item)) })))
    .filter((row) => !seen.has(row.item.keyword) && !!seen.add(row.item.keyword))
    .map((row) => ({ row, at: todayHomeHash(`${seed}:${row.item.keyword}`) }))
    .sort((a, b) => Number(a.row.done) - Number(b.row.done) || a.row.item.rank - b.row.item.rank || a.at - b.at)
    .map(({ row }) => row);
}
