import path from 'node:path';
import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test';
import { closeElectronTestSession, createElectronTestProfile, openPublishTab, waitForMainWindow, type ElectronTestProfile } from './electronTestUtils';

/**
 * [2026-12-30] The shop button opens the photo tab set to the shop's own work. That setting used to stay, so a travel or food post
 * started afterwards only showed the boxes for a job.
 */
let app: ElectronApplication;
let page: Page;
let profile: ElectronTestProfile;

test.beforeAll(async () => {
  profile = await createElectronTestProfile('bln-photo-return-');
  app = await electron.launch({
    args: ['-r', path.join(__dirname, 'offscreenWindowHook.cjs'), path.join(__dirname, '..', 'dist', 'main.js')],
    cwd: path.join(__dirname, '..'), env: { ...process.env, ...profile.env },
  });
  page = await waitForMainWindow(app);
  await expect(page.locator('#refresh-posts-list-btn')).toHaveAttribute('data-listener-added', 'true', { timeout: 45_000 });
  await openPublishTab(page);
  await page.locator('button.publish-flow-card[data-flow="app"]').click();
});
test.afterAll(async () => { await closeElectronTestSession(app, profile); });

const shot = async (name: string): Promise<void> => { if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` }); };
const pressShopButton = (): Promise<void> => page.evaluate(() => { document.getElementById('open-work-photos-btn')!.click(); });

test('every kind of post is in sight above the upload box, also after the shop button', async () => {
  await pressShopButton();
  const buttons = page.locator('#image-narrative-kind-buttons button');
  await expect(buttons).toHaveText(['알아서', '여행', '맛집', '카페', '숙소', '일상', '제품 후기', '우리 시공·작업', '우리 업체 홍보']);
  for (const button of await buttons.all()) await expect(button).toBeVisible();
  await expect(page.locator('#image-narrative-kind-buttons [aria-pressed="true"]')).toHaveText('우리 시공·작업');
  // Both read at one moment: the page is still scrolling to the tabs.
  const isAbove = await page.evaluate(() => {
    const boxOf = (id: string): DOMRect => document.getElementById(id)!.getBoundingClientRect();
    return boxOf('image-narrative-kind-buttons').bottom <= boxOf('image-narrative-drop-zone').top;
  });
  expect(isAbove).toBe(true);
  await page.waitForTimeout(800);
  await shot('1-after-shop-button');

  const [day, said, shop] = ['context-time', 'context-said', 'business-info-btn'].map((id) => page.locator(`#image-narrative-${id}`));
  await expect(said).toBeVisible();
  await expect(shop).toBeVisible();
  await buttons.filter({ hasText: '맛집' }).click();
  await expect(page.locator('#image-narrative-kind')).toHaveValue('food');
  await expect(day).toBeVisible();
  await expect(said).toBeHidden();
  await expect(shop).toBeHidden();
  await shot('2-food-picked');
});

test('the shop button does not decide over the next post', async () => {
  const kind = page.locator('#image-narrative-kind');
  const [day, said] = [page.locator('#image-narrative-context-time'), page.locator('#image-narrative-context-said')];
  const leaveAndComeBack = async (): Promise<void> => { await page.locator('#tab-keyword-btn').click(); await page.locator('#tab-image-btn').click(); };
  await page.locator('#tab-image-btn').click();
  await page.locator('#image-narrative-kind-buttons [data-photo-kind-pick=""]').click();
  await pressShopButton();
  await expect(kind).toHaveValue('work');
  // The tab that is already open: nothing changes.
  await page.locator('#tab-image-btn').click();
  await expect(kind).toHaveValue('work');
  await leaveAndComeBack();
  await expect(kind).toHaveValue('');
  await expect(day).toBeVisible();
  await expect(said).toBeHidden();
  await shot('3-tab-opened-again');

  // Another mode is another post as well.
  await pressShopButton();
  await expect(kind).toHaveValue('work');
  await page.evaluate(() => { document.querySelector<HTMLElement>('.content-mode-btn[data-mode="homefeed"]')!.click(); });
  await expect(kind).toHaveValue('');

  // A job that has been started stays, and so does a kind the person picked.
  await pressShopButton();
  await said.fill('아랫집에서 물 샌다고 난리예요');
  await leaveAndComeBack();
  await expect(kind).toHaveValue('work');
  await said.fill('');
  await page.locator('#image-narrative-kind-buttons [data-photo-kind-pick="travel"]').click();
  await leaveAndComeBack();
  await expect(kind).toHaveValue('travel');
});
