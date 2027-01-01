// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { mountQuickAgentSelector } from '../renderer/modules/quickAgentSelector';
import type { AgentLoginStatusReply } from '../renderer/utils/agentLoginState';

const views: Array<{ destroy: () => void }> = [];
afterEach(() => { views.splice(0).forEach(view => view.destroy()); vi.useRealTimers(); document.body.replaceChildren(); });
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(finish => { resolve = finish; });
  return { promise, resolve };
}
function setup(model = 'agent-claude', failInitialRead = false) {
  document.body.innerHTML = `<section id="quick"></section><button id="settings-button-fixed"></button>
    <input type="radio" name="primaryGeminiTextModel" value="claude-opus">
    <input type="radio" name="primaryGeminiTextModel" value="claude-sonnet"><input id="unified-generator"><span id="nav-text-engine-status"></span>
    <input type="radio" name="primaryGeminiTextModel" value="agent-claude" checked>
    <input type="radio" name="primaryGeminiTextModel" value="agent-codex">
    <input type="radio" name="primaryGeminiTextModel" value="muse-web">
    <input type="radio" name="primaryGeminiTextModel" value="muse-code">
    <input type="radio" name="primaryGeminiTextModel" value="agent-gemini"><button id="open-login-manage"></button>`;
  let config = { primaryGeminiTextModel: model, defaultAiProvider: model };
  const api = {
    getConfig: vi.fn(async () => ({ ...config })),
    saveConfig: vi.fn(async (patch) => { config = { ...config, ...patch }; return config; }),
    agentStatus: vi.fn(async (_provider?: string): Promise<AgentLoginStatusReply> => ({ success: true, status: { installed: true, loggedIn: true, available: true } })),
  };
  if (failInitialRead) api.getConfig.mockRejectedValueOnce(new Error('private read error'));
  const root = document.getElementById('quick')!;
  const view = mountQuickAgentSelector(root, api);
  views.push(view);
  const button = (provider: string) => root.querySelector<HTMLButtonElement>(`[data-quick-agent="${provider}"]`)!;
  return { api, root, view, button, setConfig: (value: string) => { config = { primaryGeminiTextModel: value, defaultAiProvider: value }; } };
}

