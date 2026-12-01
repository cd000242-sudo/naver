// @vitest-environment happy-dom
/**
 * [2026-12-01] Owner: "클로드코드/코덱스/제미나이 각각 따로 접어주고". Each agent card folds on its own, all three folded
 * by default. The folded line keeps the engine radio (pick without unfolding), the name, "사용 중" and one login word.
 * Unfolding shows everything that was there, the same nodes (values and handlers kept). The choice is kept per PC.
 */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setupSettingsAgentOverview } from '../renderer/utils/settingsAgentOverview';
import { refreshSettingsAgentFolds, settingsAgentFoldOpen } from '../renderer/utils/settingsAgentFold';

const fixture = readFileSync('public/index.html', 'utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').replace(/<link\b[^>]*>/gi, '');
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const KEY = 'settingsAgentFoldOpen.v1';

function mount() {
  document.documentElement.innerHTML = fixture;
  (window as any).api = { agentUsage: vi.fn().mockResolvedValue({ success: true, usage: { callsInWindow: 0 } }) };
  setupSettingsAgentOverview();
}
const fold = (provider: string) => document.querySelector<HTMLElement>(`#settings-agent-overview [data-agent-fold="${provider}"]`)!;
const body = (provider: string) => fold(provider).querySelector<HTMLElement>('.settings-agent-fold-body')!;
const toggle = (provider: string) => fold(provider).querySelector<HTMLButtonElement>('.settings-agent-fold-toggle')!;
const line = (provider: string) => fold(provider).querySelector<HTMLElement>('.settings-agent-fold-line')!;

afterEach(() => { document.body.innerHTML = ''; localStorage.clear(); vi.unstubAllGlobals(); });

describe('settings agent folds', () => {
  it('three folds in the card order, all folded by default', () => {
    mount();
    const folds = [...document.querySelectorAll<HTMLElement>('#settings-agent-overview [data-agent-fold]')];
    expect(folds.map((el) => el.dataset.agentFold)).toEqual(['claude', 'codex', 'gemini']);
    for (const provider of ['claude', 'codex', 'gemini']) {
      expect(fold(provider).dataset.open, provider).toBe('false');
      expect(body(provider).hidden, provider).toBe(true);
      expect(toggle(provider).getAttribute('aria-expanded')).toBe('false');
    }
  });

  it('the folded line keeps the engine radio, the name and the Gemini alias; the rest sits in the body', () => {
    mount();
    for (const provider of ['claude', 'codex', 'gemini']) {
      const radio = fold(provider).querySelector<HTMLInputElement>(`input[value="agent-${provider}"]`)!;
      expect(body(provider).contains(radio), provider).toBe(false);
      expect(body(provider).querySelector(`#agent-${provider}-model`), provider).not.toBeNull();
      expect(body(provider).querySelector(`#settings-${provider}-usage`), provider).not.toBeNull();
      expect(body(provider).querySelector(`[data-settings-agent-accounts="${provider}"]`), provider).not.toBeNull();
      expect(body(provider).querySelector(`#agent-${provider}-actions`), provider).not.toBeNull();
    }
    expect(line('gemini').textContent).toContain('Antigravity (Gemini)');
    expect(line('claude').textContent).toContain('Claude Code');
  });

  it('picking the radio on the folded line marks it "사용 중" (and only that one)', () => {
    mount();
    const radio = fold('codex').querySelector<HTMLInputElement>('input[value="agent-codex"]')!;
    radio.click();
    expect(radio.checked).toBe(true);
    expect(fold('codex').dataset.open).toBe('false');
    expect(line('codex').querySelector<HTMLElement>('[data-chip="in-use"]')!.hidden).toBe(false);
    expect(line('claude').querySelector<HTMLElement>('[data-chip="in-use"]')!.hidden).toBe(true);
  });

  it('reads a radio checked by code when refreshed (settings opened)', () => {
    mount();
    document.querySelector<HTMLInputElement>('input[value="agent-gemini"]')!.checked = true;
    refreshSettingsAgentFolds();
    expect(line('gemini').querySelector<HTMLElement>('[data-chip="in-use"]')!.hidden).toBe(false);
  });

  it('shows one login word that follows the status line', async () => {
    mount();
    const status = document.getElementById('agent-claude-status')!;
    status.textContent = '✅ 설치됨(v1.0) · ❌ 로그인 필요';
    await flush();
    expect(line('claude').querySelector('[data-chip="login"]')!.textContent).toBe('로그인 필요');
    status.textContent = '✅ 준비됨 — v1.0';
    await flush();
    expect(line('claude').querySelector('[data-chip="login"]')!.textContent).toBe('연결됨');
  });

  it('unfolds and folds with the button and remembers it per PC', () => {
    mount();
    toggle('gemini').click();
    expect(fold('gemini').dataset.open).toBe('true');
    expect(body('gemini').hidden).toBe(false);
    expect(toggle('gemini').getAttribute('aria-expanded')).toBe('true');
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ gemini: true });
    mount();
    expect(fold('gemini').dataset.open).toBe('true');
    expect(fold('codex').dataset.open).toBe('false');
    toggle('gemini').click();
    expect(body('gemini').hidden).toBe(true);
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ gemini: false });
  });

  it('CSS: a folded body stays hidden although the moved group div carries an inline display:flex (seen in the app)', () => {
    mount();
    expect(body('codex').getAttribute('style')).toMatch(/display:\s*flex/);
    const css = readFileSync('public/login-manage.css', 'utf8');
    expect(css).toMatch(/\.settings-agent-fold-body\[hidden\]\s*\{\s*display:\s*none\s*!important;\s*\}/);
  });

  it('opens one card on request (from the login window) and survives broken storage', () => {
    localStorage.setItem(KEY, '{broken');
    mount();
    expect(fold('codex').dataset.open).toBe('false');
    settingsAgentFoldOpen('codex');
    expect(fold('codex').dataset.open).toBe('true');
    expect(() => settingsAgentFoldOpen('claude')).not.toThrow();
  });
});
