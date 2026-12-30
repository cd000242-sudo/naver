import path from 'node:path';
import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test';
import { closeElectronTestSession, createElectronTestProfile, waitForMainWindow, type ElectronTestProfile } from './electronTestUtils';

// [2026-12-30] Windows ended the screen's process when the PC ran out of memory. The window stayed white, every log line was sent to the
// dead screen and came back as a new error thousands of times over, and the user had to close a frozen program.
let app: ElectronApplication;
let profile: ElectronTestProfile;
let output = '';

test.beforeEach(async () => {
  output = '';
  profile = await createElectronTestProfile('bln-screen-recovery-');
  const root = path.join(__dirname, '..');
  app = await electron.launch({
    args: ['-r', path.join(__dirname, 'offscreenWindowHook.cjs'), path.join(root, 'dist', 'main.js')],
    cwd: root, timeout: 60_000, env: { ...process.env, ...profile.env },
  });
  app.process().stdout?.on('data', (chunk) => { output += String(chunk); });
  app.process().stderr?.on('data', (chunk) => { output += String(chunk); });
});
test.afterEach(async () => { await closeElectronTestSession(app, profile); });

/** Asked from the main process: the test tool gives up a page for good once its process has died. */
const screen = (): Promise<{ dead: boolean; buttons: number }> => app.evaluate(async ({ BrowserWindow }) => {
  const win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('index.html'))!;
  if (win.webContents.isCrashed() || win.webContents.isLoading()) return { dead: win.webContents.isCrashed(), buttons: 0 };
  return { dead: false, buttons: await win.webContents.executeJavaScript(`document.querySelectorAll('#refresh-posts-list-btn[data-listener-added="true"]').length`) };
});

test('a screen that died comes back by itself and working, without a flood of errors', async () => {
  const page = await waitForMainWindow(app);
  await expect(page.locator('#refresh-posts-list-btn')).toHaveAttribute('data-listener-added', 'true', { timeout: 45_000 });
  await app.evaluate(async ({ BrowserWindow }) => {
    const contents = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('index.html'))!.webContents;
    const gone = new Promise((resolve) => { contents.once('render-process-gone', resolve); });
    contents.forcefullyCrashRenderer();
    await gone;
    await new Promise((resolve) => { setTimeout(resolve, 300); });
    for (let i = 0; i < 5; i++) console.log('[Main] a line written while the screen is dead');
  });
  await expect.poll(screen, { timeout: 60_000, intervals: [500] }).toEqual({ dead: false, buttons: 1 });
  expect(output).toContain('[화면 되살리기]');
  expect(output.split('Error sending from webFrameMain').length - 1).toBeLessThan(20);
  expect(app.process().exitCode).toBeNull();
});
