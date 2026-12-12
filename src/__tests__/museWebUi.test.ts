// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMuseWebConnectionRow, ensureMuseWebReady, museWebStatusChip, readMuseWebStatus, assertMuseWebVisionSupported } from '../renderer/modules/museWebConnect';
import { resolveTextModelSelection, resolvePersistedTextModelConfig } from '../renderer/utils/agentProductPolicyUi';
import { mountQuickAgentSelector } from '../renderer/modules/quickAgentSelector';
import { UnifiedDOMCache } from '../renderer/modules/unifiedDOMCache';
import { populateEngineSelect, updateCostPreview, studioEngineCostKrw } from '../renderer/modules/imageGenStudioCore';
import { publishPreflightEnsureReady } from '../renderer/modules/publishStartPreflight';
import { createMuseCodeConnectionRow, ensureMuseCodeReady, museCodeStatusChip } from '../renderer/modules/museWebConnect';


afterEach(() => { document.body.replaceChildren(); vi.restoreAllMocks(); });

describe('Muse Code UI', () => {
  it('uses only CLI readiness and starts login exclusively on request', async () => {
    let ready = false;
    const api = {
      museCodeStatus: vi.fn(async () => ({state: ready ? 'ready' as const : 'login-required' as const, detail:''})),
      museCodeLogin: vi.fn(async () => { ready = true; return {success:true,message:''}; }),
      museWebStatus: vi.fn(),
    };
    const view = createMuseCodeConnectionRow(api);
    document.body.append(view.row);
    expect(view.row.dataset.site).toBe('muse-code');
    await view.refresh();
    expect(view.row.textContent).toContain('로그인 필요');
    expect(api.museCodeLogin).not.toHaveBeenCalled();
    const login = view.row.querySelector<HTMLButtonElement>('[data-action="login"]')!;
    const check = view.row.querySelector<HTMLButtonElement>('[data-action="check"]')!;
    login.click();
    expect(view.row.textContent).toContain('브라우저');
    expect(check.disabled).toBe(true);
    login.click();
    await vi.waitFor(() => expect(view.row.textContent).toContain('연결됨'));
    expect(api.museCodeLogin).toHaveBeenCalledOnce();
    check.click();
    await vi.waitFor(() => expect(check.disabled).toBe(false));
    expect(await ensureMuseCodeReady(api)).toBe(true);
    expect(api.museWebStatus).not.toHaveBeenCalled();
    expect(() => assertMuseWebVisionSupported('muse-code')).toThrow('사진 분석');
  });
  it('keeps unavailable CLI states separate from web login and hides private errors', async () => {
    window.alert = vi.fn();
    expect(await ensureMuseCodeReady({})).toBe(false);
    expect(museCodeStatusChip({state:'not-installed',detail:''}).text).toContain('설치 필요');
    expect(museCodeStatusChip({state:'unavailable',detail:''}).tone).not.toBe('ok');
    const view = createMuseCodeConnectionRow({
      museCodeStatus: async () => { throw new Error('private'); },
      museCodeLogin: async () => { throw new Error('private'); },
    });
    await view.refresh();
    const login = view.row.querySelector<HTMLButtonElement>('[data-action="login"]')!;
    login.click();
    await vi.waitFor(() => expect(login.disabled).toBe(false));
    expect(view.row.textContent).not.toMatch(/private|LDB/);
    expect(view.row.textContent).toContain('로그인');
  });
});

