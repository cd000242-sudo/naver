import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resolve } from 'path';
import { pathToFileURL } from 'url';
import { resolveTextModelSelection } from '../renderer/utils/agentProductPolicyUi';
import { resolveTextModelProfile } from '../runtime/modelRegistry';

vi.mock('../agentCli/museCode.js', () => ({
  getMuseCodeStatus: async () => ({ state: 'login-required' }),
  startMuseCodeLogin: async () => ({ success: true }),
}));

const state = vi.hoisted(() => ({
  handlers: new Map<string, (...args: any[]) => Promise<any>>(),
  start: vi.fn(), openExternal: vi.fn(),
}));
vi.mock('electron', () => ({
  ipcMain: { handle: (name: string, fn: any) => state.handlers.set(name, fn) },
  shell: { openExternal: state.openExternal },
}));
vi.mock('./mocks/electron', () => ({
  ipcMain: { handle: (name: string, fn: any) => state.handlers.set(name, fn) },
  shell: { openExternal: state.openExternal },
}));
vi.mock('../museWeb/index.js', () => ({
  startMuseWebBridge: state.start,
  getMuseWebStatus: () => ({ state: 'disconnected', lastSeenAt: null }),
  getMuseWebConnectionInfo: () => ({ port: 47635, token: 'test-only-connection-code' }),
}));
import { registerMuseWebHandlers } from '../main/ipc/museWebHandlers';

const rendererPath = resolve('test-renderer/index.html');
function event(url = pathToFileURL(rendererPath).href): any {
  const frame = { url };
  return { senderFrame: frame, sender: { mainFrame: frame, getURL: () => url } };
}
beforeEach(() => {
  state.handlers.clear(); vi.clearAllMocks();
  state.start.mockResolvedValue({});
  registerMuseWebHandlers({ trustedRendererPath: rendererPath,
    userDataPath: resolve('test-user-data') });
});
describe('Muse web IPC boundaries', () => {
  it('uses a distinct CLI route without starting the browser bridge', async () => {
    expect(resolveTextModelSelection('muse-code', '', false).provider).toBe('muse-code');
    expect(resolveTextModelProfile('muse-code').displayName).toBe('Muse Code');
    expect(await state.handlers.get('muse:code-status')!(event())).toEqual({ state: 'login-required' });
    expect(await state.handlers.get('muse:code-login')!(event())).toEqual({ success: true });
    expect(state.start).not.toHaveBeenCalled();
    expect(state.openExternal).not.toHaveBeenCalled();
  });
  it('keeps status read-only and starts the bridge only when connecting', async () => {
    expect(await state.handlers.get('muse:web-status')!(event())).toEqual({ state: 'disconnected', lastSeenAt: null });
    expect(state.start).not.toHaveBeenCalled();
    expect(await state.handlers.get('muse:web-connection')!(event())).toEqual({
      port: 47635, token: 'test-only-connection-code',
    });
    expect(state.start).toHaveBeenCalledWith({ tokenFile: resolve('test-user-data/muse-web-token') });
  });
  it.each(['https://muse.ai/', pathToFileURL(resolve('other/index.html')).href])('rejects untrusted sender %s', async url => {
    for (const handler of state.handlers.values()) await expect(handler(event(url))).rejects.toThrow('신뢰');
    expect(state.start).not.toHaveBeenCalled();
    expect(state.openExternal).not.toHaveBeenCalled();
  });
  it('rejects subframes before disclosing the pairing code', async () => {
    const value = event(); value.senderFrame = { url: value.senderFrame.url };
    await expect(state.handlers.get('muse:web-connection')!(value)).rejects.toThrow('신뢰');
  });
  it('opens only the fixed Muse URL and exposes no standalone extension folder', async () => {
    await state.handlers.get('muse:web-open')!(event(), 'https://evil.example/');
    expect(state.openExternal).toHaveBeenCalledWith('https://muse.ai/');
    expect(state.handlers.has('muse:web-extension-folder')).toBe(false);
  });
  it('rejects relative paths even when the extension folder is no longer required', () => {
    expect(() => registerMuseWebHandlers({ trustedRendererPath: rendererPath, userDataPath: 'relative' })).toThrow('절대 경로');
  });
});
