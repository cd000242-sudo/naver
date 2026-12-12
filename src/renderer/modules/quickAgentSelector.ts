import { agentLoginStateChip, agentLoginStateName, agentLoginStateOfReply, type AgentLoginStateProvider, type AgentLoginStatusReply } from '../utils/agentLoginState.js';
import { restoreTextModelRadio } from '../utils/settingsModal.js';
import { museCodeStatusChip, readMuseCodeStatus, museWebStatusChip, readMuseWebStatus, type MuseWebUiApi } from './museWebConnect.js';

interface QuickAgentConfig { primaryGeminiTextModel?: string; defaultAiProvider?: string }
interface QuickAgentApi extends MuseWebUiApi {
  getConfig(): Promise<QuickAgentConfig>;
  saveConfig(patch: QuickAgentConfig): Promise<QuickAgentConfig>;
  agentStatus?(provider: AgentLoginStateProvider, options?: { forceRefresh: boolean }): Promise<AgentLoginStatusReply>;
}
type QuickAgentProvider = AgentLoginStateProvider | 'muse' | 'muse-code';
const QUICK_AGENT_PROVIDERS: readonly QuickAgentProvider[] = ['claude', 'codex', 'gemini', 'muse-code', 'muse'];
function quickAgentModel(provider: QuickAgentProvider): string {
  if (provider === 'muse-code') return provider;
  return provider === 'muse' ? 'muse-web' : `agent-${provider}`;
}
function quickAgentName(provider: QuickAgentProvider): string {
  if (provider === 'muse-code') return 'Muse Code';
  return provider === 'muse' ? 'Muse 웹' : agentLoginStateName(provider);
}

async function quickAgentConfirm(api: QuickAgentApi, model: string): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const config = await api.getConfig();
      if (config.primaryGeminiTextModel === model && config.defaultAiProvider === model) return;
    } catch { /* A completed save can race startup reads; retry before reporting an unconfirmed selection. */ }
    if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 200));
  }
  throw new Error('Engine save unconfirmed');
}

async function quickAgentStatus(api: QuickAgentApi, provider: AgentLoginStateProvider, forceRefresh = false): Promise<AgentLoginStatusReply | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      forceRefresh ? api.agentStatus?.(provider, { forceRefresh: true }) : api.agentStatus?.(provider),
      new Promise<undefined>(resolve => { timer = setTimeout(() => resolve(undefined), 15000); }),
    ]);
  } catch { return undefined; }
  finally { if (timer) clearTimeout(timer); }
}

