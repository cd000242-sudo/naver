// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loginManageAgentRows, loginManageRefreshAgents } from '../renderer/modules/loginManageAgents';

const ready = { success: true, status: { installed: true, loggedIn: true, available: true } };
const flush = () => new Promise(resolve => setTimeout(resolve, 0));
function mount() {
  const api = {
    agentStatus: vi.fn().mockResolvedValue(ready),
    agentInstall: vi.fn().mockResolvedValue({ success: true, version: '1.2.3' }),
    agentLogin: vi.fn(),
    onAgentInstallProgress: vi.fn().mockReturnValue(vi.fn()),
  };
  (window as any).api = api;
  const rows = loginManageAgentRows({ openDetails: vi.fn() });
  document.body.replaceChildren(...rows);
  const row = rows[1];
  const button = (action: string) => row.querySelector<HTMLButtonElement>(`[data-action="${action}"]`)!;
  const note = () => row.querySelector('.login-manage-note')!.textContent;
  const chip = () => row.querySelector('.login-chip')!.textContent;
  return { api, row, button, note, chip };
}
afterEach(() => { document.body.replaceChildren(); vi.clearAllMocks(); });

describe('agent login manager actions', () => {
  it('offers explicit check and compatible install/update without starting either on mount', async () => {
    const c = mount(); await loginManageRefreshAgents();
    expect(c.button('check')?.textContent).toBe('연결 확인');
    expect(c.button('install')?.textContent).toBe('설치 · 업데이트');
    expect(c.button('install').title).toContain('앱 호환');
    expect(c.api.agentInstall).not.toHaveBeenCalled(); expect(c.api.agentLogin).not.toHaveBeenCalled();
    expect(c.api.agentStatus).toHaveBeenCalledWith('codex');
  });
  it('explicit check bypasses the cached status and shares the result with the main header', async () => {
    const c = mount(); const changed = vi.fn(); window.addEventListener('agent-account-changed', changed);
    c.button('check').click(); await flush();
    expect(c.api.agentStatus).toHaveBeenCalledWith('codex', { forceRefresh: true });
    expect(c.chip()).toBe('연결됨'); expect(c.note()).toContain('연결됨');
    expect(c.api.agentInstall).not.toHaveBeenCalled(); expect(c.api.agentLogin).not.toHaveBeenCalled();
    expect((changed.mock.calls[0][0] as CustomEvent).detail).toEqual({ provider: 'codex' });
    window.removeEventListener('agent-account-changed', changed);
  });
  it('installs through the existing provider API then verifies installation and login independently', async () => {
    const c = mount(); c.api.agentStatus.mockResolvedValue({ success: true, status: { installed: true, loggedIn: false } });
    c.button('install').click(); await flush();
    expect(c.api.agentInstall).toHaveBeenCalledExactlyOnceWith('codex');
    expect(c.api.agentStatus).toHaveBeenCalledWith('codex', { forceRefresh: true });
    expect(c.chip()).toBe('로그인 필요'); expect(c.note()).toContain('설치 완료'); expect(c.note()).toContain('로그인');
    expect(c.api.agentLogin).not.toHaveBeenCalled();
    expect(c.api.onAgentInstallProgress.mock.results[0].value).toHaveBeenCalledOnce();
  });
  it('locks every action while installing and ignores unrelated or late progress events', async () => {
    const c = mount(); let finish!: (reply: any) => void;
    c.api.agentInstall.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    c.button('install').click(); c.button('install').click(); c.button('check').click(); c.button('login').click();
    expect(c.api.agentInstall).toHaveBeenCalledOnce(); expect(c.button('check').disabled).toBe(true);
    const progress = c.api.onAgentInstallProgress.mock.calls[0][0];
    progress({ provider: 'claude', message: '다른 설치' }); expect(c.note()).not.toContain('다른 설치');
    progress({ provider: 'codex', message: '다운로드 중' }); expect(c.note()).toBe('다운로드 중');
    finish({ success: true }); await flush();
    const result = c.note(); progress({ provider: 'codex', message: '늦은 진행' }); expect(c.note()).toBe(result);
    expect(c.button('check').disabled).toBe(false);
  });
  it('keeps failed installation visible and does not report completion', async () => {
    const c = mount(); c.api.agentInstall.mockResolvedValue({ success: false, message: '설치 서버에 연결할 수 없습니다.' });
    c.button('install').click(); await flush();
    expect(c.note()).toContain('설치 서버'); expect(c.note()).not.toContain('설치 완료');
    expect(c.row.querySelector<HTMLElement>('.login-manage-note')!.dataset.failed).toBe('true');
    expect(c.button('install').disabled).toBe(false);
  });
  it('handles thrown errors without exposing internal credentials and releases controls', async () => {
    const c = mount(); c.api.agentInstall.mockRejectedValue(new Error('secret-token'));
    c.button('install').click(); await flush();
    expect(c.note()).not.toContain('secret-token'); expect(c.note()).toContain('실패');
    expect(c.button('install').disabled).toBe(false);
  });
  it('does not claim installation was verified when the post-install probe fails', async () => {
    const c = mount(); c.api.agentStatus.mockRejectedValue(new Error('private details'));
    c.button('install').click(); await flush();
    expect(c.chip()).toBe('확인 못 함'); expect(c.note()).toContain('확인하지 못했습니다');
    expect(c.note()).not.toContain('설치 완료');
  });
  it('discards an older background probe that returns after an explicit check', async () => {
    const c = mount(); let finish!: (reply: any) => void;
    c.api.agentStatus.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const pending = loginManageRefreshAgents(['codex']);
    c.button('check').click(); await flush();
    finish({ success: true, status: { installed: false } }); await pending;
    expect(c.chip()).toBe('연결됨');
  });
});