describe('Muse web UI', () => {
  it('preserves the web selection instead of silently selecting Gemini API', () => {
    expect(resolveTextModelSelection('muse-web', '', false)).toEqual({model:'muse-web',provider:'muse-web'});
    expect(resolvePersistedTextModelConfig({primaryGeminiTextModel:'muse-web',defaultAiProvider:'muse-web'},false).changed).toBe(false);
  });
  it('keeps Muse selections in generation fields and does not substitute a billed engine', () => {
    document.body.innerHTML='<input id="unified-generator" value="gemini"><input type="radio" name="primaryGeminiTextModel" value="muse-web" checked>';
    UnifiedDOMCache.init(); expect(UnifiedDOMCache.getGenerator()).toBe('muse-web');
    localStorage.setItem('globalImageSource','muse-web-image'); expect(UnifiedDOMCache.getImageSource()).toBe('muse-web-image');
    localStorage.removeItem('globalImageSource'); UnifiedDOMCache.unifiedGenerator=null;
  });
  it('checks a Muse image engine before a batch starts and rejects photo analysis explicitly', async () => {
    window.alert=vi.fn();
    const api={museWebStatus:async()=>({state:'disconnected' as const,lastSeenAt:null})} as any;
    expect(await publishPreflightEnsureReady({generator:'gemini',imageSources:['muse-web-image']},api)).toBe(false);
    expect(()=>assertMuseWebVisionSupported('muse-web')).toThrow('사진 분석');
    expect(()=>assertMuseWebVisionSupported('agent-codex')).not.toThrow();
  });
  it('offers Muse in the image studio without an unlimited/free price claim', () => {
    document.body.innerHTML='<select id="imgstudio-engine"></select><div id="imgstudio-engine-note"></div><textarea id="imgstudio-prompt">정돈된 책상</textarea><input id="imgstudio-count" value="1"><div id="imgstudio-cost"></div>';
    populateEngineSelect(); const select=document.getElementById('imgstudio-engine') as HTMLSelectElement;
    select.value='muse-web-image'; updateCostPreview(); expect(select.value).toBe('muse-web-image');
    expect(document.getElementById('imgstudio-cost')!.textContent).toContain('계정의 사용 한도');
    expect(studioEngineCostKrw('muse-web-image')).toBeNull();
  });
  it('reads readiness without opening a browser, reading a token, or probing CLI subscriptions', async () => {
    const api = {museWebStatus:vi.fn(async()=>({state:'ready' as const,lastSeenAt:1})),museWebConnectionInfo:vi.fn(),museWebOpen:vi.fn()};
    const view = createMuseWebConnectionRow(api); document.body.append(view.row); await view.refresh();
    expect(view.row.textContent).toContain('연결됨');
    expect(api.museWebConnectionInfo).not.toHaveBeenCalled(); expect(api.museWebOpen).not.toHaveBeenCalled();
    expect(await ensureMuseWebReady(api)).toBe(true);
  });
  it('does not label an unconnected extension as a logged-out Muse account', async () => {
    const view = createMuseWebConnectionRow({museWebStatus:async()=>({state:'disconnected',lastSeenAt:null})});
    await view.refresh(); expect(view.row.textContent).toContain('LDB 워커 연결 필요');
    expect(view.row.textContent).not.toContain('구독');
  });
  it('reveals setup instructions without loading a pairing secret until explicitly copied', async () => {
    const api = {museWebStatus:vi.fn(async()=>({state:'ready' as const,lastSeenAt:1})),museWebConnectionInfo:vi.fn(async()=>({port:47635,token:'private-pair-token'}))};
    const write = vi.spyOn(navigator.clipboard,'writeText').mockResolvedValue();
    const view = createMuseWebConnectionRow(api); document.body.append(view.row);
    view.row.querySelector<HTMLButtonElement>('[data-action="setup"]')!.click();
    expect(view.row.textContent).toMatch(/LDB 워커.*Muse 연결.*앱 연결.*Muse 작업 창 열기/);
    expect(view.row.textContent).not.toMatch(/개발자 모드|압축해제|확장 폴더/);
    expect(view.row.querySelector('[data-action="folder"]')).toBeNull();
    expect(api.museWebConnectionInfo).not.toHaveBeenCalled();
    view.row.querySelector<HTMLButtonElement>('[data-action="copy"]')!.click();
    await vi.waitFor(()=>expect(write).toHaveBeenCalledWith('private-pair-token'));
    expect(view.row.textContent).not.toContain('private-pair-token');
  });
  it('blocks disconnected and busy web engines before work starts without CLI login requests', async () => {
    const alert = vi.fn(); window.alert = alert;
    for(const state of ['disconnected','busy','login-required'] as const) expect(await ensureMuseWebReady({museWebStatus:async()=>({state,lastSeenAt:null})})).toBe(false);
    expect(alert.mock.calls.flat().join(' ')).not.toContain('CLI');
    expect(alert.mock.calls[0][0]).toContain('LDB 워커');
  });
  it('uses honest unavailable states and contains failures without leaking details', async () => {
    expect(museWebStatusChip(undefined)).toEqual({text:'확인 못 함',tone:'unknown'});
    expect(museWebStatusChip({state:'busy',lastSeenAt:1}).text).toBe('생성 중');
    expect(museWebStatusChip({state:'login-required',lastSeenAt:1}).text).toContain('웹 로그인');
    expect(await readMuseWebStatus({})).toBeUndefined();
    expect(await readMuseWebStatus({museWebStatus:async()=>{throw new Error('private');}})).toBeUndefined();
    const view=createMuseWebConnectionRow({}); document.body.append(view.row); await view.refresh();
    for(const action of ['open','copy']) {
      const button=view.row.querySelector<HTMLButtonElement>(`[data-action="${action}"]`)!; button.click();
      await vi.waitFor(()=>expect(button.disabled).toBe(false));
      expect(view.row.textContent).toContain('작업을 완료하지 못했습니다');
    }
    expect(view.row.textContent).not.toContain('private');
  });
  it('opens Muse only on explicit action and refreshes status', async () => {
    const api={museWebStatus:vi.fn(async()=>({state:'ready' as const,lastSeenAt:1})),museWebOpen:vi.fn(async()=>{})};
    const view=createMuseWebConnectionRow(api); document.body.append(view.row);
    for(const action of ['open','check']) {
      const button=view.row.querySelector<HTMLButtonElement>(`[data-action="${action}"]`)!; button.click();
      await vi.waitFor(()=>expect(button.disabled).toBe(false));
    }
    expect(api.museWebOpen).toHaveBeenCalledOnce();
    expect(api.museWebStatus).toHaveBeenCalledOnce(); expect(view.row.textContent).toContain('연결됨');
  });
  it('selects Muse from the usual quick selector and stores only the two engine fields', async () => {
    document.body.innerHTML='<section id="quick"></section><input id="unified-generator"><input type="radio" name="primaryGeminiTextModel" value="muse-web">';
    let config={primaryGeminiTextModel:'agent-claude',defaultAiProvider:'agent-claude'};
    const api={getConfig:async()=>config,saveConfig:vi.fn(async(patch)=>config={...config,...patch}),agentStatus:vi.fn(async()=>({success:true,status:{available:true}})),museWebStatus:async()=>({state:'ready' as const,lastSeenAt:1})};
    const root=document.getElementById('quick')!; const view=mountQuickAgentSelector(root,api); await view.refresh();
    root.querySelector<HTMLButtonElement>('[data-quick-agent="muse"]')!.click();
    await vi.waitFor(()=>expect(api.saveConfig).toHaveBeenCalledWith({primaryGeminiTextModel:'muse-web',defaultAiProvider:'muse-web'}));
    await vi.waitFor(()=>expect((document.getElementById('unified-generator') as HTMLInputElement).value).toBe('muse-web'));
    expect(api.agentStatus).not.toHaveBeenCalledWith('muse'); view.destroy();
  });
});
