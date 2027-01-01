import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test';
import path from 'node:path';
import fs from 'node:fs/promises';
import { createElectronTestProfile, closeElectronApp, closeElectronTestSession, waitForMainWindow, type ElectronTestProfile } from './electronTestUtils';

let profile: ElectronTestProfile, app: ElectronApplication, page: Page;
// The connection row reports the real Codex CLI on the machine. The GitHub release runner has none, so the
// truthful state there is "설치 필요"; on the owner's PC (Codex installed and signed in) it must read "연결됨".
const codexIsOnThisMachine = process.env.GITHUB_ACTIONS !== 'true';
async function revealEngines() {
  const toggle = page.locator('[data-quick-toggle]');
  if (await toggle.getAttribute('aria-expanded') === 'false') await toggle.click();
  await expect(page.locator('.quick-agent-options')).toBeVisible();
}
async function launch() {
  app = await electron.launch({ args: [path.join(__dirname, '..', 'dist/main.js')], cwd: path.join(__dirname, '..'), env: { ...process.env, ...profile.env } });
  page = await waitForMainWindow(app);
  await expect(page.locator('[data-quick-agent="codex"]')).toBeEnabled({ timeout: 30000 });
}
test.beforeAll(async () => { profile = await createElectronTestProfile('bln-quick-agent-'); await launch(); });
test.afterAll(async () => { await closeElectronTestSession(app, profile); });

test('header selection persists through IPC, reaches the execution radio and survives restart', async () => {
  await page.evaluate(() => {
    const draft = document.getElementById('unified-generated-content') as HTMLTextAreaElement;
    draft.value = '이 원고는 에이전트를 바꿔도 보존됩니다.';
  });
  await revealEngines();
  await page.locator('[data-quick-agent="codex"]').click();
  await expect(page.locator('[data-quick-agent="codex"]')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => page.evaluate(async () => (await (window as any).api.getConfig()).primaryGeminiTextModel)).toBe('agent-codex');
  expect(await page.locator('input[name="primaryGeminiTextModel"][value="agent-codex"]').isChecked()).toBe(true);
  expect(await page.locator('#unified-generator').inputValue()).toBe('agent-codex');
  expect(await page.locator('#unified-generated-content').inputValue()).toBe('이 원고는 에이전트를 바꿔도 보존됩니다.');
  await closeElectronApp(app); await launch();
  await expect(page.locator('[data-quick-agent="codex"]')).toHaveAttribute('aria-pressed', 'true');
});

test('settings and header stay in sync and connection management opens without settings', async () => {
  await page.locator('#settings-button-fixed').click();
  await expect(page.locator('#settings-modal')).toBeVisible();
  await page.locator('input[name="primaryGeminiTextModel"][value="agent-gemini"]').check();
  await page.locator('#settings-agent-save').click();
  await expect(page.locator('#settings-modal')).not.toBeVisible();
  await expect(page.locator('[data-quick-agent="gemini"]')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => page.evaluate(async () => (await (window as any).api.getConfig()).primaryGeminiTextModel)).toBe('agent-gemini');
  await revealEngines();
  await page.locator('[data-quick-connect]').click();
  await expect(page.locator('#login-manage-dialog')).toBeVisible();
  await expect(page.locator('#settings-modal')).not.toBeVisible();
  const agent = page.locator('#login-manage-dialog [data-site="agent-codex"]');
  await expect(agent.locator('[data-action="install"]')).toBeVisible();
  await agent.locator('[data-action="check"]').click();
  await expect(agent).toContainText(codexIsOnThisMachine ? '현재 상태: 연결됨' : '현재 상태: 설치 필요');
  await page.locator('#login-manage-dialog [data-action="close"]').click();
  await page.locator('[data-quick-refresh]').click();
  await expect(page.locator('[data-quick-refresh]')).toBeEnabled();
  if (codexIsOnThisMachine) await expect(page.locator('[data-quick-agent="codex"]')).toContainText('연결됨');
});

