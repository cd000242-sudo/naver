/**
 * [로그아웃] of Dropshot · Genspark · Flow: refused while the engine generates or logs in, clears its own site in the
 * open browser (or a short headless one), always releases the gate, and the Flow profile accessor exists.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { logoutEngineSite, type EngineLogoutPlan } from '../image/engineSiteLogout';
import { SITE_TARGETS } from '../image/siteDataLogout';

function plan(over: Partial<EngineLogoutPlan> = {}): EngineLogoutPlan {
  return { label: '젠스파크', profileDir: 'C:/nowhere/genspark-profile', openContext: () => null, begin: vi.fn(() => true), end: vi.fn(), ...over };
}

describe('logoutEngineSite', () => {
  it('clears the engine\'s own site in its open browser and releases the gate', async () => {
    const open = { close: vi.fn() };
    const clear = vi.fn(async () => undefined);
    const p = plan({ openContext: () => open as never });
    const reply = await logoutEngineSite('genspark', { plan: p, deps: { clear } });
    expect(reply).toEqual({ success: true, message: '이 PC에 저장된 젠스파크 로그인을 지웠습니다.' });
    expect(clear).toHaveBeenCalledWith(open, SITE_TARGETS.genspark);
    expect(p.end).toHaveBeenCalled();
  });
  it('never clears a profile that belongs to another tool (Flow through AdsPower)', async () => {
    const clear = vi.fn();
    const p = plan({ label: 'Flow', refuse: 'Flow 가 AdsPower 브라우저로 연결돼 있습니다. 로그아웃은 AdsPower 에서 직접 해 주세요.', openContext: () => ({}) as never });
    const reply = await logoutEngineSite('flow', { plan: p, deps: { clear } });
    expect(reply.success).toBe(false);
    expect(reply.message).toContain('AdsPower');
    expect(clear).not.toHaveBeenCalled();
    expect(p.begin).not.toHaveBeenCalled();
  });
  it('refuses while the engine is generating or logging in', async () => {
    const clear = vi.fn();
    const p = plan({ begin: () => false });
    const reply = await logoutEngineSite('dropshot', { plan: p, deps: { clear } });
    expect(reply.code).toBe('BUSY');
    expect(clear).not.toHaveBeenCalled();
    expect(p.end).not.toHaveBeenCalled();
  });
  it('reports nothing saved for a missing profile and a failure as a short line, gate released', async () => {
    const p = plan();
    expect((await logoutEngineSite('flow', { plan: p })).message).toBe('이 PC에 저장된 젠스파크 로그인이 없습니다.');
    const failing = plan({ openContext: () => ({}) as never });
    const reply = await logoutEngineSite('flow', { plan: failing, deps: { clear: async () => { throw new Error('boom\nstack'); } } });
    expect(reply).toEqual({ success: false, message: '젠스파크 로그인을 지우지 못했습니다 (boom).' });
    expect(failing.end).toHaveBeenCalled();
  });
  it('Flow exposes its profile folder and open browser for the logout', () => {
    expect(readFileSync('src/image/flowGenerator.ts', 'utf8')).toMatch(/export function getFlowLogoutTarget\(\)/);
  });
});