describe('main quick agent selection', () => {
  it('summarizes the selected engine on short screens without saving and returns focus on Escape', async () => {
    const size = vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList);
    try {
      const c = setup('agent-codex');
      await c.view.refresh();
      const toggle = c.root.querySelector<HTMLButtonElement>('[data-quick-toggle]')!;
      expect(toggle).toBeTruthy();
      const group = c.root.querySelector<HTMLElement>('.quick-agent-options')!;
      expect(toggle.getAttribute('aria-controls')).toBe(group.id);
      expect(toggle.getAttribute('aria-expanded')).toBe('false');
      expect(toggle.textContent).toMatch(/Codex.*연결됨.*변경/);
      expect(group.hidden).toBe(true);
      expect(c.root.querySelector<HTMLButtonElement>('[data-quick-refresh]')!.hidden).toBe(false);
      toggle.focus();
      toggle.click();
      toggle.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      expect(group.hidden).toBe(true);
      toggle.click();
      expect(group.hidden).toBe(false);
      expect(toggle.getAttribute('aria-expanded')).toBe('true');
      c.button('claude').focus();
      c.button('claude').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      expect(group.hidden).toBe(true);
      expect(document.activeElement).toBe(toggle);
      expect(c.api.saveConfig).not.toHaveBeenCalled();
      toggle.click();
      c.button('claude').click();
      await vi.waitFor(() => expect(toggle.textContent).toContain('Claude Code'));
      expect(group.hidden).toBe(true);
      expect(c.api.saveConfig).toHaveBeenCalledTimes(1);
      toggle.click();
      c.button('codex').click();
      const editor = document.createElement('textarea');
      document.body.append(editor);
      editor.focus();
      await vi.waitFor(() => expect(toggle.textContent).toContain('Codex'));
      expect(document.activeElement).toBe(editor);
    } finally { size.mockRestore(); }
  });

  it('keeps paid usage notices and connection errors in view while collapsed', async () => {
    const c = setup('claude-opus');
    await c.view.refresh();
    const toggle = c.root.querySelector<HTMLButtonElement>('[data-quick-toggle]')!;
    if (toggle.getAttribute('aria-expanded') === 'true') toggle.click();
    expect(toggle.textContent).toMatch(/종량제.*키 필요/);
    expect(c.root.querySelector('[role="status"]')!.textContent).toContain('청구');
    expect(c.root.querySelector('[role="status"]')!.closest('[hidden]')).toBeNull();
    c.api.getConfig.mockRejectedValueOnce(new Error('private'));
    await c.view.refresh();
    expect(c.root.querySelector('[role="status"]')!.textContent).toContain('불러오지 못했습니다');
  });

  it('retries the initial engine read from the visible refresh control', async () => {
    const c = setup('agent-codex', true);
    const toggle = c.root.querySelector<HTMLButtonElement>('[data-quick-toggle]')!;
    const retry = c.root.querySelector<HTMLButtonElement>('[data-quick-refresh]')!;
    await vi.waitFor(() => expect(retry.disabled).toBe(false));
    expect(toggle.textContent).toContain('확인 못 함');
    expect(c.button('codex').disabled).toBe(true);
    retry.click();
    await vi.waitFor(() => expect(toggle.textContent).toContain('Codex'));
    expect(c.button('codex').disabled).toBe(false);
    expect(c.api.saveConfig).not.toHaveBeenCalled();
  });

  it('selects metered Opus with only the two engine fields and no Claude Code login', async () => {
    const c = setup('agent-codex');
    c.api.getConfig.mockImplementation(async () => ({
      primaryGeminiTextModel: c.api.saveConfig.mock.calls.length ? 'claude-opus' : 'agent-codex',
      defaultAiProvider: c.api.saveConfig.mock.calls.length ? 'claude' : 'agent-codex', claudeApiKey: 'private-api-material',
    }));
    await c.view.refresh();
    expect(c.button('claude-api').textContent).toContain('종량제');
    expect(c.button('claude-api').textContent).toContain('키 등록');
    c.api.agentStatus.mockClear();
    c.button('claude-api').click();
    await vi.waitFor(() => expect(c.button('claude-api').getAttribute('aria-pressed')).toBe('true'));
    expect(c.api.saveConfig).toHaveBeenCalledExactlyOnceWith({ primaryGeminiTextModel: 'claude-opus', defaultAiProvider: 'claude' });
    expect(c.api.agentStatus).not.toHaveBeenCalled();
    expect((document.getElementById('unified-generator') as HTMLInputElement).value).toBe('claude');
    expect(document.querySelector<HTMLInputElement>('input[value="claude-opus"]')!.checked).toBe(true);
    expect(c.root.innerHTML).not.toContain('private-api-material');
  });
  it.each(['claude-sonnet', 'claude-opus-5-5', 'claude-opus-5-6'])('preserves saved %s across a subscription round trip', async model => {
    const c = setup(model);
    const read = c.api.getConfig.getMockImplementation()!;
    c.api.getConfig.mockImplementation(async () => ({ ...await read(), claudeApiKey: 'key' }));
    await c.view.refresh();
    expect(c.button('claude-api').getAttribute('aria-pressed')).toBe('true');
    expect(document.querySelector<HTMLInputElement>('input[value="agent-claude"]')!.checked).toBe(false);
    expect(c.api.saveConfig).not.toHaveBeenCalled();
    c.button('codex').click();
    await vi.waitFor(() => expect(c.button('codex').getAttribute('aria-pressed')).toBe('true'));
    c.button('claude-api').click();
    await vi.waitFor(() => expect(c.button('claude-api').getAttribute('aria-pressed')).toBe('true'));
    expect(c.api.saveConfig).toHaveBeenLastCalledWith({ primaryGeminiTextModel: model, defaultAiProvider: 'claude' });
  });
  it('keeps the previous selection and links to settings if no usable API key is saved', async () => {
    const c = setup(); await c.view.refresh();
    const open = vi.fn(); document.getElementById('settings-button-fixed')!.addEventListener('click', open);
    expect(c.button('claude-api').textContent).toContain('키 필요');
    c.button('claude-api').click();
    await vi.waitFor(() => expect(open).toHaveBeenCalledOnce());
    expect(c.api.saveConfig).not.toHaveBeenCalled();
    expect(c.button('claude').getAttribute('aria-pressed')).toBe('true');
  });
  it('switches from Muse web to the independent CLI writing engine', async () => {
    const c = setup('muse-web');
    await c.view.refresh();
    expect(c.button('muse-code').textContent).toContain('Muse Code');
    c.button('muse-code').click();
    await vi.waitFor(() => expect(c.api.saveConfig).toHaveBeenCalledWith({
      primaryGeminiTextModel: 'muse-code', defaultAiProvider: 'muse-code',
    }));
    await vi.waitFor(() => expect(c.button('muse-code').getAttribute('aria-pressed')).toBe('true'));
    expect(c.button('muse').getAttribute('aria-pressed')).toBe('false');
    expect((document.getElementById('unified-generator') as HTMLInputElement).value).toBe('muse-code');
    expect(document.querySelector<HTMLInputElement>('input[value="muse-code"]')!.checked).toBe(true);
  });
  it('keeps a restored Muse selection readable on a white background before its status is available', async () => {
    const sheet = document.createElement('style');
    sheet.textContent = readFileSync('public/quick-agent-selector.css', 'utf8');
    document.head.append(sheet);
    try {
      const c = setup('muse-web');
      await c.view.refresh();
      const muse = c.button('muse');
      expect(muse.getAttribute('aria-pressed')).toBe('true');
      expect(muse.textContent).toContain('Muse 웹');
      expect(muse.querySelector<HTMLElement>('.quick-agent-active')!.hidden).toBe(false);
      expect((document.getElementById('unified-generator') as HTMLInputElement).value).toBe('muse-web');
      expect(c.api.saveConfig).not.toHaveBeenCalled();
      // White labels require a non-transparent provider color even when the probe is unavailable.
      for (const button of c.root.querySelectorAll<HTMLElement>('[data-quick-agent]')) {
        const color = getComputedStyle(button).getPropertyValue('--quick-agent-color').trim();
        expect(color, button.dataset.quickAgent).toMatch(/^#[\da-f]{6}$/i);
        const [r, g, b] = color.slice(1).match(/../g)!.map(component => parseInt(component, 16) / 255)
          .map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
        expect(1.05 / (0.05 + 0.2126 * r + 0.7152 * g + 0.0722 * b)).toBeGreaterThanOrEqual(4.5);
      }
    } finally { sheet.remove(); }
  });
  it('explicitly rechecks connection status without changing the selected engine or saving settings', async () => {
    const c = setup(); await c.view.refresh();
    c.api.agentStatus.mockClear();
    const pending = deferred<AgentLoginStatusReply>();
    c.api.agentStatus.mockReturnValue(pending.promise);
    const refresh = c.root.querySelector<HTMLButtonElement>('[data-quick-refresh]')!;
    expect(refresh).not.toBeNull(); refresh.click();
    expect(refresh.disabled).toBe(true);
    expect(c.button('codex').textContent).toContain('확인 중');
    expect(c.api.agentStatus).toHaveBeenCalledWith('codex', { forceRefresh: true });
    pending.resolve({ success: true, status: { installed: true, loggedIn: true, available: true } });
    await vi.waitFor(() => expect(refresh.disabled).toBe(false));
    expect(c.button('codex').textContent).toContain('연결됨');
    expect(c.button('claude').getAttribute('aria-pressed')).toBe('true');
    expect(c.api.saveConfig).not.toHaveBeenCalled();
  });
  it('restores the saved selection and displays all connection states without saving', async () => {
    const c = setup('agent-codex'); await c.view.refresh();
    expect(c.button('codex').getAttribute('aria-pressed')).toBe('true');
    expect(c.root.textContent).toContain('연결됨'); expect(c.api.saveConfig).not.toHaveBeenCalled();
    c.view.destroy();
  });
  it('persists only engine fields, then synchronizes settings and the execution generator', async () => {
    const c = setup(); await c.view.refresh();
    const changed = vi.fn(); document.addEventListener('change', changed, { once: true });
    c.button('codex').click();
    await vi.waitFor(() => expect(c.button('codex').getAttribute('aria-pressed')).toBe('true'));
    expect(c.api.saveConfig).toHaveBeenCalledExactlyOnceWith({ primaryGeminiTextModel: 'agent-codex', defaultAiProvider: 'agent-codex' });
    expect(document.querySelector<HTMLInputElement>('input[value="agent-codex"]')!.checked).toBe(true);
    expect((document.getElementById('unified-generator') as HTMLInputElement).value).toBe('agent-codex');
    expect(changed).toHaveBeenCalledOnce(); c.view.destroy();
  });
  it('keeps the previous engine on failed persistence without rendering internal errors', async () => {
    const c = setup(); await c.view.refresh(); c.api.saveConfig.mockRejectedValueOnce(new Error('private credential'));
    c.button('gemini').click(); await vi.waitFor(() => expect(c.root.textContent).toContain('저장하지 못했습니다'));
    expect(c.button('claude').getAttribute('aria-pressed')).toBe('true');
    expect(document.querySelector<HTMLInputElement>('input[value="agent-claude"]')!.checked).toBe(true);
    expect(c.root.textContent).not.toContain('private credential'); c.view.destroy();
  });
  it('refreshes from settings saves and preserves a non-agent engine until explicitly selected', async () => {
    const c = setup('gemini-2.5-flash'); await c.view.refresh();
    expect(c.root.querySelector('[aria-pressed="true"]')).toBeNull(); expect(c.api.saveConfig).not.toHaveBeenCalled();
    c.setConfig('agent-gemini'); window.dispatchEvent(new Event('text-engine-saved'));
    await vi.waitFor(() => expect(c.button('gemini').getAttribute('aria-pressed')).toBe('true')); c.view.destroy();
  });
  it('routes connection management to the existing login dialog and marks failed probes honestly', async () => {
    const c = setup(); c.api.agentStatus.mockRejectedValue(new Error('secret'));
    await c.view.refresh(); expect(c.root.textContent).toContain('확인 못 함');
    const open = vi.fn(); document.getElementById('open-login-manage')!.addEventListener('click', open);
    c.root.querySelector<HTMLButtonElement>('[data-quick-connect]')!.click(); expect(open).toHaveBeenCalledOnce(); c.view.destroy();
  });
  it('does not claim an engine was selected when disk readback disagrees with a successful save response', async () => {
    const c = setup(); await c.view.refresh();
    c.api.saveConfig.mockResolvedValueOnce({ primaryGeminiTextModel: 'agent-codex', defaultAiProvider: 'agent-codex' });
    c.button('codex').click();
    await vi.waitFor(() => expect(c.root.textContent).toContain('저장 확인을 완료하지 못했습니다'));
    expect(c.button('claude').getAttribute('aria-pressed')).toBe('true');
    expect(document.querySelector<HTMLInputElement>('input[value="agent-claude"]')!.checked).toBe(true);
    expect(c.button('codex').disabled).toBe(false);
  });
  it('serializes rapid selections while a save is pending', async () => {
    const c = setup(); await c.view.refresh();
    const pending = deferred<void>(); const persist = c.api.saveConfig.getMockImplementation()!;
    c.api.saveConfig.mockImplementationOnce(async patch => { await pending.promise; return persist(patch); });
    c.button('codex').click();
    expect(c.button('gemini').disabled).toBe(true);
    c.button('gemini').dispatchEvent(new Event('click'));
    window.dispatchEvent(new Event('text-engine-saved'));
    expect(c.api.saveConfig).toHaveBeenCalledOnce();
    pending.resolve();
    await vi.waitFor(() => expect(c.button('codex').getAttribute('aria-pressed')).toBe('true'));
    expect(c.root.getAttribute('aria-busy')).toBe('false');
    expect(c.button('gemini').disabled).toBe(false);
  });
  it('reapplies the persisted engine after an unsaved settings radio change', async () => {
    const c = setup('agent-codex'); await c.view.refresh();
    const claude = document.querySelector<HTMLInputElement>('input[value="agent-claude"]')!;
    claude.checked = true; claude.dispatchEvent(new Event('change', { bubbles: true }));
    expect(c.button('claude').getAttribute('aria-pressed')).toBe('true');
    expect(c.root.textContent).toContain('환경설정에서 변경한 엔진');
    // Reading the saved config while the modal is edited must not discard the unsaved choice.
    await c.view.refresh(); expect(claude.checked).toBe(true);
    c.button('codex').click();
    await vi.waitFor(() => expect(c.button('codex').getAttribute('aria-pressed')).toBe('true'));
    expect(document.querySelector<HTMLInputElement>('input[value="agent-codex"]')!.checked).toBe(true);
    expect((document.getElementById('unified-generator') as HTMLInputElement).value).toBe('agent-codex');
    expect(c.api.saveConfig).toHaveBeenCalledExactlyOnceWith({ primaryGeminiTextModel: 'agent-codex', defaultAiProvider: 'agent-codex' });
  });
  it('recovers from a transient confirmation read failure after persisting the engine', async () => {
    const c = setup(); await c.view.refresh();
    c.api.getConfig.mockRejectedValueOnce(new Error('temporary read error'));
    c.button('codex').click();
    await vi.waitFor(() => expect(c.button('codex').getAttribute('aria-pressed')).toBe('true'));
    expect(c.api.saveConfig).toHaveBeenCalledOnce();
    expect(c.root.textContent).toContain('저장 완료');
    expect(c.root.textContent).not.toContain('temporary read error');
  });
  it('synchronizes the actual engine when focus recovers from three failed confirmation reads', async () => {
    const c = setup(); await c.view.refresh();
    const generator = document.getElementById('unified-generator') as HTMLInputElement;
    generator.value = 'agent-claude';
    c.api.getConfig.mockRejectedValueOnce(new Error('read unavailable'))
      .mockRejectedValueOnce(new Error('read unavailable')).mockRejectedValueOnce(new Error('read unavailable'));
    c.button('codex').click();
    await vi.waitFor(() => expect(c.root.textContent).toContain('저장 확인을 완료하지 못했습니다'));
    expect(c.button('claude').getAttribute('aria-pressed')).toBe('true');
    expect(generator.value).toBe('agent-claude');
    window.dispatchEvent(new Event('focus'));
    await vi.waitFor(() => expect(c.button('codex').getAttribute('aria-pressed')).toBe('true'));
    expect(document.querySelector<HTMLInputElement>('input[value="agent-codex"]')!.checked).toBe(true);
    expect(generator.value).toBe('agent-codex');
    expect(c.api.saveConfig).toHaveBeenCalledOnce();
  });
  it('adopts an external saved engine for both the displayed selection and actual execution controls', async () => {
    const c = setup(); await c.view.refresh();
    const generator = document.getElementById('unified-generator') as HTMLInputElement;
    generator.value = 'agent-claude';
    c.setConfig('agent-gemini'); window.dispatchEvent(new Event('text-engine-saved'));
    await vi.waitFor(() => expect(c.button('gemini').getAttribute('aria-pressed')).toBe('true'));
    expect(document.querySelector<HTMLInputElement>('input[value="agent-gemini"]')!.checked).toBe(true);
    expect(generator.value).toBe('agent-gemini');
    expect(c.api.saveConfig).not.toHaveBeenCalled();
  });
  it('preserves an unsaved settings choice when another saved engine is read in the background', async () => {
    const c = setup('agent-codex'); await c.view.refresh();
    const claude = document.querySelector<HTMLInputElement>('input[value="agent-claude"]')!;
    const generator = document.getElementById('unified-generator') as HTMLInputElement;
    claude.checked = true; claude.dispatchEvent(new Event('change', { bubbles: true }));
    generator.value = 'agent-claude';
    c.setConfig('agent-gemini'); await c.view.refresh();
    expect(c.button('claude').getAttribute('aria-pressed')).toBe('true');
    expect(claude.checked).toBe(true); expect(generator.value).toBe('agent-claude');
    expect(c.root.textContent).toContain('환경설정에서 변경한 엔진');
    expect(c.api.saveConfig).not.toHaveBeenCalled();
  });
  it('keeps selection disabled after the initial read fails and recovers when the window regains focus', async () => {
    const c = setup('agent-codex', true);
    await vi.waitFor(() => expect(c.root.textContent).toContain('설정을 불러오지 못했습니다'));
    expect(c.button('claude').disabled).toBe(true); expect(c.root.textContent).not.toContain('private read error');
    window.dispatchEvent(new Event('focus'));
    await vi.waitFor(() => expect(c.button('codex').getAttribute('aria-pressed')).toBe('true'));
    expect(c.button('claude').disabled).toBe(false); expect(c.api.saveConfig).not.toHaveBeenCalled();
  });
  it('does not allow an older config response to replace the newer settings save', async () => {
    const c = setup(); await c.view.refresh();
    const oldRead = deferred<{ primaryGeminiTextModel: string; defaultAiProvider: string }>();
    c.api.getConfig.mockReturnValueOnce(oldRead.promise);
    const oldRefresh = c.view.refresh();
    c.setConfig('agent-gemini'); await c.view.refresh();
    oldRead.resolve({ primaryGeminiTextModel: 'agent-codex', defaultAiProvider: 'agent-codex' }); await oldRefresh;
    expect(c.button('gemini').getAttribute('aria-pressed')).toBe('true');
  });
  it('refreshes login chips after account changes and ignores superseded login probes', async () => {
    const c = setup(); await c.view.refresh();
    const oldProbe = deferred<AgentLoginStatusReply>();
    c.api.agentStatus.mockImplementation(() => oldProbe.promise);
    const oldRefresh = c.view.refresh();
    c.api.agentStatus.mockResolvedValue({ success: true, status: { installed: true, loggedIn: true, available: false, errorCode: 'rate_limited' } });
    window.dispatchEvent(new Event('agent-account-changed'));
    await vi.waitFor(() => expect(c.button('claude').textContent).toContain('한도 도달'));
    oldProbe.resolve({ success: true, status: { installed: false, loggedIn: false, available: false } }); await oldRefresh;
    expect(c.button('claude').textContent).toContain('한도 도달');
    expect(c.root.textContent).not.toContain('설치 필요');
  });
  it('bounds login probes and reports an unknown state instead of falsely requiring login', async () => {
    const c = setup(); await c.view.refresh(); vi.useFakeTimers();
    c.api.agentStatus.mockImplementation(() => new Promise(() => undefined));
    const refresh = c.view.refresh();
    await vi.advanceTimersByTimeAsync(15001); await refresh;
    expect(c.button('claude').textContent).toContain('확인 못 함');
    expect(c.root.textContent).not.toContain('로그인 필요'); expect(c.button('claude').disabled).toBe(false);
  });
  it('stops pending refreshes and account listeners from changing a disposed selector', async () => {
    const c = setup(); await c.view.refresh();
    const pending = deferred<{ primaryGeminiTextModel: string; defaultAiProvider: string }>();
    c.api.getConfig.mockReturnValueOnce(pending.promise); const refresh = c.view.refresh();
    c.view.destroy(); const text = c.root.textContent; const calls = c.api.agentStatus.mock.calls.length;
    pending.resolve({ primaryGeminiTextModel: 'agent-gemini', defaultAiProvider: 'agent-gemini' }); await refresh;
    window.dispatchEvent(new Event('agent-account-changed')); window.dispatchEvent(new Event('focus')); await c.view.refresh();
    expect(c.root.textContent).toBe(text); expect(c.api.agentStatus).toHaveBeenCalledTimes(calls);
  });
  it('supports legacy configs containing only the provider without inventing a saved agent for empty configs', async () => {
    const c = setup(); await c.view.refresh();
    c.api.getConfig.mockResolvedValue({ primaryGeminiTextModel: '', defaultAiProvider: 'agent-gemini' });
    await c.view.refresh(); expect(c.button('gemini').getAttribute('aria-pressed')).toBe('true');
    c.api.getConfig.mockResolvedValue({ primaryGeminiTextModel: '', defaultAiProvider: '' });
    await c.view.refresh(); expect(c.root.querySelector('[aria-pressed="true"]')).toBeNull();
    expect(c.api.saveConfig).not.toHaveBeenCalled();
  });
  it('can show unknown connection state when the host does not offer agent probes', async () => {
    const c = setup(); await c.view.refresh();
    delete (c.api as { agentStatus?: unknown }).agentStatus;
    await c.view.refresh(); expect(c.root.textContent).toContain('확인 못 함');
    expect(c.button('codex').disabled).toBe(false);
  });
  it('does not repaint a disposed selector when a pending save finishes', async () => {
    const c = setup(); await c.view.refresh();
    const pending = deferred<void>(); const persist = c.api.saveConfig.getMockImplementation()!;
    c.api.saveConfig.mockImplementationOnce(async patch => { await pending.promise; return persist(patch); });
    c.button('codex').click(); c.view.destroy();
    const snapshot = c.root.innerHTML; const reads = c.api.getConfig.mock.calls.length;
    pending.resolve(); await vi.waitFor(() => expect(c.api.getConfig).toHaveBeenCalledTimes(reads + 1));
    expect(c.root.innerHTML).toBe(snapshot);
    expect(document.querySelector<HTMLInputElement>('input[value="agent-claude"]')!.checked).toBe(true);
  });
  it('ignores a failed obsolete config read after a newer refresh succeeded', async () => {
    const c = setup(); await c.view.refresh();
    let reject!: (reason: Error) => void;
    c.api.getConfig.mockReturnValueOnce(new Promise((_resolve, fail) => { reject = fail; }));
    const obsolete = c.view.refresh(); c.setConfig('agent-codex'); await c.view.refresh();
    reject(new Error('stale read')); await obsolete;
    expect(c.button('codex').getAttribute('aria-pressed')).toBe('true');
    expect(c.root.textContent).not.toContain('불러오지 못했습니다');
  });
});
