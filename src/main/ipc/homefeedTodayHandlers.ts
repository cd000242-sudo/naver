// src/main/ipc/homefeedTodayHandlers.ts
// [2026-12-28] 첫 화면 「오늘의 홈판」 글감을 받아 오는 창구. 렌더러의 직접 fetch 는 CSP 에 걸린다(lewordBoardHandlers 와 같은 이유).
//
// The last good copy is kept on disk: the first screen must not be empty because the network was slow for a moment.
// The screen always gets the time of the copy it shows, so an old one is never passed off as new.

import { app, ipcMain } from 'electron';
import axios from 'axios';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { HOMEFEED_TODAY_URL, parseHomefeedToday, type HomefeedToday } from '../../analytics/homefeedToday.js';
import { createHomefeedPictureFinder, createPictureStore, type HomefeedPicture } from '../services/homefeedPictureFinder.js';

export interface HomefeedTodayResult {
  readonly success: boolean;
  readonly board?: HomefeedToday;
  /** True when the site could not be reached and the last saved copy is shown. */
  readonly saved?: boolean;
  readonly message?: string;
}

export interface HomefeedTodaySource {
  readonly fetchJson: () => Promise<unknown>;
  readonly readSaved: () => Promise<unknown>;
  readonly writeSaved: (value: unknown) => Promise<void>;
  readonly now: () => number;
}

/** The site's file changes at most every 15 minutes or so. */
const CACHE_TTL_MS = 10 * 60 * 1000;

export function createHomefeedTodayReader(source: HomefeedTodaySource): (force?: boolean) => Promise<HomefeedTodayResult> {
  let cache: { readonly at: number; readonly board: HomefeedToday } | null = null;
  return async (force = false) => {
    const now = source.now();
    if (!force && cache && now - cache.at < CACHE_TTL_MS) return { success: true, board: cache.board };
    let reason = '';
    try {
      const raw = await source.fetchJson();
      const board = parseHomefeedToday(raw, now);
      if (!board) throw new Error('글감 파일의 모양이 다릅니다');
      cache = { at: now, board };
      await source.writeSaved(raw).catch((error) => console.warn('[HomefeedToday] 받은 글감을 저장하지 못했습니다:', (error as Error)?.message));
      console.log(`[HomefeedToday] ✅ 글감 ${board.stories.length}개 (갱신 ${board.generatedAt})`);
      return { success: true, board };
    } catch (error) {
      reason = (error as Error)?.message ?? '알 수 없는 오류';
      console.warn('[HomefeedToday] 글감 수신 실패:', reason);
    }
    const saved = parseHomefeedToday(await source.readSaved().catch(() => null), now);
    if (saved && saved.stories.length > 0) return { success: true, board: saved, saved: true };
    return { success: false, message: `글감을 받지 못했습니다. 인터넷 연결을 확인하고 다시 불러오기를 눌러 주세요. (${reason})` };
  };
}

const BROWSER_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', 'Accept-Language': 'ko-KR,ko;q=0.9',
};
const PICTURE_WIDTH = 640;
/** Smaller than this is an icon or a logo. */
const PICTURE_MIN = 240;

async function shrinkPicture(buffer: Buffer): Promise<string | undefined> {
  const { default: sharp } = await import('sharp');
  const { width = 0, height = 0 } = await sharp(buffer).metadata();
  if (width < PICTURE_MIN || height < PICTURE_MIN / 2) return undefined;
  const jpeg = await sharp(buffer).rotate().resize({ width: PICTURE_WIDTH, withoutEnlargement: true }).flatten({ background: '#ffffff' }).jpeg({ quality: 74 }).toBuffer();
  return `data:image/jpeg;base64,${jpeg.toString('base64')}`;
}

const findPicture = createHomefeedPictureFinder({
  fetchText: async (url) => String((await axios.get(url, { timeout: 10_000, responseType: 'text', headers: BROWSER_HEADERS, maxContentLength: 4_000_000 })).data),
  articlePhoto: async (page) => (await (await import('../../crawler/issueHarness/sources/newsOgImageSource.js')).fetchArticleOgImage(page))?.image,
  fetchImage: async (url) => Buffer.from((await axios.get(url, { timeout: 10_000, responseType: 'arraybuffer', headers: BROWSER_HEADERS, maxContentLength: 12_000_000 })).data),
  shrink: shrinkPicture,
  ...createPictureStore(() => path.join(app.getPath('userData'), 'homefeed-pictures')),
});

export function registerHomefeedTodayHandlers(): void {
  const file = (): string => path.join(app.getPath('userData'), 'homefeed-today.json');
  const read = createHomefeedTodayReader({
    now: Date.now,
    fetchJson: async () => (await axios.get(HOMEFEED_TODAY_URL, {
      timeout: 15_000, maxRedirects: 3, headers: { Accept: 'application/json' }, validateStatus: (status) => status === 200,
    })).data,
    readSaved: async () => JSON.parse(await fs.readFile(file(), 'utf8')),
    writeSaved: async (value) => { await fs.writeFile(file(), JSON.stringify(value), 'utf8'); },
  });
  // The screen names a topic by id only: the words that are searched come from the file this process read itself.
  let shown: HomefeedToday | undefined;
  ipcMain.handle('homefeed:today', async (_event, force?: unknown): Promise<HomefeedTodayResult> => {
    const reply = await read(force === true);
    shown = reply.board ?? shown;
    return reply;
  });
  ipcMain.handle('homefeed:picture', async (_event, id?: unknown): Promise<HomefeedPicture | null> => {
    const story = shown?.stories.find((item) => item.id === id);
    return story ? findPicture(story) : null;
  });
}