/** Only the two engine fields are saved. Unsaved settings inputs and the article are never submitted here. */
export function mountQuickAgentSelector(root: HTMLElement, api: QuickAgentApi): { refresh: () => Promise<void>; destroy: () => void } {
  root.classList.add('quick-agent-selector');
  const heading = document.createElement('div'); heading.className = 'quick-agent-heading';
  const title = document.createElement('strong'); title.textContent = '글쓰기 에이전트';
  const recheck = document.createElement('button'); recheck.type = 'button'; recheck.dataset.quickRefresh = 'true';
  recheck.textContent = '연결 상태 새로고침'; recheck.addEventListener('click', () => { void refreshStatuses(true); });
  heading.append(title, recheck);
  const row = document.createElement('div'); row.className = 'quick-agent-options';
  row.setAttribute('role', 'group'); row.setAttribute('aria-label', '글쓰기 에이전트 선택');
  const note = document.createElement('p'); note.className = 'quick-agent-note'; note.setAttribute('role', 'status');
  let savedModel = '', activeModel = '', ready = false, busy = false, alive = true, configSequence = 0, statusSequence = 0;
  const controls = QUICK_AGENT_PROVIDERS.map(provider => {
    const button = document.createElement('button'); button.type = 'button'; button.dataset.quickAgent = provider;
    button.setAttribute('aria-pressed', 'false'); button.disabled = true;
    const name = document.createElement('span'); name.textContent = quickAgentName(provider);
    const active = document.createElement('span'); active.className = 'quick-agent-active'; active.textContent = '사용 중'; active.hidden = true;
    const status = document.createElement('span'); status.className = 'quick-agent-status'; status.textContent = '확인 중';
    button.append(name, active, status); row.append(button);
    button.addEventListener('click', () => { void select(provider); });
    return { provider, button, active, status };
  });
  const connect = document.createElement('button'); connect.type = 'button'; connect.dataset.quickConnect = 'true';
  connect.className = 'quick-agent-connect'; connect.textContent = '연결 관리';
  connect.addEventListener('click', () => document.getElementById('open-login-manage')?.click());
  row.append(connect); root.replaceChildren(heading, row, note);

  function paint(message?: string, error = false): void {
    if (!alive) return;
    for (const control of controls) {
      const selected = ready && activeModel === quickAgentModel(control.provider);
      control.button.setAttribute('aria-pressed', String(selected)); control.active.hidden = !selected;
      control.button.disabled = busy || !ready;
    }
    root.setAttribute('aria-busy', String(busy)); note.dataset.error = String(error);
    note.textContent = message ?? (ready
      ? (activeModel !== savedModel ? '환경설정에서 변경한 엔진입니다. 여기서 선택하면 바로 저장됩니다.'
        : QUICK_AGENT_PROVIDERS.some(provider => quickAgentModel(provider) === activeModel) ? '선택하면 바로 저장됩니다. 다음 글 생성부터 적용됩니다.' : '현재 환경설정의 API 엔진을 사용 중입니다. 에이전트를 선택하면 전환됩니다.')
      : '저장된 에이전트를 확인하고 있습니다.');
  }

  async function refreshStatuses(forceRefresh = false): Promise<void> {
    if (!alive) return;
    const sequence = ++statusSequence;
    recheck.disabled = true;
    await Promise.all(controls.map(async control => {
      control.status.textContent = '확인 중'; control.status.dataset.tone = 'unknown';
      const chip = control.provider === 'muse'
        ? museWebStatusChip(await readMuseWebStatus(api))
        : control.provider === 'muse-code'
        ? museCodeStatusChip(await readMuseCodeStatus(api))
        : agentLoginStateChip(agentLoginStateOfReply(await quickAgentStatus(api, control.provider, forceRefresh)));
      if (!alive || sequence !== statusSequence) return;
      control.status.textContent = chip.text; control.status.dataset.tone = chip.tone;
    }));
    if (alive && sequence === statusSequence) recheck.disabled = false;
  }

  function syncExecution(model: string): void {
    restoreTextModelRadio(model);
    const provider = QUICK_AGENT_PROVIDERS.find(item => model === quickAgentModel(item));
    if (!provider) return;
    const generator = document.getElementById('unified-generator') as HTMLInputElement | null;
    if (generator) generator.value = model;
    const summary = document.getElementById('nav-text-engine-status');
    if (summary) summary.textContent = `현재: ${quickAgentName(provider)}`;
  }

  async function refresh(): Promise<void> {
    if (!alive || busy) return;
    const sequence = ++configSequence;
    const statuses = refreshStatuses();
    try {
      const config = await api.getConfig();
      if (!alive || sequence !== configSequence || busy) return;
      const wasReady = ready, previousSaved = savedModel;
      savedModel = config.primaryGeminiTextModel || config.defaultAiProvider || '';
      const adoptSaved = !wasReady || activeModel === previousSaved;
      if (adoptSaved) activeModel = savedModel;
      ready = true;
      if (adoptSaved) syncExecution(savedModel);
      paint();
    } catch {
      if (alive && sequence === configSequence) paint('설정을 불러오지 못했습니다. 창을 다시 활성화해 재시도해 주세요.', true);
    }
    await statuses;
  }

  async function select(provider: QuickAgentProvider): Promise<void> {
    if (!ready || busy) return;
    busy = true; ++configSequence; paint('선택한 에이전트를 저장하고 있습니다.');
    let written = false;
    try {
      const model = quickAgentModel(provider);
      await api.saveConfig({ primaryGeminiTextModel: model, defaultAiProvider: model });
      written = true;
      await quickAgentConfirm(api, model);
      if (!alive) return;
      savedModel = model; activeModel = model;
      syncExecution(model);
      paint(`${quickAgentName(provider)} 저장 완료 · 다음 글 생성부터 적용됩니다.`);
    } catch { paint(written ? '저장 확인을 완료하지 못했습니다. 다시 선택해 주세요.' : '저장하지 못했습니다. 이전 선택을 유지합니다. 다시 선택해 주세요.', true); }
    finally {
      busy = false;
      if (alive) {
        root.setAttribute('aria-busy', 'false');
        for (const control of controls) control.button.disabled = !ready;
      }
    }
  }
  const onSaved = () => { void refresh(); };
  const onAccount = () => { void refreshStatuses(); };
  const onRadio = (event: Event) => {
    const input = event.target as HTMLInputElement | null;
    if (input?.name === 'primaryGeminiTextModel' && input.checked) { activeModel = input.value; paint(); }
  };
  document.addEventListener('change', onRadio);
  window.addEventListener('text-engine-saved', onSaved);
  window.addEventListener('agent-account-changed', onAccount);
  window.addEventListener('muse-web-status-changed', onAccount);
  window.addEventListener('muse-code-status-changed', onAccount);
  window.addEventListener('focus', onSaved);
  paint(); void refresh();
  return { refresh, destroy: () => {
    alive = false; window.removeEventListener('text-engine-saved', onSaved);
    document.removeEventListener('change', onRadio);
    window.removeEventListener('agent-account-changed', onAccount); window.removeEventListener('focus', onSaved);
    window.removeEventListener('muse-web-status-changed', onAccount);
    window.removeEventListener('muse-code-status-changed', onAccount);
  } };
}

export function initQuickAgentSelector(): void {
  const note = document.querySelector('.app-header > .summary-note[data-risk-warning]');
  const api = (window as unknown as { api?: QuickAgentApi }).api;
  if (!note || !api || document.getElementById('quick-agent-selector')) return;
  const root = document.createElement('section'); root.id = 'quick-agent-selector';
  root.setAttribute('aria-label', '에이전트 빠른 선택'); note.before(root);
  mountQuickAgentSelector(root, api);
}
