/**
 * [owner 2026-12-16] "어느 부분을 캡처하고 이미지를 들고 오는지 보여줘야 신뢰가 간다."
 *
 * Real built app, image tab "AI 자동 수집": the progress window shows each picture as it arrives, the covers of
 * other blogs appear as references that are not counted, and the cancel button stops the running collection.
 * The collector itself is replaced by a scripted one (no network, no model call); the progress event, the window,
 * the row of pictures and the cancel channel are the app's own.
 */
import { test, expect, _electron as electron, ElectronApplication, Page } from '@playwright/test';
import path from 'path';
import sharp from 'sharp';
import { closeElectronTestSession, createElectronTestProfile, type ElectronTestProfile, waitForMainWindow } from './electronTestUtils';

let app: ElectronApplication;
let mainWindow: Page;
let testProfile: ElectronTestProfile;
const shotDir = process.env.E2E_SHOT_DIR || '';

async function thumb(background: string): Promise<string> {
  const jpeg = await sharp({ create: { width: 320, height: 180, channels: 3, background } }).jpeg().toBuffer();
  return `data:image/jpeg;base64,${jpeg.toString('base64')}`;
}
async function shot(name: string): Promise<void> {
  if (shotDir) await mainWindow.screenshot({ path: path.join(shotDir, name) });
}

test.beforeAll(async () => {
  testProfile = await createElectronTestProfile('bln-collect-live-view-e2e-');
  app = await electron.launch({
    args: ['-r', path.join(__dirname, 'offscreenWindowHook.cjs'), path.join(__dirname, '..', 'dist', 'main.js')],
    cwd: path.join(__dirname, '..'),
    timeout: 60_000,
    env: { ...process.env, ...testProfile.env, E2E_TEST: '1' },
  });
  mainWindow = await waitForMainWindow(app);
  mainWindow.on('dialog', (dialog) => { void dialog.accept(); });
  await expect(mainWindow.locator('#refresh-posts-list-btn'))
    .toHaveAttribute('data-listener-added', 'true', { timeout: 45_000 });
});

test.afterAll(async () => {
  await closeElectronTestSession(app, testProfile);
});

test.setTimeout(120_000);

test('진행 창에 가져온 사진과 참고한 표지가 뜨고, 취소가 수집을 멈춘다', async () => {
  const steps = [
    { percent: 6, message: '🔎 다른 블로그 표지 조사: "확인용 주제"' },
    { percent: 8, message: '🔎 참고한 표지', preview: { id: 'ref-1', kind: 'reference', label: '참고한 표지 · 다른 블로그', thumb: await thumb('#6b7280') } },
    { percent: 10, message: '🖼️ 표지로 찾는 장면: 네 사람이 한 화면에 모인 장면' },
    { percent: 30, message: '🎬 방송 장면 캡처', preview: { id: 'scene-1', kind: 'scene', label: '방송 장면 · 확인용 채널 「확인용 영상」 2분 13초', thumb: await thumb('#1d4ed8'), heading: '소제목 가' } },
    { percent: 45, message: '📰 기사 사진', preview: { id: 'photo-1', kind: 'photo', label: '기사 사진 · 확인용 신문', thumb: await thumb('#b45309'), heading: '소제목 나', placed: true } },
  ];

  // V8 can reject the first main-process evaluate ("Promise was collected", shown as "Execution context was destroyed")
  // when a startup GC runs before the inspector reply. Ask a harmless question until the main process answers first.
  await expect.poll(() => app.evaluate(() => 1).catch(() => 0), { timeout: 15_000 }).toBe(1);
  // The scripted collector registers itself with the app's own cancel registry, so the real issue:cancelCollect stops it.
  await app.evaluate(({ ipcMain }, scripted) => {
    const cache = (globalThis as any).__e2eModuleCache as Record<string, { exports: any }>;
    const key = Object.keys(cache).find(name => name.replace(/\\/g, '/').endsWith('/main/services/issueCollectCancel.js'));
    if (!key) throw new Error('issueCollectCancel module is not loaded');
    const { trackIssueCollect } = cache[key].exports;
    // Set on the handler table itself: the app guards ipcMain.handle against a second registration of a channel.
    (ipcMain as any)._invokeHandlers.set('issue:collectImages', async (event: any) => {
      const controller = new AbortController();
      const release = trackIssueCollect(event.sender, controller);
      for (const step of scripted) {
        if (controller.signal.aborted) break;
        event.sender.send('issue:collectProgress', step);
        await new Promise(resolve => setTimeout(resolve, 150));
      }
      await new Promise<void>((resolve) => {
        if (controller.signal.aborted) return resolve();
        controller.signal.addEventListener('abort', () => resolve(), { once: true });
        setTimeout(resolve, 90_000);
      });
      release();
      (globalThis as any).__collectLiveViewCancelled = controller.signal.aborted;
      return {
        success: true, cancelled: controller.signal.aborted, images: {}, candidates: {},
        stats: { totalCandidates: 2, afterFilter: 2, cleanTotal: 2, aiPlanUsed: true },
      };
    });
  }, steps);

  await mainWindow.evaluate(() => {
    const w = window as any;
    localStorage.setItem('issueCollectCopyrightConsentV3', 'agreed');
    w.currentStructuredContent = {
      selectedTitle: '확인용 주제',
      headings: [{ title: '소제목 가', content: '가 본문' }, { title: '소제목 나', content: '나 본문' }],
    };
    const box = document.getElementById('prompts-container') as HTMLElement;
    box.innerHTML = ['소제목 가', '소제목 나']
      .map(title => `<div class="prompt-item" data-heading-title="${title}"><div class="prompt-text">${title} 장면</div></div>`).join('');
    (document.getElementById('image-title') as HTMLInputElement).value = '확인용 주제';
  });

  // The button is wired several start-up steps after the readiness mark in beforeAll, so on a busy machine a first press can
  // come too early. Press until the question appears; the button is disabled while a collection is running.
  const caption = mainWindow.locator('[data-issue-vision-pick="caption"]');
  await expect(async () => {
    await mainWindow.evaluate(() => (document.getElementById('ai-auto-collect-save-btn') as HTMLButtonElement).click());
    await expect(caption).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 45_000 });
  await caption.click();

  const gallery = mainWindow.locator('#ai-progress-photos');
  await expect(gallery).toContainText('가져온 사진 2장', { timeout: 20_000 });
  await expect(gallery).toContainText('참고한 표지 1개 (가져오지 않음)');
  await expect(mainWindow.locator('#ai-progress-log')).toContainText('표지로 찾는 장면');
  await shot('live-view-1-progress.png');

  await mainWindow.locator('#ai-progress-cancel').click();
  await expect.poll(() => app.evaluate(() => (globalThis as any).__collectLiveViewCancelled), { timeout: 15_000 }).toBe(true);
  await expect(mainWindow.locator('#images-log-output')).toContainText('수집을 취소했습니다', { timeout: 15_000 });
  await shot('live-view-2-cancelled.png');
});
