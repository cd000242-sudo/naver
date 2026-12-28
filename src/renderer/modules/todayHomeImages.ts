// src/renderer/modules/todayHomeImages.ts
// [2026-12-28] The picture choice of the 「오늘의 홈판」 window is for that one article. The run reads the app's stored
// image settings, so they are lent to it: what the person had is kept beside them and put back after the article is up.
import { COLLECT_ENGINE_VALUE } from './imageCollectEngineConsent.js';
import { imgSyncPaintEngine } from './imageSettingsSyncUi.js';
import {
  IMG_SYNC_ENGINE_COMPAT_KEY, IMG_SYNC_ENGINE_KEY, IMG_SYNC_ENGINE_PICKED_KEY, imgSyncMarkEnginePicked, imgSyncNotify,
} from '../../runtime/imageSettingsSync.js';
import { syncImageSkipUI } from '../utils/imageSkipCheck.js';

const TODAY_HOME_IMAGE_KEYS = { before: 'todayHome.imageBefore', last: 'todayHome.lastImage' } as const;
/** Everything the choice touches. `null` = the person had nothing stored there. */
const TODAY_HOME_IMAGE_SETTINGS = [
  IMG_SYNC_ENGINE_KEY, IMG_SYNC_ENGINE_COMPAT_KEY, IMG_SYNC_ENGINE_PICKED_KEY, 'headingImageMode', 'textOnlyPublish',
] as const;

interface TodayHomeImageBefore {
  readonly applied: string;
  readonly shown: string;
  readonly skipped: boolean;
  readonly values: Readonly<Record<string, string | null>>;
}

const todayHomeImageSelect = (): HTMLSelectElement | null => document.getElementById('image-source-select') as HTMLSelectElement | null;

function todayHomeReadBefore(): TodayHomeImageBefore | null {
  try {
    const saved = JSON.parse(localStorage.getItem(TODAY_HOME_IMAGE_KEYS.before) || 'null');
    return saved && typeof saved.applied === 'string' && saved.values && typeof saved.values === 'object' ? saved : null;
  } catch { return null; }
}

/** Collecting, or one of the engines of the image tab. Also takes back an earlier "글만 발행" for this article. */
export function todayHomePutImageEngine(engine: string): boolean {
  const select = todayHomeImageSelect();
  if (!select || !Array.from(select.options).some((option) => option.value === engine)) return false;
  try {
    const lent = todayHomeReadBefore();
    // A second pick before the first article is up: what the person had is still the older copy.
    const before: TodayHomeImageBefore = lent && lent.applied === localStorage.getItem(IMG_SYNC_ENGINE_KEY)
      ? { ...lent, applied: engine }
      : {
        applied: engine, shown: select.value, skipped: (document.getElementById('unified-skip-images') as HTMLInputElement | null)?.checked === true,
        values: Object.fromEntries(TODAY_HOME_IMAGE_SETTINGS.map((key) => [key, localStorage.getItem(key)])),
      };
    localStorage.setItem(TODAY_HOME_IMAGE_KEYS.before, JSON.stringify(before));
    localStorage.setItem(IMG_SYNC_ENGINE_KEY, engine);
    localStorage.setItem(IMG_SYNC_ENGINE_COMPAT_KEY, engine);
    // Photos of news, stars and sports come first unless an AI engine was picked by hand. This is such a pick.
    imgSyncMarkEnginePicked(localStorage, engine);
    if (localStorage.getItem('headingImageMode') === 'none') localStorage.setItem('headingImageMode', 'all');
  } catch { return false; }
  syncImageSkipUI(false);
  todayHomeShowEngine(engine);
  return true;
}

function todayHomeShowEngine(engine: string): void {
  imgSyncPaintEngine();
  const select = todayHomeImageSelect();
  if (select && select.value !== engine) select.value = engine;
  imgSyncNotify(IMG_SYNC_ENGINE_KEY, engine, 'today-home');
}

/** Puts the person's own settings back. An engine they changed by hand in the meantime is theirs and stays. */
export function todayHomeRestoreImages(): void {
  const before = todayHomeReadBefore();
  if (!before) return;
  try {
    localStorage.removeItem(TODAY_HOME_IMAGE_KEYS.before);
    if (localStorage.getItem(IMG_SYNC_ENGINE_KEY) !== before.applied) return;
    syncImageSkipUI(before.skipped);
    for (const key of TODAY_HOME_IMAGE_SETTINGS) {
      const value = before.values[key];
      if (typeof value === 'string') localStorage.setItem(key, value);
      else localStorage.removeItem(key);
    }
  } catch { return; }
  todayHomeShowEngine(before.shown);
}

/** The window opens on what was chosen in it last time. '' = never chosen. */
export function todayHomeLastImage(): string {
  try { return localStorage.getItem(TODAY_HOME_IMAGE_KEYS.last) || ''; } catch { return ''; }
}
export function todayHomeRememberImage(engine: string): void {
  try { localStorage.setItem(TODAY_HOME_IMAGE_KEYS.last, engine); } catch { /* only the memory is lost */ }
}

export const todayHomeIsCollect = (engine: string): boolean => engine === COLLECT_ENGINE_VALUE;
