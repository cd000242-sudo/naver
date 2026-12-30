/** 「쿠팡 화면 가져오기」 (2026-12-30): the link opens in the person's own browser, they copy the page, and the app keeps the product's parts. */
import { clipboard, ipcMain, shell } from 'electron';
import { isCoupangLink } from '../../crawler/coupangLink.js';
import { parseCoupangPage, rememberCoupangPage } from '../../crawler/coupangPage.js';
import { createCoupangPageWatch } from '../services/coupangPageWatch.js';
import { showApp } from './lewordShelfHandlers.js';

export interface CoupangGrabbed {
  readonly ok: boolean;
  readonly stopped?: string;
  readonly name?: string;
  readonly price?: string;
  readonly questions?: number;
}

export function registerCoupangPageHandlers(): void {
  const watch = createCoupangPageWatch({ readText: () => clipboard.readText(), now: Date.now, sleep: (ms) => new Promise((resolve) => { setTimeout(resolve, ms); }) });

  ipcMain.handle('coupang:open', async (_event, raw?: unknown): Promise<{ success: boolean; message?: string }> => {
    const link = String(raw ?? '').trim();
    if (!isCoupangLink(link)) return { success: false, message: '쿠팡 링크가 아닙니다.' };
    try {
      // The same page copied again would look like no news.
      if (parseCoupangPage(clipboard.readText())) clipboard.writeText(link);
      await shell.openExternal(link);
      return { success: true };
    } catch (error) {
      return { success: false, message: `브라우저를 열지 못했습니다. (${(error as Error)?.message ?? ''})` };
    }
  });

  ipcMain.handle('coupang:wait', async (event, raw?: unknown): Promise<CoupangGrabbed> => {
    const link = String(raw ?? '').trim();
    if (!isCoupangLink(link)) return { ok: false, stopped: 'cancelled' };
    const found = await watch.wait(link);
    if ('stopped' in found) {
      if (found.stopped === 'other-product') showApp(event.sender);
      return { ok: false, stopped: found.stopped, name: found.name };
    }
    const { page } = found;
    rememberCoupangPage(link, page);
    showApp(event.sender);
    console.log(`[쿠팡 화면] 「${page.name}」 — 제품 정보 ${page.specs.length + page.detail.length}줄, 문의 답변 ${page.questions.length}개`);
    return { ok: true, name: page.name, price: page.price, questions: page.questions.length };
  });

  ipcMain.handle('coupang:stop', async (): Promise<void> => { watch.stop(); });
}
