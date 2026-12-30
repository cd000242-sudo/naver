/**
 * [owner 2026-12-27] "Is it plain style by default? Let me choose": the 말끝 choice under the writing tone.
 *
 * Real built app: the drop-downs, the page ↔ dialog sync and the generate button are the app's own. Only the writer answers from a
 * script, so what is checked is the value that really arrives at it.
 */
import { test, expect, _electron as electron, ElectronApplication, Page } from '@playwright/test';
import path from 'path';
import { closeElectronTestSession, createElectronTestProfile, type ElectronTestProfile, waitForMainWindow } from './electronTestUtils';

let app: ElectronApplication;
let mainWindow: Page;
let testProfile: ElectronTestProfile;
const shotDir = process.env.E2E_SHOT_DIR || '';
const TONES = ['unified-tone-style', 'continuous-tone-style-select', 'continuous-modal-tone-style', 'ma-setting-tone'];

test.beforeAll(async () => {
  testProfile = await createElectronTestProfile('bln-ending-e2e-');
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

test('말투 칸 네 곳에 말끝 칸이 있고, 말투를 바꿔도 고른 말끝은 남는다', async () => {
  for (const id of TONES) await expect(mainWindow.locator(`#${id}-ending option`), id).toHaveCount(5);
  const values = await mainWindow.evaluate((ids) => ids.map((id) => {
    const tone = document.getElementById(id) as HTMLSelectElement;
    const ending = document.getElementById(`${id}-ending`) as HTMLSelectElement;
    const before = tone.value;
    ending.value = 'da';
    tone.selectedIndex = 1; // what a person does with the mouse
    const both = tone.value;
    ending.value = '';
    tone.selectedIndex = 0;
    return { before, both, after: tone.value };
  }), TONES);
  for (const { before, both, after } of values) {
    expect(before).not.toContain('+');
    expect(both).toMatch(/^[a-z_]+\+da$/);
    expect(after).not.toContain('+');
  }
});

test('"섞어서"를 고르면 대기열 이름에도 보이고, 값으로 되돌려진다', async () => {
  const seen = await mainWindow.evaluate(() => {
    const tone = document.getElementById('unified-tone-style') as HTMLSelectElement;
    const ending = document.getElementById('unified-tone-style-ending') as HTMLSelectElement;
    ending.value = 'mix';
    const value = tone.value;
    const label = ending.selectedOptions[0]?.textContent ?? '';
    tone.value = 'friendly';
    const cleared = ending.value;
    tone.value = value;
    const restored = ending.value;
    tone.value = 'friendly';
    return { value, label, cleared, restored };
  });
  expect(seen).toMatchObject({ value: 'friendly+mix', cleared: '', restored: 'mix' });
  expect(seen.label).toContain('~잖아요');
});

test('고른 말끝이 글쓰기까지 그대로 간다', async () => {
  await app.evaluate(({ ipcMain }) => {
    const handlers = (ipcMain as any)._invokeHandlers as Map<string, (...args: any[]) => unknown>;
    handlers.set('agent:status', async () => ({ success: true, status: { available: true, installed: true, loggedIn: true } }));
    handlers.set('automation:generateStructuredContent', async (_event: any, payload: any) => {
      (globalThis as any).__writerPayload = payload;
      return { success: true, content: { selectedTitle: '확인용 제목 하나를 적어 둔다', introduction: '확인용이다.', conclusion: '', hashtags: ['#확인'],
        bodyPlain: '첫 번째\n본문이다.', headings: [{ title: '첫 번째', content: '본문이다.' }] } };
    });
  });
  await mainWindow.evaluate(async () => {
    await (window as any).api.saveConfig({ primaryGeminiTextModel: 'agent-claude' });
    const radio = document.querySelector('input[name="primaryGeminiTextModel"][value="agent-claude"]') as HTMLInputElement;
    radio.disabled = false;
    radio.checked = true;
    const mode = document.getElementById('unified-content-mode') as HTMLInputElement;
    mode.value = 'homefeed';
    mode.dispatchEvent(new Event('change', { bubbles: true }));
    (document.querySelector('.tab-button[data-tab="unified"]') as HTMLElement).click();
    (document.querySelector('.publish-flow-card[data-flow="app"]') as HTMLElement).click();
    (window as any).switchGenerationTab('url');
    (document.querySelector('#tab-content-url .unified-url-input') as HTMLInputElement).value = 'https://example.com/article/1';
    const ending = document.getElementById('unified-tone-style-ending') as HTMLSelectElement;
    ending.value = 'da';
    ending.dispatchEvent(new Event('change', { bubbles: true }));
  });
  // The tone lives in the folded "고급 설정": its title has to say that the ending is chosen there.
  const ending = mainWindow.locator('#unified-tone-style-ending');
  const fold = mainWindow.locator('details').filter({ has: ending }).last();
  await expect(fold.locator('summary').first()).toContainText('말끝');
  await fold.evaluate((el: HTMLDetailsElement) => { el.open = true; });
  await expect(ending).toBeVisible();
  if (shotDir) await fold.screenshot({ path: path.join(shotDir, 'ending-choice.png') });
  await mainWindow.locator('#generate-from-url-btn').evaluate((el: HTMLButtonElement) => el.click());
  await expect.poll(() => app.evaluate(() => JSON.stringify((globalThis as any).__writerPayload ?? null)), { timeout: 40_000 }).toContain('+da"');
  const payload = await app.evaluate(() => (globalThis as any).__writerPayload);
  expect(JSON.stringify(payload)).toMatch(/"toneStyle":"friendly\+da"/);
});
