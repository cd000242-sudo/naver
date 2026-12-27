// @vitest-environment happy-dom
/**
 * [2026-12-05] Image tab "AI 자동 수집" start window: the owner picks who checks the photos on every collection —
 * a subscription (Codex / Claude), a paid AI whose key is saved, or the free caption judgement — whatever the text engine is.
 * Pure option builder + the window in the DOM + the payload wiring. No network.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const CONSENT_MODULE = '../renderer/modules/issueCollectConsent';
const connected = { claude: 'connected', codex: 'connected' } as const;
const noKeys = { openai: false, gemini: false, claude: false };

function stubApi(config: Record<string, unknown>, available = true): void {
  (window as unknown as { api: unknown }).api = {
    getConfig: async () => config,
    agentStatus: async () => ({ success: true, status: { available } }),
  };
}

async function openWindow(): Promise<{ pending: Promise<unknown>; overlay: HTMLElement; ensure: () => Promise<unknown> }> {
  const { ensureIssueVisionChoice } = await import(CONSENT_MODULE);
  const pending = ensureIssueVisionChoice();
  await vi.waitFor(() => expect(document.getElementById('issue-vision-choice-overlay')).toBeTruthy());
  return { pending, overlay: document.getElementById('issue-vision-choice-overlay')!, ensure: ensureIssueVisionChoice };
}

const button = (overlay: HTMLElement, pick: string): HTMLButtonElement =>
  overlay.querySelector(`button[data-issue-vision-pick="${pick}"]`) as HTMLButtonElement;

beforeEach(() => { vi.resetModules(); document.body.innerHTML = ''; });
afterEach(() => { delete (window as unknown as { api?: unknown }).api; });

describe('buildIssueVisionOptions', () => {
  it('lists both subscriptions, only the paid AIs whose key is saved, then the free check', async () => {
    const { buildIssueVisionOptions } = await import(CONSENT_MODULE);
    const options = buildIssueVisionOptions({ textEngine: 'agent-codex', keys: { openai: true, gemini: false, claude: false }, connection: connected });
    expect(options.map((o: { pick: string }) => o.pick)).toEqual(['agent-codex', 'agent-claude', 'api-openai', 'caption']);
    expect(options.find((o: { pick: string }) => o.pick === 'api-openai').label).toContain('유료');
  });

  it('the text engine’s own subscription is the highlighted choice; an API text engine keeps the free check highlighted', async () => {
    const { buildIssueVisionOptions } = await import(CONSENT_MODULE);
    const primaryOf = (textEngine: string) => buildIssueVisionOptions({ textEngine, keys: { openai: true, gemini: true, claude: true }, connection: connected })
      .filter((o: { primary: boolean }) => o.primary).map((o: { pick: string }) => o.pick);
    expect(primaryOf('agent-claude')).toEqual(['agent-claude']);
    expect(primaryOf('agent-codex')).toEqual(['agent-codex']);
    expect(primaryOf('gpt-any-api-model')).toEqual(['caption']);
  });

  it('a subscription that is not connected cannot be picked, and the highlight moves to the free check', async () => {
    const { buildIssueVisionOptions } = await import(CONSENT_MODULE);
    const options = buildIssueVisionOptions({ textEngine: 'agent-codex', keys: noKeys, connection: { claude: 'unknown', codex: 'disconnected' } });
    const codex = options.find((o: { pick: string }) => o.pick === 'agent-codex');
    expect(codex).toMatchObject({ disabled: true, primary: false, note: '연결 안 됨' });
    expect(options.find((o: { pick: string }) => o.pick === 'agent-claude').disabled).toBe(false);
    expect(options.find((o: { pick: string }) => o.pick === 'caption').primary).toBe(true);
  });
});

describe('ensureIssueVisionChoice window', () => {
  it('asks even when the text engine is a subscription, and a paid pick returns its mode with paid = true', async () => {
    stubApi({ primaryGeminiTextModel: 'agent-codex', openaiApiKey: 'sk-test' });
    const { pending, overlay } = await openWindow();
    expect(overlay.className).toContain('nv-scrim');
    expect(button(overlay, 'agent-codex').className).toContain('nv-btn--primary');
    expect(button(overlay, 'api-gemini')).toBeNull();
    button(overlay, 'api-openai').click();
    await expect(pending).resolves.toMatchObject({ paid: true, mode: 'api-openai' });
    expect(document.getElementById('issue-vision-choice-overlay')).toBeNull();
  });

  it('a subscription pick and the free pick are not paid', async () => {
    stubApi({ primaryGeminiTextModel: 'agent-claude', geminiApiKeys: ['g-key'] });
    const first = await openWindow();
    expect(button(first.overlay, 'api-gemini')).toBeTruthy();
    button(first.overlay, 'agent-codex').click();
    await expect(first.pending).resolves.toMatchObject({ paid: false, mode: 'agent-codex' });
    const second = await openWindow();
    button(second.overlay, 'caption').click();
    await expect(second.pending).resolves.toMatchObject({ paid: false, mode: 'caption' });
  });

  it('cancel resolves null; "이번 실행 동안 다시 묻지 않기" skips the window on the next collection', async () => {
    stubApi({ primaryGeminiTextModel: 'agent-codex' });
    const first = await openWindow();
    (first.overlay.querySelector('#issue-vision-cancel') as HTMLButtonElement).click();
    await expect(first.pending).resolves.toBeNull();
    const second = await openWindow();
    (second.overlay.querySelector('#issue-vision-remember') as HTMLInputElement).checked = true;
    button(second.overlay, 'agent-claude').click();
    await expect(second.pending).resolves.toMatchObject({ mode: 'agent-claude' });
    await expect(second.ensure()).resolves.toMatchObject({ paid: false, mode: 'agent-claude' });
    expect(document.getElementById('issue-vision-choice-overlay')).toBeNull();
  });
});

describe('saved keys', () => {
  it('a key still stored encrypted ("enc:…") cannot be used by the collector, so its paid row is not offered', async () => {
    stubApi({ primaryGeminiTextModel: 'agent-codex', geminiApiKey: 'enc:v1:abcdef', openaiApiKey: 'sk-test' });
    const { pending, overlay } = await openWindow();
    expect(button(overlay, 'api-gemini')).toBeNull();
    expect(button(overlay, 'api-openai')).toBeTruthy();
    (overlay.querySelector('#issue-vision-cancel') as HTMLButtonElement).click();
    await pending;
  });

  it('a remembered paid pick is asked again once its key is gone (no dead end until restart)', async () => {
    const config: Record<string, unknown> = { primaryGeminiTextModel: 'agent-codex', openaiApiKey: 'sk-test' };
    stubApi(config);
    const first = await openWindow();
    (first.overlay.querySelector('#issue-vision-remember') as HTMLInputElement).checked = true;
    button(first.overlay, 'api-openai').click();
    await first.pending;
    await expect(first.ensure()).resolves.toMatchObject({ paid: true, mode: 'api-openai' });
    config.openaiApiKey = '';
    const again = first.ensure();
    await vi.waitFor(() => expect(document.getElementById('issue-vision-choice-overlay')).toBeTruthy());
    const overlay = document.getElementById('issue-vision-choice-overlay')!;
    expect(button(overlay, 'api-openai')).toBeNull();
    button(overlay, 'caption').click();
    await expect(again).resolves.toMatchObject({ paid: false, mode: 'caption' });
  });
});

/** [2026-12-27 owner] "풀오토발행처럼 바로": collecting that starts by itself after an article does not stop at this window. */
describe('issueVisionChoiceDirect', () => {
  const overlayNow = () => document.getElementById('issue-vision-choice-overlay');

  it('starts at once with the writer\'s own subscription', async () => {
    stubApi({ primaryGeminiTextModel: 'agent-claude', openaiApiKey: 'sk-test' });
    const { issueVisionChoiceDirect } = await import(CONSENT_MODULE);
    await expect(issueVisionChoiceDirect()).resolves.toMatchObject({ paid: false, mode: 'agent-claude' });
    expect(overlayNow()).toBeNull();
  });

  it.each([
    ['an API writer', { primaryGeminiTextModel: 'gpt-any-api-model', openaiApiKey: 'sk-test' }, true],
    ['the Gemini subscription, which cannot open pictures', { primaryGeminiTextModel: 'agent-gemini' }, true],
    ['a subscription that is not connected', { primaryGeminiTextModel: 'agent-codex' }, false],
  ])('still asks for %s instead of choosing a paid or weaker check silently', async (_name, config, available) => {
    stubApi(config, available);
    const { issueVisionChoiceDirect } = await import(CONSENT_MODULE);
    const pending = issueVisionChoiceDirect();
    await vi.waitFor(() => expect(overlayNow()).toBeTruthy());
    (overlayNow()!.querySelector('#issue-vision-cancel') as HTMLButtonElement).click();
    await expect(pending).resolves.toBeNull();
  });

  it('keeps the pick the owner told it to remember for this run', async () => {
    stubApi({ primaryGeminiTextModel: 'agent-claude' });
    const { pending, overlay } = await openWindow();
    (overlay.querySelector('#issue-vision-remember') as HTMLInputElement).checked = true;
    button(overlay, 'caption').click();
    await pending;
    const { issueVisionChoiceDirect } = await import(CONSENT_MODULE);
    await expect(issueVisionChoiceDirect()).resolves.toMatchObject({ mode: 'caption' });
  });
});
