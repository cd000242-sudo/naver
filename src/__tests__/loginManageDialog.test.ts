// @vitest-environment happy-dom
/**
 * [2026-12-01] Owner: "매일 예약발행 좌측에 로그인 관련으로 해서 버튼 생성해 주고, 거기에 하나하나 배선해서 처리 가능하도록 해 줘.
 * 지금처럼 있으니까 너무 중구난방에 머리 아파." One button left of [매일 예약발행] opens one window with every login:
 * "블로그 · 사진" (네이버 · 인스타그램 · 드롭샷 · 젠스파크 · Flow) and "글쓰기 에이전트" (Claude Code · Codex · Antigravity).
 * Opening only reads; each button calls the existing IPC; the settings no longer carry the saved-login lines.
 */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  openSettingsModal: vi.fn(),
  agentConnectRun: vi.fn(),
}));
vi.mock('../renderer/utils/settingsModal', () => ({ openSettingsModal: mocks.openSettingsModal }));
vi.mock('../renderer/modules/agentConnectFlow', () => ({ agentConnectRun: mocks.agentConnectRun }));

import { initLoginManageDialog } from '../renderer/modules/loginManageDialog';
import { setupSettingsAgentOverview } from '../renderer/utils/settingsAgentOverview';

const html = readFileSync('public/index.html', 'utf8');
const fixture = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').replace(/<link\b[^>]*>/gi, '');
const floatingCss = readFileSync('public/floating-buttons.css', 'utf8');
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const READY = { success: true, status: { installed: true, loggedIn: true, available: true } };

function mount(api: Record<string, unknown>) {
  document.documentElement.innerHTML = fixture;
  (window as any).api = { agentUsage: vi.fn().mockResolvedValue({ success: true, usage: { callsInWindow: 0 } }), ...api };
  setupSettingsAgentOverview();
  initLoginManageDialog();
  initLoginManageDialog();
}
const dialog = () => document.getElementById('login-manage-dialog') as HTMLDialogElement;
const row = (site: string) => dialog().querySelector<HTMLElement>(`[data-site="${site}"]`)!;
const chipOf = (site: string) => row(site).querySelector('.login-chip')!.textContent;
const openWindow = async () => { document.getElementById('open-login-manage')!.click(); await flush(); await flush(); };

afterEach(() => { document.body.innerHTML = ''; vi.clearAllMocks(); vi.unstubAllGlobals(); localStorage.clear(); });

