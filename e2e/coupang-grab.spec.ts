import path from 'node:path';
import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test';
import { closeElectronTestSession, createElectronTestProfile, waitForMainWindow, type ElectronTestProfile } from './electronTestUtils';

/**
 * [2026-12-30] 「쿠팡 화면 가져오기」 under the link box of the real app. The browser and the clipboard are stand-ins: no Coupang page is opened and
 * the clipboard of this PC is not touched.
 */
let app: ElectronApplication;
let page: Page;
let profile: ElectronTestProfile;
const LINK = 'https://link.coupang.com/a/abc123';
const NAME = '한빛 스티커 제거제, 250ml, 1개';
const shot = (name: string) => (process.env.SHOT_DIR ? page.screenshot({ path: path.join(process.env.SHOT_DIR, `${name}.png`) }) : Promise.resolve());
const bar = () => page.locator('#coupang-grab-bar');
const url = () => page.locator('#unified-url-fields-container .unified-url-input').first();
const finish = (answer: unknown) => app.evaluate((_electron, next) => { (globalThis as any).finishWait(next); }, answer);
const opened = () => app.evaluate(() => (globalThis as any).openedLinks as string[]);

test.beforeAll(async () => {
  profile = await createElectronTestProfile('bln-coupang-grab-');
  app = await electron.launch({
    args: ['-r', path.join(__dirname, 'offscreenWindowHook.cjs'), path.join(__dirname, '..', 'dist', 'main.js')],
    cwd: path.join(__dirname, '..'), env: { ...process.env, ...profile.env },
  });
  await app.evaluate(({ ipcMain }) => {
    const handlers = (ipcMain as any)._invokeHandlers as Map<string, (...args: any[]) => unknown>;
    const world = globalThis as any;
    world.openedLinks = [];
    handlers.set('coupang:open', async (_event: unknown, link: string) => { world.openedLinks.push(link); return { success: true }; });
    handlers.set('coupang:wait', () => new Promise((resolve) => { world.finishWait = resolve; }));
    handlers.set('coupang:stop', async () => { world.finishWait({ ok: false, stopped: 'cancelled' }); });
  });
  page = await waitForMainWindow(app);
  await expect(page.locator('#refresh-posts-list-btn')).toHaveAttribute('data-listener-added', 'true', { timeout: 45_000 });
  await page.evaluate(() => {
    document.querySelector<HTMLButtonElement>('.tab-button[data-tab="unified"]')?.click();
    document.querySelector<HTMLElement>('.publish-flow-card[data-flow="app"]')?.click();
    (window as any).switchGenerationTab?.('url');
  });
});
test.afterAll(async () => { await closeElectronTestSession(app, profile); });
test.setTimeout(120_000);

test('the button stands only under a Coupang link, waits for the copy and fills the product name', async () => {
  await expect(bar()).toHaveCount(0);
  await url().fill('https://naver.me/5Ne');
  await expect(bar()).toHaveCount(0);
  await url().fill(LINK);
  await expect(bar()).toBeVisible();
  await url().scrollIntoViewIfNeeded();
  await shot('coupang_1_button');
  await bar().locator('.coupang-grab-go').click();
  await expect(bar().locator('kbd')).toHaveCount(2);
  expect(await opened()).toEqual([LINK]);
  await shot('coupang_2_waiting');
  await finish({ ok: true, name: NAME, price: '4,890원', questions: 3 });
  await expect(bar()).toContainText(`${NAME} · 4,890원 · 문의 답변 3개`);
  await expect(page.locator('#unified-keywords')).toHaveValue(NAME);
  await shot('coupang_3_done');
});

test('another product, a stop and an emptied box are all answered', async () => {
  await bar().locator('.coupang-grab-go').click();
  await expect(bar().locator('.coupang-grab-stop')).toBeVisible();
  await finish({ ok: false, stopped: 'other-product', name: '다른 상품' });
  await expect(bar().getByRole('alert')).toHaveText('링크와 다른 상품이 복사됐어요: 다른 상품');
  await bar().locator('.coupang-grab-go').click();
  await bar().locator('.coupang-grab-stop').click();
  await expect(bar()).toContainText(NAME);
  await url().fill('');
  await expect(bar()).toHaveCount(0);
});