test('short windows start with a compact summary, keyboard navigation returns there', async () => {
  const toggle = page.locator('[data-quick-toggle]');
  await page.setViewportSize({ width: 946, height: 820 });
  await revealEngines();
  await toggle.focus();
  await page.setViewportSize({ width: 946, height: 733 });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('.quick-agent-options')).toBeHidden();
  await expect(page.locator('[data-quick-refresh]')).toBeVisible();
  expect((await page.locator('#quick-agent-selector').boundingBox())!.height).toBeLessThan(95);
  await toggle.press('Enter');
  await expect(page.locator('.quick-agent-options')).toBeVisible();
  await page.locator('[data-quick-agent="codex"]').press('Escape');
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
});

test('header controls remain reachable in cream, dark and narrow layouts', async () => {
  await fs.mkdir(path.join(__dirname, '..', 'tmp'), { recursive: true });
  for (const [theme, width] of [['cream', 920], ['dark', 920], ['cream', 640]] as const) {
    await page.setViewportSize({ width, height: 820 });
    await page.locator('#theme-mode-select').selectOption(theme);
    await revealEngines();
    await page.evaluate(() => window.scrollTo(0, 0));
    const root = await page.locator('#quick-agent-selector').boundingBox();
    const badge = await page.locator('#left-status-badges').boundingBox();
    expect(root!.y).toBeGreaterThanOrEqual(badge!.y + badge!.height);
    const apiControl = page.locator('[data-quick-agent="claude-api"]');
    await expect(apiControl).toBeVisible();
    await expect(apiControl).toContainText('종량제');
    const apiBounds = await apiControl.boundingBox();
    expect(apiBounds!.x + apiBounds!.width).toBeLessThanOrEqual(width);
    for (const provider of ['claude', 'codex', 'gemini', 'muse', 'muse-code']) {
      const control = page.locator(`[data-quick-agent="${provider}"]`);
      const bounds = await control.boundingBox();
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
      await control.click();
      await expect(control).toHaveAttribute('aria-pressed', 'true');
      await expect(control).toBeEnabled();
      await revealEngines();
      if (provider === 'muse-code') {
        await expect(control).toContainText('Muse Code');
        await expect(control).toHaveCSS('background-color', 'rgb(19, 83, 150)');
        await expect(control).toHaveCSS('color', 'rgb(255, 255, 255)');
        await expect(page.locator('#unified-generator')).toHaveValue('muse-code');
        await expect(page.locator('input[name="primaryGeminiTextModel"][value="muse-code"]')).toBeChecked();
        await expect.poll(() => page.evaluate(async () => (await (window as any).api.getConfig()).defaultAiProvider)).toBe('muse-code');
      }
      if (provider === 'muse') {
        await expect(control).toContainText('Muse 웹');
        await expect(control).toHaveCSS('background-color', 'rgb(113, 56, 173)');
        await expect(control).toHaveCSS('color', 'rgb(255, 255, 255)');
        await expect(page.locator('#unified-generator')).toHaveValue('muse-web');
        await expect(page.locator('input[name="primaryGeminiTextModel"][value="muse-web"]')).toBeChecked();
        await expect.poll(() => page.evaluate(async () => (await (window as any).api.getConfig()).defaultAiProvider)).toBe('muse-web');
      }
    }
    await page.locator('[data-quick-connect]').click();
    await expect(page.locator('#login-manage-dialog')).toBeVisible();
    await page.locator('#login-manage-dialog [data-action="close"]').click();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: path.join(__dirname, '..', 'tmp', `quick-agent-${theme}-${width}.png`) });
  }
});

test('collapsed tools return the header width and leave every quick control clickable', async () => {
  await page.setViewportSize({ width: 920, height: 820 });
  await page.evaluate(() => window.scrollTo(0, 0));
  const selector = page.locator('#quick-agent-selector');
  const expandedWidth = (await selector.boundingBox())!.width;
  await page.locator('#right-toolbar-toggle').click();
  await expect(page.locator('#right-floating-buttons')).toBeHidden();
  expect((await selector.boundingBox())!.width).toBeGreaterThan(expandedWidth + 200);
  await revealEngines();
  await page.locator('[data-quick-agent="codex"]').click();
  await expect(page.locator('[data-quick-agent="codex"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('[data-quick-connect]').click();
  await expect(page.locator('#login-manage-dialog')).toBeVisible();
  await page.locator('#login-manage-dialog [data-action="close"]').click();
  await selector.screenshot({ path: path.join(__dirname, '..', 'tmp', 'quick-agent-preview.png') });
});
