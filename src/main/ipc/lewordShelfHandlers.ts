// src/main/ipc/lewordShelfHandlers.ts
// [2026-12-29] The two keyword drawers of the first screen, and the member's own commission link.
// The screen cannot download by itself (CSP), and it names no address: the pages that are opened are built here.
import { app, BrowserWindow, clipboard, ipcMain, shell } from 'electron';
import axios from 'axios';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { LEWORD_SHELF_URLS, parseGoodsShelf, parseWordShelf, type LewordShelf } from '../../analytics/lewordShelf.js';
import { affiliateIssueUrl, affiliateLinkIn, isAffiliateLane } from '../../shared/affiliateIssue.js';
import { affiliateFoundIn, createAffiliateLinkWatch, type AffiliateFound } from '../services/affiliateLinkWatch.js';

export type LewordShelfKind = 'words' | 'goods';
export interface LewordShelfResult { readonly success: boolean; readonly shelf?: LewordShelf; readonly saved?: boolean; readonly message?: string }
export interface LewordShelfSource {
  readonly fetchJson: (url: string) => Promise<unknown>;
  readonly readSaved: (kind: LewordShelfKind) => Promise<unknown>;
  readonly writeSaved: (kind: LewordShelfKind, shelf: LewordShelf) => Promise<void>;
  readonly now: () => number;
}

const CACHE_TTL_MS = 30 * 60 * 1000;

function savedShelf(value: unknown): LewordShelf | null {
  const shelf = value as LewordShelf | null;
  return shelf && typeof shelf.builtAt === 'string' && Array.isArray(shelf.groups) && shelf.groups.length > 0 ? shelf : null;
}

export function createLewordShelfReader(source: LewordShelfSource): (kind: LewordShelfKind, force?: boolean) => Promise<LewordShelfResult> {
  const cache = new Map<LewordShelfKind, { readonly at: number; readonly shelf: LewordShelf }>();
  /** One board less is a shorter list, not an empty screen. */
  const optional = (url: string): Promise<unknown> => source.fetchJson(url).catch((error) => { console.warn('[LewordShelf] 자료 하나를 받지 못했습니다:', url, (error as Error)?.message); return null; });
  async function build(kind: LewordShelfKind): Promise<LewordShelf | null> {
    const urls = LEWORD_SHELF_URLS;
    if (kind === 'words') {
      const [picks, seats] = await Promise.all([source.fetchJson(urls.picks), optional(urls.seats)]);
      return parseWordShelf(picks, seats, source.now());
    }
    const [now, golden, coupang] = await Promise.all([optional(urls.affiliateNow), optional(urls.affiliateGolden), optional(urls.coupang)]);
    return parseGoodsShelf({ now, golden, coupang });
  }
  return async (kind, force = false) => {
    const kept = cache.get(kind);
    if (!force && kept && source.now() - kept.at < CACHE_TTL_MS) return { success: true, shelf: kept.shelf };
    let reason = '받은 파일에 키워드가 없습니다';
    try {
      const shelf = await build(kind);
      if (shelf) {
        cache.set(kind, { at: source.now(), shelf });
        await source.writeSaved(kind, shelf).catch((error) => console.warn('[LewordShelf] 받은 키워드를 저장하지 못했습니다:', (error as Error)?.message));
        return { success: true, shelf };
      }
    } catch (error) { reason = (error as Error)?.message ?? '알 수 없는 오류'; }
    console.warn('[LewordShelf] 키워드 수신 실패:', kind, reason);
    const saved = savedShelf(await source.readSaved(kind).catch(() => null));
    if (saved) return { success: true, shelf: saved, saved: true };
    return { success: false, message: `키워드를 받지 못했습니다. 인터넷 연결을 확인하고 다시 불러오기를 눌러 주세요. (${reason})` };
  };
}

