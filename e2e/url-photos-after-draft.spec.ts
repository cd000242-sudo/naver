/**
 * [owner 2026-12-27] "이거 url로 생성해도 풀오토발행처럼 바로가능하게": with the box ticked, an article made from an address goes
 * straight on to its photos, without the "who checks the photos" window when the writer's own subscription can do it.
 *
 * Real built app: the box on the address tab, the generate button, the draft fields, the collector's window and the picture manager
 * are the app's own. Only the writer, the photo search and the download answer from a script (no network, no model call).
 */
import { test, expect, _electron as electron, ElectronApplication, Page } from '@playwright/test';
import path from 'path';
import sharp from 'sharp';
import { closeElectronTestSession, createElectronTestProfile, type ElectronTestProfile, waitForMainWindow } from './electronTestUtils';

let app: ElectronApplication;
let mainWindow: Page;
let testProfile: ElectronTestProfile;
const shotDir = process.env.E2E_SHOT_DIR || '';
const BOX = '#semi-auto-collect-images-on-generate-url';
const TITLE = '확인용 인터뷰에서 나온 한마디';
const HEADINGS = ['첫 번째 이야기', '두 번째 이야기'];

async function shot(name: string): Promise<void> {
  if (shotDir) await mainWindow.screenshot({ path: path.join(shotDir, name) });
}

test.beforeAll(async () => {
  testProfile = await createElectronTestProfile('bln-url-photos-e2e-');
  app = await electron.launch({
    args: ['-r', path.join(__dirname, 'offscreenWindowHook.cjs'), path.join(__dirname, '..', 'dist', 'main.js')],
    cwd: path.join(__dirname, '..'),
    timeout: 60_000,
    env: { ...process.env, ...testProfile.env, E2E_TEST: '1' },
  });
  mainWindow = await waitForMainWindow(app);
  mainWindow.on('dialog', (dialog) => { void dialog.accept(); });
  await expect(mainWindow.locator('#generate-from-url-btn')).toHaveAttribute('data-listener-added', 'true', { timeout: 45_000 });
});

test.afterAll(async () => {
  await closeElectronTestSession(app, testProfile);
});

test.setTimeout(120_000);

// [owner 2026-12-31] "글생성할때 이미지 자동 수집 체크박스가 왜갑자기 없어졋니": it was shown on homefeed only.
test('사진 자동 수집 칸이 처음 화면(SEO)부터 쇼핑 커넥트를 뺀 모든 모드에서 보인다', async () => {
  await mainWindow.evaluate(() => {
    (document.querySelector('.tab-button[data-tab="unified"]') as HTMLElement).click();
    (document.querySelector('.publish-flow-card[data-flow="app"]') as HTMLElement).click();
    (window as any).switchGenerationTab('keyword');
    (window as any)._businessInfo = { name: '확인용 업체' }; // keeps the shop form from opening over the page
  });
  const box = mainWindow.locator('#semi-auto-collect-images-on-generate-container');
  await expect(mainWindow.locator('#unified-content-mode')).toHaveValue('seo');
  await expect(box).toBeVisible();
  for (const name of ['homefeed', 'mate', 'custom', 'business', 'seo']) {
    await mainWindow.locator(`.content-mode-btn[data-mode="${name}"]`).evaluate((el: HTMLElement) => el.click());
    await expect(mainWindow.locator('#unified-content-mode')).toHaveValue(name);
    await expect(box, name).toBeVisible();
    if (shotDir) await mainWindow.locator('#tab-content-keyword').screenshot({ path: path.join(shotDir, `photo-box-${name}.png`) });
  }
  // The button stays locked until a review category is picked; the lock is not what this checks.
  await mainWindow.locator('.content-mode-btn[data-mode="affiliate"]').evaluate((el: HTMLButtonElement) => { el.disabled = false; el.click(); });
  await expect(mainWindow.locator('#unified-content-mode')).toHaveValue('affiliate');
  await expect(box).toBeHidden();
  await mainWindow.locator('.content-mode-btn[data-mode="seo"]').evaluate((el: HTMLElement) => el.click());
  await expect(box).toBeVisible();
  await mainWindow.evaluate(() => { delete (window as any)._businessInfo; });
});

