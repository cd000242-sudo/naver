/**
 * [v2.11.422 owner 2026-12-02] "이미지만 초기화시킬 수 있게 해 주고, 기존 이미지가 있는 상태에서 수집하거나 생성하면
 * 기존 이미지를 바꾼다는 개념으로 해 줘."
 *
 * Real built app: the button empties the pictures and leaves the article, cancelling changes nothing, and
 * ImageManager.replaceImages makes a slot exactly the new pictures.
 */
import { test, expect, _electron as electron, ElectronApplication, Page } from '@playwright/test';
import path from 'path';
import { closeElectronTestSession, createElectronTestProfile, type ElectronTestProfile, waitForMainWindow } from './electronTestUtils';

let app: ElectronApplication;
let mainWindow: Page;
let testProfile: ElectronTestProfile;
let acceptDialog = true;
const dialogTexts: string[] = [];

test.beforeAll(async () => {
  testProfile = await createElectronTestProfile('bln-image-only-reset-e2e-');
  app = await electron.launch({
    args: [path.join(__dirname, '..', 'dist', 'main.js')],
    cwd: path.join(__dirname, '..'),
    timeout: 60_000,
    env: { ...process.env, ...testProfile.env, E2E_TEST: '1' },
  });
  mainWindow = await waitForMainWindow(app);
  mainWindow.on('dialog', (dialog) => {
    dialogTexts.push(dialog.message());
    void (acceptDialog ? dialog.accept() : dialog.dismiss());
  });
  await expect(mainWindow.locator('#refresh-posts-list-btn'))
    .toHaveAttribute('data-listener-added', 'true', { timeout: 45_000 });
});

test.afterAll(async () => {
  await closeElectronTestSession(app, testProfile);
});

test.setTimeout(120_000);

const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

async function seed(): Promise<void> {
  await mainWindow.evaluate((pixel: string) => {
    const w = window as any;
    w.currentStructuredContent = { selectedTitle: '초기화 확인용 글', headings: [{ title: '소제목 가' }, { title: '소제목 나' }] };
    w.ImageManager.clearImagesOnly();
    w.ImageManager.addImage('소제목 가', { filePath: pixel, previewDataUrl: pixel, heading: '소제목 가' });
    w.ImageManager.addImage('소제목 가', { filePath: pixel, previewDataUrl: pixel, heading: '소제목 가', note: 'second' });
    w.ImageManager.addImage('소제목 나', { filePath: pixel, previewDataUrl: pixel, heading: '소제목 나' });
  }, PIXEL);
}
const state = () => mainWindow.evaluate(() => {
  const w = window as any;
  return {
    images: w.ImageManager.getAllImages().length,
    firstSlot: w.ImageManager.getImages('소제목 가').length,
    title: w.currentStructuredContent?.selectedTitle ?? null,
    headings: (w.currentStructuredContent?.headings ?? []).length,
  };
});

test('버튼이 화면에 있고 이름이 "이미지만 초기화"다', async () => {
  await expect(mainWindow.locator('#images-only-reset-btn')).toHaveCount(1);
  await expect(mainWindow.locator('#images-only-reset-btn')).toContainText('이미지만 초기화');
});

test('취소하면 이미지가 그대로다', async () => {
  await seed();
  acceptDialog = false;
  dialogTexts.length = 0;
  await mainWindow.evaluate(() => (document.getElementById('images-only-reset-btn') as HTMLButtonElement).click());
  await expect.poll(() => dialogTexts.length, { timeout: 15_000 }).toBe(1);
  expect(dialogTexts[0]).toContain('이미지 3장');
  expect(dialogTexts[0]).toContain('글과 소제목은 그대로');
  expect(await state()).toEqual({ images: 3, firstSlot: 2, title: '초기화 확인용 글', headings: 2 });
});

test('확인하면 이미지만 비워지고 글과 소제목은 남는다', async () => {
  await seed();
  acceptDialog = true;
  await mainWindow.evaluate(() => (document.getElementById('images-only-reset-btn') as HTMLButtonElement).click());
  await expect.poll(async () => (await state()).images, { timeout: 15_000 }).toBe(0);
  expect(await state()).toEqual({ images: 0, firstSlot: 0, title: '초기화 확인용 글', headings: 2 });
});

test('비울 이미지가 없으면 묻지 않는다', async () => {
  dialogTexts.length = 0;
  await mainWindow.evaluate(() => {
    (window as any).ImageManager.clearImagesOnly();
    (document.getElementById('images-only-reset-btn') as HTMLButtonElement).click();
  });
  await mainWindow.waitForTimeout(500);
  expect(dialogTexts).toHaveLength(0);
});

test('칸 통째로 바꾸기: 두 장 있던 칸이 새 그림 한 장이 된다', async () => {
  await seed();
  const after = await mainWindow.evaluate((pixel: string) => {
    const w = window as any;
    w.ImageManager.replaceImages('소제목 가', [{ filePath: pixel, previewDataUrl: pixel, note: 'new' }]);
    const slot = w.ImageManager.getImages('소제목 가');
    return { count: slot.length, note: slot[0]?.note, other: w.ImageManager.getImages('소제목 나').length, total: w.ImageManager.getAllImages().length };
  }, PIXEL);
  expect(after).toEqual({ count: 1, note: 'new', other: 1, total: 2 });
});
