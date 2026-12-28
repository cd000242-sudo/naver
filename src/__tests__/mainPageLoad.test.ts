import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import { openMainPage, type PageWindow } from '../main/services/mainPageLoad';

const PAGE = process.platform === 'win32' ? 'C:\\앱\\index.html' : '/앱/index.html';
const aborted = () => Object.assign(new Error("ERR_ABORTED (-3) loading 'file:///index.html'"), { code: 'ERR_ABORTED', errno: -3 });
const refused = () => Object.assign(new Error("ERR_FAILED (-2) loading 'file:///index.html'"), { code: 'ERR_FAILED', errno: -2 });

function fakeWindow(loadFile: () => Promise<void>, loadURL: () => Promise<void> = async () => undefined) {
  const events = new EventEmitter();
  const state = { closed: false };
  const contents = Object.assign(events, { isDestroyed: () => state.closed });
  const window = { isDestroyed: () => state.closed, loadFile: vi.fn(loadFile), loadURL: vi.fn(loadURL), webContents: contents };
  return { window, state, events, open: (waitMs?: number) => { const lines: string[] = []; return openMainPage(window as unknown as PageWindow, PAGE, (line) => lines.push(line), waitMs).then((result) => ({ result, lines })); } };
}

describe('openMainPage', () => {
  it('opens the page once when nothing goes wrong', async () => {
    const page = fakeWindow(async () => undefined);
    expect((await page.open()).result).toBe('loaded');
    expect(page.window.loadURL).not.toHaveBeenCalled();
  });

  it('waits for a reload that took over and never opens the page a second time on top of it', async () => {
    const page = fakeWindow(async () => { setTimeout(() => page.events.emit('did-finish-load'), 20); throw aborted(); });
    expect((await page.open(2_000)).result).toBe('loaded');
    expect(page.window.loadURL).not.toHaveBeenCalled();
    expect(page.events.listenerCount('did-finish-load')).toBe(0);
  });

  it('opens the page again when the load was dropped and nothing took its place', async () => {
    const page = fakeWindow(async () => { throw aborted(); });
    expect((await page.open(20)).result).toBe('loaded');
    expect(page.window.loadURL).toHaveBeenCalledTimes(1);
    expect(page.events.listenerCount('did-finish-load')).toBe(0);
  });

  it('uses the encoded address at once when the path itself was refused', async () => {
    const page = fakeWindow(async () => { throw refused(); });
    expect((await page.open(60_000)).result).toBe('loaded');
    expect(page.window.loadURL).toHaveBeenCalledWith(expect.stringMatching(/^file:\/\/\/.*%EC%95%B1\/index\.html$/));
  });

  it('says closed, without an error, when the user shut the window meanwhile', async () => {
    const before = fakeWindow(async () => { before.state.closed = true; throw aborted(); });
    expect((await before.open()).result).toBe('closed');
    const during = fakeWindow(async () => { setTimeout(() => { during.state.closed = true; }, 5); throw aborted(); });
    expect((await during.open(30)).result).toBe('closed');
    const later = fakeWindow(async () => { throw refused(); }, async () => { later.state.closed = true; throw aborted(); });
    expect((await later.open()).result).toBe('closed');
    expect(before.window.loadURL).not.toHaveBeenCalled();
    expect(during.window.loadURL).not.toHaveBeenCalled();
  });

  it('tells both reasons when neither way works', async () => {
    const page = fakeWindow(async () => { throw refused(); }, async () => { throw new Error('ERR_FILE_NOT_FOUND'); });
    await expect(page.open()).rejects.toThrow(/HTML 로드 실패 .*ERR_FAILED.*ERR_FILE_NOT_FOUND/);
  });
});