/** Back in front of the browser the link was made in. */
export function showApp(sender: Electron.WebContents): void {
  const window = BrowserWindow.fromWebContents(sender);
  if (!window || window.isDestroyed()) return;
  if (window.isMinimized()) window.restore();
  // Windows keeps a window that asks for the front from behind a browser flashing in the taskbar. One moment on top is allowed.
  window.setAlwaysOnTop(true);
  window.show();
  window.focus();
  window.setAlwaysOnTop(false);
}

export function registerLewordShelfHandlers(): void {
  const inData = (name: string): string => path.join(app.getPath('userData'), name);
  const read = createLewordShelfReader({
    now: Date.now,
    fetchJson: async (url) => (await axios.get(url, { timeout: 20_000, maxRedirects: 3, maxContentLength: 12_000_000, headers: { Accept: 'application/json' }, validateStatus: (status) => status === 200 })).data,
    readSaved: async (kind) => JSON.parse(await fs.readFile(inData(`leword-shelf-${kind}.json`), 'utf8')),
    writeSaved: async (kind, shelf) => { await fs.writeFile(inData(`leword-shelf-${kind}.json`), JSON.stringify(shelf), 'utf8'); },
  });
  ipcMain.handle('leword:shelf', async (_event, kind?: unknown, force?: unknown): Promise<LewordShelfResult> => read(kind === 'goods' ? 'goods' : 'words', force === true));

  const spaceFile = (): string => inData('brandconnect-space.json');
  const readSpace = async (): Promise<string> => {
    try { return String(JSON.parse(await fs.readFile(spaceFile(), 'utf8'))?.space || ''); } catch { return ''; }
  };
  const keepSpace = async (found: AffiliateFound): Promise<AffiliateFound> => {
    if (found.space) await fs.writeFile(spaceFile(), JSON.stringify({ space: found.space }), 'utf8').catch((error) => console.warn('[Affiliate] 브랜드커넥트 번호를 저장하지 못했습니다:', (error as Error)?.message));
    return found;
  };
  const watch = createAffiliateLinkWatch({ readText: () => clipboard.readText(), now: Date.now, sleep: (ms) => new Promise((resolve) => { setTimeout(resolve, ms); }) });

  /**
   * `first` = the member's Brand Connect number is not known yet, so their front page opens instead of the search.
   * Where the word cannot go into the address it is put on the clipboard, ready to paste into the search box there. It also
   * takes the place of a link made earlier: the same product gives the same link, and copying it again has to be noticed.
   */
  ipcMain.handle('affiliate:open', async (_event, lane?: unknown, word?: unknown): Promise<{ success: boolean; first?: boolean; message?: string }> => {
    if (!isAffiliateLane(lane)) return { success: false, message: '모르는 제휴처입니다.' };
    const query = String(word ?? '').slice(0, 200);
    const space = lane === 'brandconnect' ? await readSpace() : '';
    const first = lane === 'brandconnect' && !space;
    try {
      if (first || lane === 'toss' || affiliateLinkIn(lane, clipboard.readText())) clipboard.writeText(query);
      await shell.openExternal(affiliateIssueUrl(lane, query, space));
      return { success: true, first };
    } catch (error) {
      return { success: false, message: `브라우저를 열지 못했습니다. (${(error as Error)?.message ?? ''})` };
    }
  });
  ipcMain.handle('affiliate:wait', async (event, lane?: unknown): Promise<AffiliateFound> => {
    if (!isAffiliateLane(lane)) return { stopped: 'cancelled' };
    const found = await keepSpace(await watch.wait(lane, readSpace()));
    if (found.link) showApp(event.sender);
    return found;
  });
  /** A link pasted by hand. */
  ipcMain.handle('affiliate:take', async (_event, lane?: unknown, text?: unknown): Promise<AffiliateFound> => (
    isAffiliateLane(lane) ? keepSpace(affiliateFoundIn(lane, String(text ?? ''), '') ?? {}) : {}
  ));
  ipcMain.handle('affiliate:stop', async (): Promise<void> => { watch.stop(); });
}