test('주소로 글을 만들면 묻는 창 없이 이어서 사진까지 채운다', async () => {
  const jpeg = await sharp({ create: { width: 960, height: 540, channels: 3, background: '#1d4ed8' } }).jpeg().toBuffer();
  await expect.poll(() => app.evaluate(() => 1).catch(() => 0), { timeout: 15_000 }).toBe(1);
  await app.evaluate(({ ipcMain }, { title, headings, picture }) => {
    // Set on the handler table itself: the app guards ipcMain.handle against a second registration of a channel.
    const handlers = (ipcMain as any)._invokeHandlers as Map<string, (...args: any[]) => unknown>;
    handlers.set('agent:status', async () => ({ success: true, status: { available: true, installed: true, loggedIn: true } }));
    handlers.set('automation:generateStructuredContent', async () => ({ success: true, content: {
      selectedTitle: title, title, introduction: '확인용 첫 문단입니다.', conclusion: '', hashtags: ['#확인'],
      bodyPlain: headings.map(h => `${h}\n${h} 본문입니다.`).join('\n\n'),
      headings: headings.map(h => ({ title: h, content: `${h} 본문입니다.` })),
    } }));
    handlers.set('issue:collectImages', async (_event: any, payload: any) => {
      (globalThis as any).__collectPayload = payload;
      const urls = payload.headings.map((h: any, i: number) => [h.title, [`https://example.com/photo-${i}.jpg`]]);
      return { success: true, images: Object.fromEntries(urls), candidates: {}, stats: { totalCandidates: 3, afterFilter: 3, cleanTotal: 3, aiPlanUsed: true, visionUsed: true } };
    });
    handlers.set('image:downloadAndSave', async (_event: any, url: string) => ({
      success: true, filePath: `C:\\e2e\\${url.split('/').pop()}`, savedToLocal: `C:\\e2e\\${url.split('/').pop()}`, previewDataUrl: picture,
    }));
  }, { title: TITLE, headings: HEADINGS, picture: `data:image/jpeg;base64,${jpeg.toString('base64')}` });

  await mainWindow.evaluate(async () => {
    localStorage.setItem('issueCollectCopyrightConsentV3', 'agreed');
    await (window as any).api.saveConfig({ primaryGeminiTextModel: 'agent-claude' });
    const radio = document.querySelector('input[name="primaryGeminiTextModel"][value="agent-claude"]') as HTMLInputElement;
    radio.disabled = false;
    radio.checked = true;
    const mode = document.getElementById('unified-content-mode') as HTMLInputElement;
    mode.value = 'homefeed';
    mode.dispatchEvent(new Event('change', { bubbles: true }));
    (document.querySelector('.tab-button[data-tab="unified"]') as HTMLElement).click();
    (document.querySelector('.publish-flow-card[data-flow="app"]') as HTMLElement).click(); // a new user starts on "bring a draft"
    (window as any).switchGenerationTab('url');
    (document.querySelector('#tab-content-url .unified-url-input') as HTMLInputElement).value = 'https://example.com/article/1';
  });

  const box = mainWindow.locator(BOX);
  await expect(box).toBeVisible();
  // A real click event on the page's own elements; the start-up windows of a fresh profile may still lie over them.
  await box.evaluate((el: HTMLInputElement) => { if (!el.checked) el.click(); });
  await expect(mainWindow.locator('#semi-auto-collect-images-on-generate')).toBeChecked();
  if (shotDir) await mainWindow.locator('#tab-content-url').screenshot({ path: path.join(shotDir, 'url-photos-1-box.png') });
  await mainWindow.locator('#generate-from-url-btn').evaluate((el: HTMLButtonElement) => el.click());

  await expect.poll(() => app.evaluate(() => (globalThis as any).__collectPayload ?? null), { timeout: 40_000 }).not.toBeNull();
  const payload = await app.evaluate(() => (globalThis as any).__collectPayload);
  expect(payload).toMatchObject({ title: TITLE, mainKeyword: TITLE, photoCheckMode: 'agent-claude', paidVisionCheck: false });
  expect(payload.headings.map((h: { title: string }) => h.title)).toEqual(expect.arrayContaining(HEADINGS));
  await expect(mainWindow.locator('#issue-vision-choice-overlay')).toHaveCount(0);

  await expect.poll(() => mainWindow.evaluate(headings => headings.map(h => (window as any).ImageManager.getImages(h).length), HEADINGS),
    { timeout: 20_000 }).toEqual([1, 1]);
  await expect(mainWindow.locator('#unified-generated-title')).toHaveValue(TITLE);
  await expect(mainWindow.locator('#generate-from-url-btn')).toBeEnabled({ timeout: 10_000 });
  await shot('url-photos-2-done.png');
});
