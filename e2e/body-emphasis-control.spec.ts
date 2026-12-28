import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test';
import path from 'node:path';
import { createElectronTestProfile, closeElectronApp, closeElectronTestSession, openPublishTab, waitForMainWindow, type ElectronTestProfile } from './electronTestUtils';

let profile: ElectronTestProfile, app: ElectronApplication, page: Page;
async function launch() {
  app = await electron.launch({ args: [path.join(__dirname, '..', 'dist/main.js')], cwd: path.join(__dirname, '..'), env: { ...process.env, ...profile.env } });
  page = await waitForMainWindow(app);
  await expect(page.locator('#body-emphasis-select')).toBeEnabled({ timeout: 30000 });
  await openPublishTab(page);
}
test.beforeAll(async () => { profile = await createElectronTestProfile('bln-body-emphasis-'); await launch(); });
test.afterAll(async () => { await closeElectronTestSession(app, profile); });

test('emphasis choice reaches main config and the next publishing environment, then survives restart', async () => {
  const select = page.locator('#body-emphasis-select');
  await expect(select).toHaveValue('important');
  await page.locator('#unified-generated-content').fill('변경 중에도 보존할 원고입니다.');
  await select.selectOption('none');
  await expect(page.locator('#body-emphasis-status')).toContainText('저장 완료');
  await expect.poll(() => page.evaluate(async () => (await (window as any).api.getConfig()).bodyEmphasis)).toBe('none');
  expect(await app.evaluate(() => process.env.BLN_BODY_EMPHASIS)).toBe('none');
  await expect(page.locator('#unified-generated-content')).toHaveValue('변경 중에도 보존할 원고입니다.');
  await closeElectronApp(app); await launch();
  await expect(page.locator('#body-emphasis-select')).toHaveValue('none');
  expect(await app.evaluate(() => process.env.BLN_BODY_EMPHASIS)).toBe('none');
  for (const choice of ['profile', 'important']) {
    await page.locator('#body-emphasis-select').selectOption(choice);
    await expect(page.locator('#body-emphasis-status')).toContainText('저장 완료');
    expect(await app.evaluate(() => process.env.BLN_BODY_EMPHASIS)).toBe(choice);
  }
});

test('emphasis control is readable in a compact dark layout', async () => {
  await page.setViewportSize({ width: 700, height: 840 });
  await page.locator('#theme-mode-select').selectOption('dark');
  await page.locator('#right-toolbar-toggle').click();
  await page.locator('#body-emphasis-control').scrollIntoViewIfNeeded();
  await expect(page.locator('#body-emphasis-select')).toBeVisible();
  const box = (await page.locator('#body-emphasis-select').boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(700);
  await page.locator('#body-emphasis-control').screenshot({ path: path.join(__dirname, '..', 'tmp/body-emphasis-control.png') });
});
