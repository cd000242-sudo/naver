/**
 * IPC of the "로그인 연결" section: every channel is registered, reaches its function and answers with a plain object
 * (never a throw) when the function fails. The preload exposes each channel.
 */
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ handlers: new Map<string, (...args: unknown[]) => unknown>(), engine: vi.fn() }));
const electronMock = vi.hoisted(() => ({ ipcMain: { handle: (channel: string, fn: (...args: unknown[]) => unknown) => mocks.handlers.set(channel, fn) } }));
vi.mock('electron', () => electronMock);
vi.mock('./mocks/electron', () => electronMock);
vi.mock('../social/instagram/instagramSession.js', () => ({
  instagramSessionStatus: async () => ({ state: 'connected', checkedAt: 1, busy: false }),
  checkInstagramSession: async () => { throw new Error('chrome missing\nstack'); },
  openInstagramLoginWindow: async () => ({ state: 'connected', message: 'ok' }),
  logoutInstagram: async () => ({ success: true, message: 'done' }),
}));
vi.mock('../image/engineSiteLogout.js', () => ({ logoutEngineSite: mocks.engine }));

const CHANNELS = ['instagram:status', 'instagram:check', 'instagram:open-login', 'instagram:logout', 'dropshot:logout', 'genspark:logout', 'flow:logout'];

beforeAll(async () => {
  const { registerLoginHubHandlers } = await import('../main/ipc/loginHubHandlers');
  registerLoginHubHandlers();
});

describe('registerLoginHubHandlers', () => {
  it('registers every channel and the preload invokes each one', () => {
    const preload = readFileSync('src/preload.ts', 'utf8');
    for (const channel of CHANNELS) {
      expect(mocks.handlers.has(channel), channel).toBe(true);
      expect(preload, channel).toContain(`ipcRenderer.invoke('${channel}')`);
    }
  });
  it('passes the answers through and turns a failure into a short message', async () => {
    await expect(mocks.handlers.get('instagram:status')!()).resolves.toMatchObject({ state: 'connected' });
    await expect(mocks.handlers.get('instagram:check')!()).resolves.toEqual({ state: 'unavailable', message: '인스타그램 연결을 확인하지 못했습니다 (chrome missing)' });
    await expect(mocks.handlers.get('instagram:logout')!()).resolves.toEqual({ success: true, message: 'done' });
  });
  it('sends each engine logout to its own kind', async () => {
    mocks.engine.mockResolvedValue({ success: true, message: 'x' });
    await mocks.handlers.get('dropshot:logout')!();
    await mocks.handlers.get('genspark:logout')!();
    await mocks.handlers.get('flow:logout')!();
    expect(mocks.engine.mock.calls.map((call) => call[0])).toEqual(['dropshot', 'genspark', 'flow']);
    mocks.engine.mockRejectedValueOnce(new Error('boom'));
    await expect(mocks.handlers.get('flow:logout')!()).resolves.toMatchObject({ success: false });
  });
});
