// @vitest-environment happy-dom
/**
 * Saved-login lines (네이버 · 인스타그램 · 드롭샷 · 젠스파크 · Flow). 2026-12-01: they moved from the settings into the
 * "로그인 관리" window (loginManageDialog.test.ts covers the window). Here, the lines themselves: refreshing only reads
 * (no login/check call), each button calls the existing IPC, [로그아웃] asks once and does nothing on "cancel", and the
 * Naver line counts connected accounts.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loginHubBuildRows, refreshLoginHubRows } from '../renderer/utils/settingsLoginHub';

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function mount(api: Record<string, unknown>) {
  (window as any).api = api;
  const host = document.createElement('div');
  host.id = 'hub-host';
  host.append(...loginHubBuildRows());
  document.body.replaceChildren(host);
}
const row = (site: string) => document.querySelector<HTMLElement>(`#hub-host [data-site="${site}"]`)!;
const chipOf = (site: string) => row(site).querySelector('.login-chip')!.textContent;
const click = (site: string, action: string) => row(site).querySelector<HTMLButtonElement>(`button[data-action="${action}"]`)!.click();

afterEach(() => { document.body.innerHTML = ''; vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('saved-login lines', () => {
  it('five short lines: Naver with the account manager, four sites with three buttons', () => {
    mount({});
    expect([...document.querySelectorAll<HTMLElement>('#hub-host [data-site]')].map((el) => el.dataset.site)).toEqual(['naver', 'instagram', 'dropshot', 'genspark', 'flow']);
    for (const site of ['instagram', 'dropshot', 'genspark', 'flow']) {
      expect([...row(site).querySelectorAll('button')].map((b) => b.textContent)).toEqual(['로그인 창 열기', '연결 확인', '로그아웃']);
    }
    expect(row('naver').querySelector('button')!.textContent).toBe('계정 관리 열기');
  });

  it('no dark-only inline colours: the look comes from the theme tokens (readable on every screen)', () => {
    mount({});
    for (const element of document.querySelectorAll<HTMLElement>('#hub-host *')) expect(element.getAttribute('style'), element.className).toBeNull();
  });

  it('reads only when refreshed: Naver summary and Instagram\'s saved verdict, no login or check', async () => {
    const api = {
      getAllBlogAccounts: vi.fn().mockResolvedValue({ success: true, accounts: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] }),
      accountSafety: vi.fn(async (id: string) => ({ success: true, state: { connection: id === 'c' ? { state: 'login-required' } : { state: 'connected' } } })),
      instagramStatus: vi.fn().mockResolvedValue({ state: 'connected', busy: false }),
      instagramCheck: vi.fn(), instagramOpenLogin: vi.fn(), checkDropshotLogin: vi.fn(), dropshotLogin: vi.fn(),
      checkGensparkLogin: vi.fn(), openGensparkLogin: vi.fn(), checkFlowLogin: vi.fn(), flowLogin: vi.fn(),
    };
    mount(api);
    await refreshLoginHubRows();
    expect(chipOf('naver')).toBe('3개 중 2개 연결됨');
    expect(chipOf('instagram')).toBe('연결됨');
    expect(chipOf('dropshot')).toBe('확인 전 — [로그인 창 열기]를 눌러 주세요');
    for (const fn of [api.instagramCheck, api.instagramOpenLogin, api.checkDropshotLogin, api.dropshotLogin, api.checkGensparkLogin,
      api.openGensparkLogin, api.checkFlowLogin, api.flowLogin]) expect(fn).not.toHaveBeenCalled();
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
    expect(row('genspark').querySelector<HTMLElement>('.login-manage-note')!.dataset.failed).toBe('true');
    expect(chipOf('flow')).toBe('연결됨');
    expect(row('flow').querySelector<HTMLElement>('.login-manage-note')!.dataset.failed).toBe('false');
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

  it('closes the 로그인 관리 window before the account manager opens (2026-12-01 사장님 "누르면 닫히면서 열리게")', () => {
    mount({});
    const dialog = document.createElement('dialog');
    dialog.append(document.getElementById('hub-host')!);
    document.body.append(dialog);
    dialog.setAttribute('open', '');
    const order: string[] = [];
    dialog.close = () => { order.push('close'); dialog.removeAttribute('open'); };
    (window as any).openAccountManageWindow = () => { order.push('open'); return Promise.resolve(); };
    click('naver', 'manage');
    expect(order).toEqual(['close', 'open']);
    expect(dialog.hasAttribute('open')).toBe(false);
  });
});