describe('[로그인 관리] button', () => {
  it('sits once, right before [매일 예약발행], outside the header, styled like it one slot further left', () => {
    expect(html.match(/id="open-login-manage"/g)).toHaveLength(1);
    expect(html).toMatch(/<button type="button" id="open-login-manage">로그인 관리<\/button>/);
    expect(html.indexOf('id="open-login-manage"')).toBeLessThan(html.indexOf('id="open-daily-publishing"'));
    expect(html.indexOf('id="open-login-manage"')).toBeLessThan(html.indexOf('<div class="app-container">'));
    expect(html).toContain('<dialog id="login-manage-dialog" aria-label="로그인 관리"></dialog>');
    const rule = floatingCss.match(/#open-login-manage\s*\{[^}]*\}/)![0];
    const daily = floatingCss.match(/#open-daily-publishing\s*\{[^}]*\}/)![0];
    expect(rule).toMatch(/position:\s*fixed/);
    expect(rule).toMatch(/top:\s*56px/);
    expect(rule).toMatch(/right:\s*calc\(16px \+ var\(--right-toggle-width\) \+ 8px \+ var\(--daily-button-width\) \+ 8px\)/);
    expect(daily).toMatch(/width:\s*var\(--daily-button-width\)/);
    expect(rule).toMatch(/background:\s*var\(--nv-fill,\s*#00873C\)/i);
  });
});

describe('로그인 관리 window', () => {
  it('separates the Muse Code agent from the Muse web connection', async () => {
    mount({});
    await openWindow();
    expect(dialog().open).toBe(true);
    expect(dialog().querySelector('h2')!.textContent).toBe('로그인 관리');
    expect([...dialog().querySelectorAll('.login-manage-group h3')].map((h) => h.textContent)).toEqual(['블로그 · 사진', '글쓰기 에이전트', 'Muse 웹 연결']);
    expect([...dialog().querySelectorAll<HTMLElement>('[data-site]')].map((el) => el.dataset.site))
      .toEqual(['naver', 'instagram', 'dropshot', 'genspark', 'flow', 'agent-claude', 'agent-codex', 'agent-gemini', 'muse-code', 'muse-web']);
    expect(row('agent-gemini').querySelector('.login-manage-name')!.textContent).toBe('Antigravity (Gemini)');
    expect([...row('agent-codex').querySelectorAll('button')].map((b) => b.textContent)).toEqual(['로그인', '연결 확인', '설치 · 업데이트', '환경 설정에서 자세히']);
  });

  it('the settings no longer carry the saved-login lines (one place only)', async () => {
    mount({});
    await openWindow();
    expect(document.getElementById('settings-login-hub')).toBeNull();
    expect(document.querySelectorAll('[data-site="instagram"]')).toHaveLength(1);
    expect(readFileSync('src/renderer/utils/settingsModal.ts', 'utf8')).not.toMatch(/setupSettingsLoginHub|refreshSettingsLoginHub/);
  });

  it('opening only reads: Naver, Instagram\'s record and agent:status; no login, check or browser', async () => {
    const api = {
      getAllBlogAccounts: vi.fn().mockResolvedValue({ success: true, accounts: [] }),
      instagramStatus: vi.fn().mockResolvedValue({ state: 'login-required', busy: false }),
      agentStatus: vi.fn(async (provider: string) => (provider === 'codex'
        ? { success: true, status: { installed: true, loggedIn: false } } : READY)),
      agentLogin: vi.fn(), instagramOpenLogin: vi.fn(), instagramCheck: vi.fn(), dropshotLogin: vi.fn(), checkDropshotLogin: vi.fn(),
      openGensparkLogin: vi.fn(), checkGensparkLogin: vi.fn(), flowLogin: vi.fn(), checkFlowLogin: vi.fn(),
    };
    mount(api);
    await openWindow();
    expect(api.agentStatus).toHaveBeenCalledTimes(3);
    for (const call of api.agentStatus.mock.calls) expect(call).toHaveLength(1); // no forceRefresh
    expect(chipOf('naver')).toBe('저장된 계정 없음');
    expect(chipOf('instagram')).toBe('로그인 필요');
    expect(chipOf('agent-claude')).toBe('연결됨');
    expect(chipOf('agent-codex')).toBe('로그인 필요');
    expect(mocks.agentConnectRun).not.toHaveBeenCalled();
    for (const fn of [api.agentLogin, api.instagramOpenLogin, api.instagramCheck, api.dropshotLogin, api.checkDropshotLogin,
      api.openGensparkLogin, api.checkGensparkLogin, api.flowLogin, api.checkFlowLogin]) expect(fn).not.toHaveBeenCalled();
  });

  it('[로그인] runs the settings card\'s one-button chain on this line, then re-reads and tells the settings', async () => {
    const api = { agentStatus: vi.fn().mockResolvedValue(READY), agentLogin: vi.fn() };
    mocks.agentConnectRun.mockImplementation(async (options: any) => {
      options.report('[3/4] 로그인 중', 'info');
      return { ok: true, step: 4, message: '연결 완료', elapsedMs: 1 };
    });
    const changed = vi.fn();
    window.addEventListener('agent-account-changed', changed);
    mount(api);
    await openWindow();
    row('agent-codex').querySelector<HTMLButtonElement>('[data-action="login"]')!.click();
    await flush(); await flush();
    expect(mocks.agentConnectRun).toHaveBeenCalledOnce();
    const options = mocks.agentConnectRun.mock.calls[0][0];
    expect(options.provider).toBe('codex');
    expect(options.mountElement).toBe(row('agent-codex'));
    expect(row('agent-codex').querySelector('.login-manage-note')!.textContent).toBe('연결 완료');
    expect(chipOf('agent-codex')).toBe('연결됨');
    expect((changed.mock.calls[0][0] as CustomEvent).detail).toEqual({ provider: 'codex' });
    window.removeEventListener('agent-account-changed', changed);
  });

  it('[환경 설정에서 자세히] closes the window, opens the settings and unfolds that agent', async () => {
    mount({ agentStatus: vi.fn().mockResolvedValue(READY) });
    await openWindow();
    row('agent-gemini').querySelector<HTMLButtonElement>('[data-action="detail"]')!.click();
    expect(dialog().open).toBe(false);
    expect(mocks.openSettingsModal).toHaveBeenCalledOnce();
    expect(document.querySelector<HTMLElement>('[data-agent-fold="gemini"]')!.dataset.open).toBe('true');
    expect(document.querySelector<HTMLElement>('[data-agent-fold="codex"]')!.dataset.open).toBe('false');
  });

  it('closes with its [닫기] button', async () => {
    mount({});
    await openWindow();
    dialog().querySelector<HTMLButtonElement>('[data-action="close"]')!.click();
    expect(dialog().open).toBe(false);
  });
});
