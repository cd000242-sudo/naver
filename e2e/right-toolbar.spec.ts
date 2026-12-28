import path from 'node:path';
import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test';
import { closeElectronTestSession, createElectronTestProfile, openPublishTab, waitForMainWindow, type ElectronTestProfile } from './electronTestUtils';

// [2026-10-11 사장님] "환경 설정 버튼이 찌그러졌다 — 안쪽 스크롤 없이 스크롤 따라다니게, 조화롭게 정리."
let app: ElectronApplication;
let page: Page;
let profile: ElectronTestProfile;

test.beforeAll(async () => {
  profile = await createElectronTestProfile('bln-right-toolbar-');
  app = await electron.launch({ args: [path.join(__dirname, '..', 'dist/main.js')], cwd: path.join(__dirname, '..'), env: { ...process.env, ...profile.env } });
  page = await waitForMainWindow(app);
  await expect(page.locator('#refresh-posts-list-btn')).toHaveAttribute('data-listener-added', 'true', { timeout: 45_000 });
});
test.afterAll(async () => { await closeElectronTestSession(app, profile); });

async function toolbarBoxes() {
  return page.evaluate(() => {
    const bar = document.getElementById('right-floating-buttons')!;
    const items = Array.from(bar.children).filter((el) => (el as HTMLElement).offsetParent !== null && el.classList.contains('floating-btn'))
      .map((el) => { const r = el.getBoundingClientRect(); return { id: el.id, x: r.x, y: r.y, width: r.width, height: r.height }; });
    const r = bar.getBoundingClientRect();
    return { items, bar: { x: r.x, y: r.y, width: r.width, height: r.height, scrollHeight: bar.scrollHeight, clientHeight: bar.clientHeight } };
  });
}

test('every toolbar button has the same size, nothing is squeezed, and there is no inner scroll box', async () => {
  for (const size of [[1280, 860], [900, 680]] as const) {
    await app.evaluate(({ BrowserWindow }, [w, h]) => {
      BrowserWindow.getAllWindows().find((win) => win.webContents.getURL().includes('index.html'))?.setSize(w, h);
    }, size);
    await page.locator('.tab-button[data-tab="images"]').focus();
    await page.keyboard.press('Enter');
    // [2026-10-13] The physical cursor can sit where #launch-leword-btn lands; its :hover scale(1.05) then reads
    //   as 37.8px (gate 10/13 failed on exactly that). Park the pointer in the corner before measuring.
    await page.mouse.move(2, 2);
    await page.waitForTimeout(400);
    const { items, bar } = await toolbarBoxes();
    expect(items.length).toBeGreaterThanOrEqual(5);
    for (const item of items) {
      expect(Math.abs(item.height - 36), item.id).toBeLessThanOrEqual(1);
      expect(Math.abs(item.width - items[0].width), item.id).toBeLessThanOrEqual(1);
    }
    for (let i = 1; i < items.length; i += 1) expect(items[i].y - (items[i - 1].y + items[i - 1].height)).toBeGreaterThanOrEqual(4);
    expect(bar.scrollHeight).toBeLessThanOrEqual(bar.clientHeight + 1);
    // 위쪽 바로가기 줄 아래에서 시작하고, 오른쪽 끝은 그 줄과 맞는다.
    const cost = (await page.locator('#reopen-price-info-btn').boundingBox())!;
    expect(bar.y).toBeGreaterThanOrEqual(cost.y + cost.height);
    expect(Math.abs((bar.x + bar.width) - (cost.x + cost.width))).toBeLessThanOrEqual(2);
    // 아래 메인 풀오토 이미지 설정 버튼과 겹치지 않는다.
    const main = (await page.locator('#heading-image-setting-btn').boundingBox())!;
    expect(items[items.length - 1].y + items[items.length - 1].height).toBeLessThan(main.y);
    // 스크롤해도 같은 자리.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const after = await toolbarBoxes();
    expect(Math.abs(after.bar.y - bar.y)).toBeLessThanOrEqual(1);
  }
  await page.screenshot({ path: path.join(__dirname, '../tmp/right-toolbar.png') });
});

test('a short viewport keeps all tools reachable without covering image settings', async () => {
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find(item => item.webContents.getURL().includes('index.html'))!;
    win.webContents.setZoomFactor(1);
    win.setContentSize(900, 600);
  });
  await page.evaluate(() => {
    document.querySelectorAll<HTMLElement>('#right-floating-buttons > .floating-btn').forEach(button => {
      button.style.display = 'flex';
    });
  });
  await expect(page.locator('#right-toolbar-toggle')).toBeInViewport({ ratio: 1 });
  await page.mouse.move(2, 2);
  await page.waitForTimeout(400); // Existing toolbar resize transition is 300ms.
  const bar = (await page.locator('#right-floating-buttons').boundingBox())!;
  const imageSettings = (await page.locator('#heading-image-setting-btn').boundingBox())!;
  expect(bar.y + bar.height).toBeLessThan(imageSettings.y);
  const lastTool = page.locator('#launch-leword-btn');
  await lastTool.scrollIntoViewIfNeeded();
  // Windows display scaling can clip a fractional pixel at the scroll area's edge.
  await expect(lastTool).toBeInViewport({ ratio: 0.98 });
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows().find(item => item.webContents.getURL().includes('index.html'))!.setContentSize(1280, 860);
  });
});

test('toolbar and bottom tools collapse with keyboard and remember their state after reload', async () => {
  const toggle = page.locator('#right-toolbar-toggle');
  const toolbar = page.locator('#right-floating-buttons');
  const imageSettings = page.locator('#heading-image-setting-btn');
  const aiButton = page.locator('#ai-assistant-btn');
  // The picture settings button belongs to the publish and image tabs; the app opens on another one.
  await openPublishTab(page);
  await expect(imageSettings).toBeVisible();
  await expect(aiButton).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  const before = (await toolbar.boundingBox())!;
  await toggle.focus();
  await page.keyboard.press('Enter');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toolbar).toBeHidden();
  await expect(imageSettings).toBeAttached();
  await expect(imageSettings).toBeHidden();
  await expect(aiButton).toBeHidden();
  await expect(page.locator('#image-shortcut-btn')).toBeVisible();
  await expect(page.locator('#publish-shortcut-btn')).toBeVisible();
  // Switching tabs must not re-show the bottom button while tools are collapsed.
  await page.locator('.tab-button[data-tab="unified"]').focus();
  await page.keyboard.press('Enter');
  await page.locator('.tab-button[data-tab="images"]').focus();
  await page.keyboard.press('Enter');
  await expect(imageSettings).toBeHidden();
  await toggle.focus();
  expect(await page.evaluate(({ x, y }) => {
    return !document.elementFromPoint(x, y)?.closest('#right-floating-buttons');
  }, { x: before.x + 20, y: before.y + 20 })).toBe(true);
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => !!document.activeElement?.closest('#right-floating-buttons, #heading-image-setting-btn, #ai-assistant-btn'))).toBe(false);
  await page.reload();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toolbar).toBeHidden();
  await expect(imageSettings).toBeAttached();
  await expect(imageSettings).toBeHidden();
  await expect(aiButton).toBeHidden();
  await openPublishTab(page);
  await expect(imageSettings).toBeHidden();
  await page.screenshot({ path: path.join(__dirname, '../tmp/right-toolbar-collapsed.png') });
  await toggle.focus();
  await page.keyboard.press('Space');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(toolbar).toBeVisible();
  await expect(imageSettings).toBeVisible();
  await expect(aiButton).toBeVisible();
  await page.screenshot({ path: path.join(__dirname, '../tmp/right-toolbar-expanded.png') });
});
