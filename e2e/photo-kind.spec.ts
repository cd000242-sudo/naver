import path from 'node:path';
import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test';
import { closeElectronTestSession, createElectronTestProfile, openPublishTab, waitForMainWindow, type ElectronTestProfile } from './electronTestUtils';

/**
 * [2026-12-30] 「사진으로 생성」 in the real app: the kind of post can be picked, a shop's photos bring up the shop form, the first
 * step only looks at the photos, and every photo lands under the heading the writer gave it. No engine is called: the main process
 * answers with a prepared plan and article.
 */
let app: ElectronApplication;
let page: Page;
let profile: ElectronTestProfile;

test.beforeAll(async () => {
  profile = await createElectronTestProfile('bln-photo-kind-');
  app = await electron.launch({
    args: ['-r', path.join(__dirname, 'offscreenWindowHook.cjs'), path.join(__dirname, '..', 'dist', 'main.js')],
    cwd: path.join(__dirname, '..'), env: { ...process.env, ...profile.env },
  });
  await app.evaluate(({ ipcMain }) => {
    const handlers = (ipcMain as any)._invokeHandlers as Map<string, (...args: any[]) => unknown>;
    (globalThis as any).asked = [];
    handlers.set('vision:infer-and-write', async (_event: unknown, payload: any) => {
      const ids: string[] = payload.images.map((image: any) => image.imageId);
      (globalThis as any).asked.push({ ...payload, images: ids });
      const result = (k: number) => ({ scene_type: 'work', location_hint: '욕실', food_items: [], mood_keywords: ['사실'], description_ko: `욕실 바닥 ${k + 1}`, confidence: 0.95, work_stage: ['before', 'during', 'after'][k], work_part: '욕실 바닥' });
      const plan = { mode: 'work', needsUserReview: false, warnings: [], sections: [{ heading: '작업 사진', imageRefs: ids, beats: ids }], orderedResults: ids.map((imageId, k) => ({ imageId, provider: 'gemini', latencyMs: 1, result: result(k) })) };
      if (payload.planOnly) return { success: true, plan, content: null, imageMap: {} };
      const picture = (id: string) => ({ blobId: id, heading: '' });
      return {
        success: true, plan,
        content: { selectedTitle: '부산 욕실 바닥 다시 깐 날', introduction: '첫 줄', conclusion: '끝 줄', bodyPlain: '본문', headings: [{ title: '걷어내고 보니', summary: '가\n\n나' }, { title: '새 타일을 깔고', summary: '다' }], hashtags: ['부산타일'] },
        imageMap: { '걷어내고 보니': [picture(ids[0]!), picture(ids[1]!)], '새 타일을 깔고': [picture(ids[2]!)] },
        cover: (globalThis as any).cover,
      };
    });
  });
  page = await waitForMainWindow(app);
  await expect(page.locator('#refresh-posts-list-btn')).toHaveAttribute('data-listener-added', 'true', { timeout: 45_000 });
  await openPublishTab(page);
  await page.locator('button.publish-flow-card[data-flow="app"]').click();
  await page.locator('#tab-image-btn').click();
});
test.afterAll(async () => { await closeElectronTestSession(app, profile); });

const asked = (): Promise<any[]> => app.evaluate(() => (globalThis as any).asked);

test('the shop form button shows for a shop\'s photos only', async () => {
  const kind = page.locator('#image-narrative-kind');
  const shop = page.locator('#image-narrative-business-info-btn');
  const word = page.locator('#image-narrative-search-word');
  const notes = page.locator('#image-narrative-notes-label');
  await expect(kind).toHaveValue('');
  await expect(shop).toBeHidden();
  await kind.selectOption('travel');
  await expect(shop).toBeHidden();
  await expect(word).toBeHidden();
  await expect(notes).not.toHaveText(/이 일에서 겪은 것/u);
  const [said, day] = [page.locator('#image-narrative-context-said'), page.locator('#image-narrative-context-time')];
  await expect(said).toBeHidden();
  await expect(day).toBeVisible();
  await kind.selectOption('work');
  await expect(shop).toBeVisible();
  await expect(word).toBeVisible();
  await expect(notes).toHaveText(/이 일에서 겪은 것/u);
  await expect(said).toBeVisible();
  for (const id of ['hard', 'after', 'less', 'paid']) await expect(page.locator(`#image-narrative-context-${id}`)).toBeVisible();
  await expect(page.locator('#image-narrative-context-place')).toHaveAttribute('placeholder', /아파트/u);
  await expect(day).toBeHidden();
  if (process.env.SHOT_DIR) { await kind.scrollIntoViewIfNeeded(); await page.screenshot({ path: `${process.env.SHOT_DIR}/photo-kind.png` }); await page.locator('#image-narrative-context-paid').scrollIntoViewIfNeeded(); await page.screenshot({ path: `${process.env.SHOT_DIR}/photo-kind-2.png` }); }
  await shop.click();
  await expect(page.locator('#business-global-modal')).toBeVisible();
  await page.locator('#business-global-modal-cancel').click();
  await kind.selectOption('');
  await expect(shop).toBeHidden();
});

