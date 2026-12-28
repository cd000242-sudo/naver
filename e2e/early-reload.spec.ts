import fs from 'node:fs/promises';
import path from 'node:path';
import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test';
import { closeElectronTestSession, createElectronTestProfile, waitForMainWindow, type ElectronTestProfile } from './electronTestUtils';

// [2026-12-28] The first page counts as "loading" until the last web font file has answered. A reload in that time makes loadFile answer
// ERR_ABORTED; the app took that for a failed load and opened the same page again on top of the reload, and the whole program
// closed with an access violation (every time it happened on the release machine, 2.11.453 and 2.11.454 alike).
let app: ElectronApplication;
let profile: ElectronTestProfile;
let output = '';

test.beforeEach(async () => {
  output = '';
  profile = await createElectronTestProfile('bln-early-reload-');
  const root = path.join(__dirname, '..');
  const bootstrap = path.join(profile.root, 'slow-font-main.cjs');
  await fs.writeFile(bootstrap, `
    const root = ${JSON.stringify(root)};
    const electron = require('electron');
    electron.app.setAppPath(root);
    // The web font sheet answers at once, but a file it names takes long, as on a poor connection. That alone holds "loaded" back.
    electron.app.whenReady().then(() => electron.session.defaultSession.protocol.handle('https', (request) => {
      const { hostname } = new URL(request.url);
      if (hostname === 'fonts.gstatic.com') return new Promise((resolve) => { setTimeout(() => resolve(new Response('', { status: 404 })), 8000); });
      if (hostname === 'fonts.googleapis.com') {
        return new Response('html { background-image: url(https://fonts.gstatic.com/slow.png) !important; }', { headers: { 'content-type': 'text/css' } });
      }
      return electron.net.fetch(request, { bypassCustomProtocolHandlers: true });
    }));
    require('node:module').createRequire(root + '/package.json')(root + '/dist/main.js');
  `, 'utf8');
  app = await electron.launch({ args: [bootstrap], cwd: root, timeout: 60_000, env: { ...process.env, ...profile.env } });
  app.process().stdout?.on('data', (chunk) => { output += String(chunk); });
});
test.afterEach(async () => { await closeElectronTestSession(app, profile); });

test('a reload before the first page has finished keeps the app open and loads the page once', async () => {
  const page = await waitForMainWindow(app);
  await page.waitForTimeout(500);
  expect(output).not.toContain('HTML loaded successfully');
  await page.reload({ waitUntil: 'commit' });
  await expect(page.locator('#refresh-posts-list-btn')).toHaveAttribute('data-listener-added', 'true', { timeout: 45_000 });
  await expect(page.locator('.tab-button[data-tab="images"]')).toBeVisible();
  await expect.poll(() => output).toContain('HTML loaded successfully');
  expect(output).not.toContain('loadURL fallback');
  expect(app.process().exitCode).toBeNull();
});
