// @vitest-environment happy-dom
/**
 * "로그인 연결" section: sits right under the agent card, opening only reads (no login/check call), each button calls the
 * existing IPC, [로그아웃] asks once and does nothing on "cancel", and the Naver line counts connected accounts.
 */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setupSettingsAgentOverview } from '../renderer/utils/settingsAgentOverview';
import { refreshSettingsLoginHub, setupSettingsLoginHub } from '../renderer/utils/settingsLoginHub';

const fixture = readFileSync('public/index.html', 'utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').replace(/<link\b[^>]*>/gi, '');
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function mount(api: Record<string, unknown>) {
  document.documentElement.innerHTML = fixture;
  (window as any).api = { agentUsage: vi.fn().mockResolvedValue({ success: true, usage: { callsInWindow: 0 } }), ...api };
  setupSettingsAgentOverview();
  setupSettingsLoginHub();
  setupSettingsLoginHub();
}
const row = (site: string) => document.querySelector<HTMLElement>(`#settings-login-hub [data-site="${site}"]`)!;
const chipOf = (site: string) => row(site).querySelector('span')!.textContent;
const click = (site: string, action: string) => row(site).querySelector<HTMLButtonElement>(`button[data-action="${action}"]`)!.click();

afterEach(() => { document.body.innerHTML = ''; vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('settings login hub', () => {
  it('is one section right under the agent card with five short lines', () => {
    mount({});
    const hub = document.getElementById('settings-login-hub')!;
    expect(document.querySelectorAll('#settings-login-hub')).toHaveLength(1);
    expect(document.getElementById('settings-agent-overview')!.nextElementSibling).toBe(hub);
    expect(hub.querySelector('h3')!.textContent).toBe('로그인 연결');
    expect([...hub.querySelectorAll<HTMLElement>('[data-site]')].map((el) => el.dataset.site)).toEqual(['naver', 'instagram', 'dropshot', 'genspark', 'flow']);
    for (const site of ['instagram', 'dropshot', 'genspark', 'flow']) {
      expect([...row(site).querySelectorAll('button')].map((b) => b.textContent)).toEqual(['로그인 창 열기', '연결 확인', '로그아웃']);
    }
    expect(row('naver').querySelector('button')!.textContent).toBe('계정 관리 열기');
  });

  it('reads only when opened: Naver summary and Instagram\'s saved verdict, no login or check', async () => {
    const api = {
      getAllBlogAccounts: vi.fn().mockResolvedValue({ success: true, accounts: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] }),
      accountSafety: vi.fn(async (id: string) => ({ success: true, state: { connection: id === 'c' ? { state: 'login-required' } : { state: 'connected' } } })),
      instagramStatus: vi.fn().mockResolvedValue({ state: 'connected', busy: false }),
      instagramCheck: vi.fn(), checkDropshotLogin: vi.fn(), checkGensparkLogin: vi.fn(), checkFlowLogin: vi.fn(),
    };
    mount(api);
    await refreshSettingsLoginHub();
    expect(chipOf('naver')).toBe('3개 중 2개 연결됨');
    expect(chipOf('instagram')).toBe('연결됨');
    expect(chipOf('dropshot')).toBe('확인 전 — [로그인 창 열기]를 눌러 주세요');
    for (const fn of [api.instagramCheck, api.checkDropshotLogin, api.checkGensparkLogin, api.checkFlowLogin]) expect(fn).not.toHaveBeenCalled();
  });

  it('calls the existing IPC from the buttons and shows the answer', async () => {
    const api = {
      checkGensparkLogin: vi.fn().mockResolvedValue({ loggedIn: false, phase: 'logged-out', message: '젠스파크 로그인이 필요합니다.' }),
      flowLogin: vi.fn().mockResolvedValue({ loggedIn: true, message: 'Flow 로그인 완료' }),
    };
    mount(api);
    click('genspark', 'check');
    click('flow', 'open');
    await flush();
    expect(api.checkGensparkLogin).toHaveBeenCalledOnce();
    expect(api.flowLogin).toHaveBeenCalledOnce();
    expect(chipOf('genspark')).toBe('로그인 필요');
    expect(chipOf('flow')).toBe('연결됨');
  });

  it('asks once before a logout and does nothing on cancel', async () => {
    const api = { instagramLogout: vi.fn().mockResolvedValue({ success: true, message: '이 PC에 저장된 인스타그램 로그인을 지웠습니다.' }) };
    mount(api);
    const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true);
    vi.stubGlobal('confirm', confirm);
    click('instagram', 'logout');
    await flush();
    expect(api.instagramLogout).not.toHaveBeenCalled();
    click('instagram', 'logout');
    await flush();
    expect(confirm).toHaveBeenLastCalledWith('이 PC에 저장된 인스타그램 로그인을 지웁니다. 계속할까요?');
    expect(api.instagramLogout).toHaveBeenCalledOnce();
    expect(chipOf('instagram')).toBe('로그인 필요');
  });

  it('opens the existing account manager window', () => {
    mount({});
    const open = vi.fn().mockResolvedValue(undefined);
    (window as any).openAccountManageWindow = open;
    click('naver', 'manage');
    expect(open).toHaveBeenCalledOnce();
  });
});