test('the first step only looks, says what it saw, and the article puts each photo under its own heading', async () => {
  await page.evaluate(() => { (window as any)._businessInfo = { name: '한결타일', phone: '051-000-1234', blogOwner: 'agency' }; });
  // Three different pictures: the upload drops copies of one file.
  const files = await page.evaluate(() => ['#a33', '#3a3', '#33a'].map((color) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 64, height: 64 });
    const paint = canvas.getContext('2d')!;
    paint.fillStyle = color;
    paint.fillRect(0, 0, 64, 64);
    return canvas.toDataURL('image/png').split(',')[1]!;
  }));
  await page.locator('#image-narrative-file-input').setInputFiles(files.map((data, k) => ({ name: `job${k + 1}.png`, mimeType: 'image/png', buffer: Buffer.from(data, 'base64') })));
  await expect(page.locator('#image-narrative-thumbnail-grid img')).toHaveCount(3);
  // The cover the main process makes from the photos: a yellow square, so it cannot be mistaken for one of the three.
  const cover = await page.evaluate(() => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 80, height: 80 });
    const paint = canvas.getContext('2d')!;
    paint.fillStyle = '#fc0';
    paint.fillRect(0, 0, 80, 80);
    return canvas.toDataURL('image/jpeg');
  });
  await app.evaluate((_electron, url) => { (globalThis as any).cover = url; }, cover);
  await page.locator('#image-narrative-search-word').evaluate((input: HTMLInputElement) => { input.value = '욕실 방수공사 기간'; });
  await page.locator('#image-narrative-context-said').evaluate((input: HTMLInputElement) => { input.value = '아랫집에서 물 샌다고 난리예요'; });
  await page.locator('#image-narrative-infer-btn').click();
  await expect(page.locator('#image-narrative-kind option[value=""]')).toHaveText('알아서 (우리 시공·작업)');
  await expect(page.locator('#image-narrative-business-info-btn')).toBeAttached();
  const [first] = await asked();
  expect(first).toMatchObject({ planOnly: true, mode: 'auto' });

  await page.evaluate(() => document.dispatchEvent(new CustomEvent('imageNarrative:generate', { detail: { edits: {} } })));
  await expect.poll(async () => (await asked()).length).toBe(2);
  const second = (await asked())[1];
  expect(second.planOnly).toBeUndefined();
  expect(second).toMatchObject({ businessInfo: { name: '한결타일' }, searchWord: '욕실 방수공사 기간', context: { customerSaid: '아랫집에서 물 샌다고 난리예요' }, plan: { mode: 'work' } });
  await expect.poll(() => page.evaluate(() => (window as any).currentStructuredContent?.photoKind)).toBe('work');
  const placed = await page.evaluate(() => { const manager = (window as any).ImageManager; return ['걷어내고 보니', '새 타일을 깔고'].map((heading) => manager.getImages(heading).length); });
  expect(placed).toEqual([2, 1]);

  // The thumbnail slot is filled with that cover, and no photo of the article left its place for it.
  await expect.poll(() => page.evaluate(() => (window as any).ImageManager.getImage('🖼️ 썸네일')?.filePath)).toBe(cover);
  expect(await page.evaluate(() => (window as any).thumbnailPath)).toBe(cover);
  // Hidden, not closed: closing asks whether to stop, and that is another story.
  await page.evaluate(() => { document.getElementById('ai-progress-modal')!.style.display = 'none'; });
  await page.locator('.tab-button[data-tab="images"]').click();
  const slot = page.locator('#tab-images .prompt-item[data-heading-title*="썸네일"]').first();
  await expect(slot.locator('.generated-image img')).toHaveAttribute('src', cover, { timeout: 15_000 });
  if (process.env.SHOT_DIR) { await page.waitForTimeout(4_000); await slot.evaluate((card) => card.scrollIntoView({ block: 'start' })); await page.screenshot({ path: `${process.env.SHOT_DIR}/photo-cover.png` }); }
});
