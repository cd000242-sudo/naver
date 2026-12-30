import path from 'node:path';
import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test';
import { closeElectronTestSession, createElectronTestProfile, openPublishTab, waitForMainWindow, type ElectronTestProfile } from './electronTestUtils';

/**
 * [2026-12-30, owner: "remember my shop even after an update"] The real app twice on one user folder, which is what an update leaves
 * alone: the form saved in the first run is there in the second, and the way from it to one's own photos works.
 */
let profile: ElectronTestProfile;
/** What a customer weighs before calling (2026-12-31). */
const WEIGHED = [['#bgm-price', '줄눈 15만 원부터, 부가세 포함'], ['#bgm-no-call', '실리콘만 떴으면 직접 바르셔도 돼요'], ['#bgm-check-first', '물을 쓸 때만 새는지'], ['#bgm-aftercare', '1년 안에 또 새면 다시 봐 드려요']] as const;
const start = async (): Promise<{ app: ElectronApplication; page: Page }> => {
  const app = await electron.launch({
    args: ['-r', path.join(__dirname, 'offscreenWindowHook.cjs'), path.join(__dirname, '..', 'dist', 'main.js')],
    cwd: path.join(__dirname, '..'), env: { ...process.env, ...profile.env },
  });
  const page = await waitForMainWindow(app);
  await expect(page.locator('#refresh-posts-list-btn')).toHaveAttribute('data-listener-added', 'true', { timeout: 45_000 });
  await openPublishTab(page);
  return { app, page };
};
const shot = async (page: Page, name: string): Promise<void> => { if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` }); };

test('the shop form comes back after the app was closed, and leads to the photos of one\'s own work', async () => {
  profile = await createElectronTestProfile('bln-shop-kept-');
  const first = await start();
  await first.page.evaluate(() => (document.getElementById('open-business-info-btn') as HTMLButtonElement).click());
  const form = first.page.locator('#business-global-modal');
  await expect(form).toBeVisible();
  await first.page.locator('#bgm-name').fill('한결타일');
  await first.page.locator('#bgm-phone').fill('051-000-1234');
  await first.page.locator('#bgm-region').fill('부산');
  await first.page.locator('#bgm-extra').fill('욕실 · 현관 · 베란다 타일');
  for (const [id, text] of WEIGHED) await first.page.locator(id).fill(text);
  await first.page.locator('#bgm-price').scrollIntoViewIfNeeded();
  await shot(first.page, 'shop-form-weighed');
  await first.page.locator('#business-global-modal-save').click();
  await expect(form).toBeHidden();
  await first.app.close();

  const { app, page } = await start();
  try {
    await expect.poll(() => page.evaluate(() => (window as any)._businessInfo?.name)).toBe('한결타일');
    await expect(page.locator('#open-business-info-btn')).toHaveText('🏢 한결타일 · 업체 정보 고치기');
    await page.locator('button.publish-flow-card[data-flow="app"]').click();
    // Nothing is asked again: the form is full already.
    await page.locator('.content-mode-btn[data-mode="business"]').click();
    await expect(page.locator('#business-global-modal')).toBeHidden();
    await page.locator('#open-business-info-btn').click();
    await expect(page.locator('#bgm-phone')).toHaveValue('051-000-1234');
    await expect(page.locator('#bgm-extra')).toHaveValue('욕실 · 현관 · 베란다 타일');
    for (const [id, text] of WEIGHED) await expect(page.locator(id)).toHaveValue(text);
    await page.locator('#business-global-modal-cancel').click();
    const photos = page.locator('#open-work-photos-btn');
    await expect(photos).toBeVisible();
    await photos.scrollIntoViewIfNeeded();
    await shot(page, 'shop-mode');
    await photos.click();
    await expect(page.locator('#image-narrative-kind')).toHaveValue('work');
    await expect(page.locator('#image-narrative-search-word')).toBeVisible();
    await expect(page.locator('#image-narrative-business-info-btn')).toHaveText('🏢 한결타일 · 업체 정보 고치기');
    await expect(page.locator('#image-narrative-notes-label')).toHaveText(/이 일에서 겪은 것/u);
    await page.locator('#image-narrative-kind').scrollIntoViewIfNeeded();
    await shot(page, 'shop-photos');
  } finally { await closeElectronTestSession(app, profile); }
});
