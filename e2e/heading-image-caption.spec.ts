import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test';
import path from 'node:path';
import fs from 'node:fs/promises';
import { createElectronTestProfile, closeElectronTestSession, waitForMainWindow, type ElectronTestProfile } from './electronTestUtils';

let app: ElectronApplication, page: Page, profile: ElectronTestProfile, files: string[], capture: string;
const heading = '사진을 소개합니다';
const body = `소개글입니다.\n\n## ${heading}\n서로 다른 두 장의 사진을 설명합니다.`;
test.beforeAll(async () => {
  profile = await createElectronTestProfile('bln-heading-caption-');
  capture = path.join(profile.root, 'publish-capture.ndjson');
  files = [path.join(profile.root, 'photo-a.png'), path.join(profile.root, 'photo-b.png')];
  const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  await Promise.all(files.map(file => fs.writeFile(file, pixel)));
  app = await electron.launch({ args: [path.join(__dirname, '..', 'dist/main.js')], cwd: path.join(__dirname, '..'), env: { ...process.env, ...profile.env, E2E_PUBLISH_CAPTURE_FILE: capture } });
  page = await waitForMainWindow(app);
  page.on('dialog', dialog => { void dialog.dismiss(); });
  await expect(page.locator('#refresh-posts-list-btn')).toHaveAttribute('data-listener-added', 'true', { timeout: 45000 });
});
test.afterAll(async () => { await closeElectronTestSession(app, profile); });

test('selected photo sources remain separate across switching, rerender and an intercepted publish', async () => {
  test.setTimeout(90000);
  await page.evaluate(({ heading, body, files }) => {
    const w = window as any;
    w.currentStructuredContent = { selectedTitle: '사진 출처 보존 테스트', introduction: '소개글입니다.', bodyPlain: body, content: body, headings: [{ title: heading, content: '서로 다른 두 장의 사진을 설명합니다.' }], hashtags: [] };
    w.ImageManager.clearImagesOnly(); w.ImageManager.setHeadings([heading]);
    w.displayImageHeadingsWithPrompts([{ title: heading, prompt: 'Photo source example' }]);
    files.forEach(filePath => w.ImageManager.addImage(heading, { heading, filePath, provider: 'local' }));
    w.updatePromptItemsWithImages(w.ImageManager.getAllImages());
    (document.getElementById('unified-generated-title') as HTMLInputElement).value = '사진 출처 보존 테스트';
    (document.getElementById('unified-generated-content') as HTMLTextAreaElement).value = body;
  }, { heading, body, files });
  await page.locator('.tab-button[data-tab="images"]').click();
  const card = page.locator('#prompts-container .prompt-item').filter({ has: page.locator('.heading-title-pure', { hasText: heading }) });
  const input = card.locator('.heading-image-source-caption-input');
  await expect(input).toBeVisible(); await input.fill('사진 제공: 첫 번째 작가');
  expect(await page.evaluate(title => ({ images: (window as any).ImageManager.getImages(title).map((image: any) => ({ caption: image.caption, captionTouched: image.captionTouched, heading: image.heading })), status: document.querySelector('.heading-image-caption-status')?.textContent }), heading)).toMatchObject({ images: [{ caption: '사진 제공: 첫 번째 작가' }, {}] });
  await card.locator('.grid-image-item').nth(1).click(); await expect(input).toHaveValue('');
  await input.fill('출처: 두 번째 작가');
  await card.locator('.grid-image-item').nth(0).click(); await expect(input).toHaveValue('사진 제공: 첫 번째 작가');
  expect(await page.evaluate(() => (window as any).imageManagementGeneratedImages.map((image: any) => image.caption))).toEqual(['사진 제공: 첫 번째 작가', '출처: 두 번째 작가']);
  await page.evaluate(() => { const w = window as any; w.updatePromptItemsWithImages(w.ImageManager.getAllImages()); });
  await expect(input).toHaveValue('사진 제공: 첫 번째 작가');
  await card.locator('.heading-image-source-caption').screenshot({ path: path.join(__dirname, '..', 'tmp/heading-image-caption-preview.png') });

  await page.evaluate(() => {
    const fields: Record<string, string> = { 'naver-id': 'e2e-runtime', 'naver-password': 'not-a-real-password', 'unified-publish-mode': 'draft' };
    for (const [id, value] of Object.entries(fields)) {
      const element = document.getElementById(id) as HTMLInputElement;
      element.value = value;
      element.dispatchEvent(new Event('input', { bubbles: true }));
      element.dispatchEvent(new Event('change', { bubbles: true }));
    }
    const skipImages = document.getElementById('unified-skip-images') as HTMLInputElement | null;
    if (skipImages) skipImages.checked = false;
    document.getElementById('semi-auto-publish-btn')!.click();
  });
  let payload: any;
  await expect(async () => {
    const lines = (await fs.readFile(capture, 'utf8')).trim().split(/\r?\n/);
    payload = JSON.parse(lines.at(-1)!).payload;
    expect(payload.generatedImages.filter((image: any) => image.heading === heading).map((image: any) => image.caption)).toEqual(['사진 제공: 첫 번째 작가', '출처: 두 번째 작가']);
  }).toPass({ timeout: 45000 });
});
