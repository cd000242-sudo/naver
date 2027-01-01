import path from 'node:path';
import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test';
import { closeElectronTestSession, createElectronTestProfile, openPublishTab, waitForMainWindow, type ElectronTestProfile } from './electronTestUtils';

/**
 * [2027-01-01] The photos of 「사진으로 생성」 in the real app: dragged, moved with the arrows, one picked as the thumbnail - and what the
 * main process is asked for is what stands on the screen. No engine is called.
 */
let app: ElectronApplication;
let page: Page;
let profile: ElectronTestProfile;
const COLORS = ['#b4453c', '#3f8f5b', '#3d64b0', '#b08a2e', '#7c4fa3'];
const cards = () => page.locator('#image-narrative-thumbnail-grid .photo-arrange-card');
const names = (): Promise<string[]> => cards().locator('img').evaluateAll((all) => all.map((one) => (one as HTMLImageElement).alt.replace('.png', '')));
const shot = async (name: string): Promise<void> => { if (!process.env.SHOT_DIR) return; await page.waitForTimeout(900); await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` }); };

test.beforeAll(async () => {
  profile = await createElectronTestProfile('bln-photo-arrange-');
  app = await electron.launch({
    args: ['-r', path.join(__dirname, 'offscreenWindowHook.cjs'), path.join(__dirname, '..', 'dist', 'main.js')],
    cwd: path.join(__dirname, '..'), env: { ...process.env, ...profile.env },
  });
  await app.evaluate(({ ipcMain }) => {
    const handlers = (ipcMain as any)._invokeHandlers as Map<string, (...args: any[]) => unknown>;
    (globalThis as any).asked = [];
    handlers.set('vision:infer-and-write', async (_event: unknown, payload: any) => {
      (globalThis as any).asked.push({ arrange: payload.arrange, names: payload.images.map((image: any) => String(image.imageId).split('.png')[0]) });
      return { success: false, message: '시험이라 여기서 멈춤' };
    });
  });
  page = await waitForMainWindow(app);
  await expect(page.locator('#refresh-posts-list-btn')).toHaveAttribute('data-listener-added', 'true', { timeout: 45_000 });
  await openPublishTab(page);
  await page.locator('button.publish-flow-card[data-flow="app"]').click();
  await page.locator('#tab-image-btn').click();
  const files = await page.evaluate((colors) => colors.map((color, index) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 320, height: 240 });
    const paint = canvas.getContext('2d')!;
    paint.fillStyle = color;
    paint.fillRect(0, 0, 320, 240);
    paint.fillStyle = '#fff';
    paint.font = '700 120px sans-serif';
    paint.fillText('ABCDE'[index]!, 118, 165);
    return canvas.toDataURL('image/png').split(',')[1]!;
  }), COLORS);
  await page.locator('#image-narrative-file-input').setInputFiles(files.map((data, k) => ({ name: `${'abcde'[k]}.png`, mimeType: 'image/png', buffer: Buffer.from(data, 'base64') })));
  await expect(cards()).toHaveCount(5);
});
test.afterAll(async () => { await closeElectronTestSession(app, profile); });

test('photos are put in order and one becomes the thumbnail; the order and the pick reach the main process', async () => {
  const says = page.locator('.photo-arrange-says');
  await expect(says).toContainText('그대로 두면 앱이 놓습니다');
  await cards().nth(3).dragTo(cards().nth(0));
  await expect.poll(names).toEqual(['d', 'a', 'b', 'c', 'e']);
  await cards().nth(1).getByRole('button', { name: '2번 사진을 뒤로' }).click();
  await expect.poll(names).toEqual(['d', 'b', 'a', 'c', 'e']);
  // The arrow keeps the focus of the photo that moved: the same key moves it once more.
  await page.keyboard.press('Enter');
  await expect.poll(names).toEqual(['d', 'b', 'c', 'a', 'e']);
  await cards().nth(2).getByRole('button', { name: '3번 사진을 대표 사진으로' }).click();
  await expect(says).toHaveText('이 순서대로 첫 소제목부터 넣습니다. 대표 사진(썸네일): 3번');
  await expect(page.locator('.photo-arrange-bar')).toHaveCount(1);
  await cards().first().scrollIntoViewIfNeeded();
  await shot('photo-arrange-light');
  // The mouse still rests on the button that was just pressed: its white letters need the green behind them.
  const picked = cards().nth(2).locator('.photo-arrange-pick');
  await picked.hover();
  await expect.poll(() => picked.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(0, 135, 60)');
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  await shot('photo-arrange-dark');
  await page.evaluate(() => document.documentElement.removeAttribute('data-theme'));

  await page.locator('#image-narrative-infer-btn').click();
  const asked = (): Promise<any[]> => app.evaluate(() => (globalThis as any).asked);
  await expect.poll(async () => (await asked()).length).toBe(1);
  const [first] = await asked();
  expect(first.names).toEqual(['d', 'b', 'c', 'a', 'e']);
  expect(first.arrange.keepOrder).toBe(true);
  expect(String(first.arrange.coverId)).toMatch(/^c\.png/u);
});

test('the first order comes back, and a removed photo is no longer the thumbnail', async () => {
  await page.evaluate(() => (window as any).aiProgressModal?.hide?.());
  await page.locator('.photo-arrange-undo').click();
  await expect.poll(names).toEqual(['a', 'b', 'c', 'd', 'e']);
  await expect(page.locator('.photo-arrange-undo')).toHaveCount(0);
  await expect(page.locator('.photo-arrange-says')).toContainText('대표 사진(썸네일): 3번');
  await cards().nth(2).getByRole('button', { name: '이미지 제거' }).click();
  await expect(cards()).toHaveCount(4);
  await expect(page.locator('.photo-arrange-says')).toContainText('「대표」를 누르면');
});
