// src/renderer/modules/todayHomeData.ts
// [2026-12-28] First screen 「오늘의 홈판」: the data side. No DOM here.
// NOTE: inline bundle = single scope. Every top-level identifier in the todayHome* modules is prefixed todayHome / TODAY_HOME_.
import type { HomefeedToday, HomefeedTodayAngle, HomefeedTodayStory } from '../../analytics/homefeedToday.js';

export type TodayHomeStory = HomefeedTodayStory;
export type TodayHomeAngle = HomefeedTodayAngle;
export type TodayHomeBoardData = HomefeedToday;

export const TODAY_HOME_ALL = '전체';
const TODAY_HOME_KEYS = { seed: 'todayHome.seed', used: 'todayHome.used' } as const;
/** A topic lives two days, so a mark older than a week belongs to nothing on the screen. A keyword comes back for weeks. */
const TODAY_HOME_USED_KEEP_MS = 7 * 24 * 60 * 60 * 1000;
const TODAY_HOME_WORD_KEEP_MS = 60 * 24 * 60 * 60 * 1000;
const todayHomeKeepMs = (key: string): number => (/^(?:words|goods)\|/.test(key) ? TODAY_HOME_WORD_KEEP_MS : TODAY_HOME_USED_KEEP_MS);

function todayHomeRead(key: string): string {
  try { return localStorage.getItem(key) || ''; } catch { return ''; }
}
function todayHomeWrite(key: string, value: string): void {
  try { localStorage.setItem(key, value); } catch { /* storage blocked: the screen still works, only the memory is lost */ }
}

/** One number per PC. Without it every user of the app would see, and write, the same topic first. */
export function todayHomeSeed(): string {
  const saved = todayHomeRead(TODAY_HOME_KEYS.seed);
  if (saved) return saved;
  const seed = Math.random().toString(36).slice(2, 10);
  todayHomeWrite(TODAY_HOME_KEYS.seed, seed);
  return seed;
}

/** FNV-1a: the same story keeps its place on this PC until the board changes. */
export function todayHomeHash(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return hash;
}

/** Measured order first (tier), then a different order on every PC. Topics already written here go last. */
export function todayHomeOrder(stories: readonly TodayHomeStory[], seed: string, used: ReadonlySet<string> = new Set()): TodayHomeStory[] {
  return stories
    .map((story) => ({ story, done: story.angles.every((angle) => used.has(todayHomeAngleKey(story, angle))) ? 1 : 0, at: todayHomeHash(`${seed}:${story.id}`) }))
    .sort((a, b) => a.done - b.done || a.story.tier - b.story.tier || a.at - b.at)
    .map((item) => item.story);
}

export interface TodayHomeGroup { readonly name: string; readonly stories: readonly TodayHomeStory[] }

/** Tabs in the order the site names them. A tab without topics is not shown. */
const TODAY_HOME_TABS = ['연예·방송', '패션·뷰티', '스포츠·게임', '경제·부동산', '생활·여행', '자동차·IT', '건강', '사회·이슈'];
export function todayHomeGroups(stories: readonly TodayHomeStory[]): TodayHomeGroup[] {
  const names = [...TODAY_HOME_TABS, ...new Set(stories.map((story) => story.group).filter((name) => !TODAY_HOME_TABS.includes(name)))];
  return names.map((name) => ({ name, stories: stories.filter((story) => story.group === name) })).filter((group) => group.stories.length > 0);
}

export const todayHomeAngleKey = (story: TodayHomeStory, angle: TodayHomeAngle): string => `${story.id}|${angle.kind}`;

export function todayHomeUsed(now: number = Date.now()): Set<string> {
  try {
    const saved = JSON.parse(todayHomeRead(TODAY_HOME_KEYS.used) || '{}') as Record<string, unknown>;
    return new Set(Object.entries(saved).filter(([key, at]) => typeof at === 'number' && now - at < todayHomeKeepMs(key)).map(([key]) => key));
  } catch { return new Set(); }
}
export function todayHomeMarkUsed(key: string, now: number = Date.now()): void {
  const kept: Record<string, number> = { [key]: now };
  try {
    for (const [old, at] of Object.entries(JSON.parse(todayHomeRead(TODAY_HOME_KEYS.used) || '{}') as Record<string, unknown>)) {
      if (old !== key && typeof at === 'number' && now - at < todayHomeKeepMs(old)) kept[old] = at;
    }
  } catch { /* a broken record is replaced */ }
  todayHomeWrite(TODAY_HOME_KEYS.used, JSON.stringify(kept));
}

export function todayHomeAgo(iso: string, now: number = Date.now()): string {
  const minutes = Math.floor((now - Date.parse(iso)) / 60_000);
  if (!Number.isFinite(minutes)) return '';
  if (minutes < 60) return '방금 나온 소식';
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}시간 전 소식` : '어제 나온 소식';
}

export function todayHomeWhen(iso: string): string {
  const at = new Date(iso);
  return Number.isFinite(at.getTime()) ? `${at.getMonth() + 1}월 ${at.getDate()}일 ${at.getHours()}시 ${String(at.getMinutes()).padStart(2, '0')}분` : '';
}

/** The request box of the publish tab holds this many characters; the app cuts longer text. */
export const TODAY_HOME_REQUEST_MAX = 2000;

/**
 * What goes into the request box: the chosen title in the form the generator fixes titles from (instructionTitle.ts),
 * then the guide of this one angle. Whole blocks are left out from the end when the person's own text needs the room.
 */
export function todayHomeRequest(angle: TodayHomeAngle, title: string, own = ''): string {
  const head = title ? `[제목]\n${title}\n- 이 제목으로 씁니다\n\n` : '';
  const guide = angle.guide.replace(/^\[소재\]\n/, `[소재]\n${angle.keyword}\n`);
  const mine = own.trim();
  const blocks = guide.split(/\n\n(?=\[)/);
  const build = (count: number): string => [mine, `${head}${blocks.slice(0, count).join('\n\n')}`].filter(Boolean).join('\n\n');
  let count = blocks.length;
  while (count > 1 && build(count).length > TODAY_HOME_REQUEST_MAX) count -= 1;
  return build(count).slice(0, TODAY_HOME_REQUEST_MAX);
}
