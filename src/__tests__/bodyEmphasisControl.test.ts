// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { initBodyEmphasisControl, mountBodyEmphasisControl } from '../renderer/modules/bodyEmphasisControl';

const disposers: Array<() => void> = [];
afterEach(() => { disposers.splice(0).forEach(dispose => dispose()); document.body.replaceChildren(); document.getElementById('body-emphasis-style')?.remove(); vi.unstubAllGlobals(); });
function setup(value?: string) {
  document.body.innerHTML = '<section id="control"></section><textarea id="draft">보존할 원고</textarea>';
  let saved = { bodyEmphasis: value };
  const api = {
    getConfig: vi.fn(async () => ({ ...saved })),
    saveConfig: vi.fn(async (patch: { bodyEmphasis: string }) => { saved = { ...saved, ...patch }; return saved; }),
  };
  const root = document.getElementById('control')!;
  const controller = mountBodyEmphasisControl(root, api);
  disposers.push(controller.destroy);
  const select = root.querySelector('select')!;
  return { root, api, controller, select };
}
describe('body emphasis control', () => {
  it('defaults to important emphasis without overwriting the saved config or draft', async () => {
    const c = setup(); await c.controller.refresh();
    expect(c.select.value).toBe('important'); expect(c.select.disabled).toBe(false);
    expect(c.api.saveConfig).not.toHaveBeenCalled();
    expect((document.getElementById('draft') as HTMLTextAreaElement).value).toBe('보존할 원고');
  });
  it('saves only the emphasis choice, confirms it and restores it on a new mount', async () => {
    const c = setup(); await c.controller.refresh();
    c.select.value = 'none'; c.select.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(c.select.disabled).toBe(false));
    expect(c.api.saveConfig).toHaveBeenCalledExactlyOnceWith({ bodyEmphasis: 'none' });
    expect(c.select.value).toBe('none'); expect(c.root.textContent).toContain('저장 완료');
    c.controller.destroy(); const remount = mountBodyEmphasisControl(c.root, c.api); disposers.push(remount.destroy);
    await remount.refresh(); expect(c.root.querySelector('select')!.value).toBe('none');
  });
  it('reports failed persistence without exposing internal errors or changing the previous choice', async () => {
    const c = setup('profile'); await c.controller.refresh();
    c.api.saveConfig.mockRejectedValueOnce(new Error('private secret'));
    c.select.value = 'important'; c.select.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(c.root.textContent).toContain('저장 확인'));
    expect(c.select.value).toBe('profile'); expect(c.root.textContent).not.toContain('private secret');
  });
  it('does not claim a save whose readback differs and recovers the current setting on focus', async () => {
    const c = setup('profile'); await c.controller.refresh();
    c.api.saveConfig.mockResolvedValueOnce({ bodyEmphasis: 'none' });
    c.select.value = 'none'; c.select.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(c.root.textContent).toContain('저장 확인'));
    c.api.getConfig.mockResolvedValue({ bodyEmphasis: 'none' }); window.dispatchEvent(new Event('focus'));
    await vi.waitFor(() => expect(c.select.value).toBe('none'));
  });
  it('disables editing until config can be read and retries without silently replacing the saved choice', async () => {
    const c = setup('none'); c.api.getConfig.mockRejectedValueOnce(new Error('read failure'));
    await c.controller.refresh(); expect(c.select.disabled).toBe(true);
    expect(c.root.textContent).toContain('불러오지 못했습니다');
    await c.controller.refresh(); expect(c.select.value).toBe('none'); expect(c.select.disabled).toBe(false);
  });
  it('ignores old refreshes and pending saves after the view is destroyed', async () => {
    const c = setup(); await c.controller.refresh();
    let resolveRead!: (value: { bodyEmphasis: string }) => void;
    c.api.getConfig.mockReturnValueOnce(new Promise(resolve => { resolveRead = resolve; }));
    const oldRead = c.controller.refresh();
    c.api.getConfig.mockResolvedValue({ bodyEmphasis: 'profile' }); await c.controller.refresh();
    resolveRead({ bodyEmphasis: 'none' }); await oldRead; expect(c.select.value).toBe('profile');
    let resolveSave!: (value: { bodyEmphasis: string }) => void;
    c.api.saveConfig.mockReturnValueOnce(new Promise(resolve => { resolveSave = resolve; }));
    c.select.value = 'none'; c.select.dispatchEvent(new Event('change'));
    c.controller.destroy(); const snapshot = c.root.innerHTML;
    resolveSave({ bodyEmphasis: 'none' }); await new Promise(resolve => setTimeout(resolve, 0));
    await c.controller.refresh(); window.dispatchEvent(new Event('focus'));
    expect(c.root.innerHTML).toBe(snapshot);
  });
  it('mounts once under the shared publishing chooser and stays absent without that surface', async () => {
    expect(initBodyEmphasisControl()).toBeUndefined();
    document.body.innerHTML = '<div id="publish-flow-chooser"></div>';
    vi.stubGlobal('api', { getConfig: async () => ({ bodyEmphasis: 'none' }), saveConfig: vi.fn() });
    const controller = initBodyEmphasisControl()!; disposers.push(controller.destroy);
    await controller.refresh();
    expect(document.querySelector('#publish-flow-chooser + #body-emphasis-control')).not.toBeNull();
    expect(document.querySelector<HTMLSelectElement>('#body-emphasis-select')!.value).toBe('none');
    expect(initBodyEmphasisControl()).toBeUndefined();
  });
});
