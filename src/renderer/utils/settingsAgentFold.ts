// src/renderer/utils/settingsAgentFold.ts
// Each agent card of the settings folds on its own (2026-12-01 사장님: "클로드코드/코덱스/제미나이 각각 따로 접어주고").
// All three start folded. The folded line is the existing card label (engine radio + name + "사용 중" + one login word),
// so an engine can be picked without unfolding; the body holds the moved nodes (actions, model, accounts, usage).
// Nodes are only moved, never rebuilt: radio group, values, status refresh and handlers stay as they were.
// NOTE: inline bundle = single scope. Every top-level identifier here is prefixed settingsAgentFold* / SETTINGS_AGENT_FOLD_*.
import {
  agentLoginStateChip, agentLoginStateName, agentLoginStateOfText, type AgentLoginStateProvider,
} from './agentLoginState.js';

const SETTINGS_AGENT_FOLD_KEY = 'settingsAgentFoldOpen.v1';
const SETTINGS_AGENT_FOLD_PROVIDERS: readonly AgentLoginStateProvider[] = ['claude', 'codex', 'gemini'];
let settingsAgentFoldListening = false;

function settingsAgentFoldStored(): Partial<Record<AgentLoginStateProvider, boolean>> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(SETTINGS_AGENT_FOLD_KEY) || '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Partial<Record<AgentLoginStateProvider, boolean>> : {};
  } catch {
    return {};
  }
}

function settingsAgentFoldRemember(provider: AgentLoginStateProvider, open: boolean): void {
  try {
    localStorage.setItem(SETTINGS_AGENT_FOLD_KEY, JSON.stringify({ ...settingsAgentFoldStored(), [provider]: open }));
  } catch { /* storage blocked: this session only */ }
}

function settingsAgentFoldSet(fold: HTMLElement, open: boolean): void {
  fold.dataset.open = String(open);
  const body = fold.querySelector<HTMLElement>('.settings-agent-fold-body');
  const toggle = fold.querySelector<HTMLButtonElement>('.settings-agent-fold-toggle');
  if (body) body.hidden = !open;
  if (toggle) {
    toggle.setAttribute('aria-expanded', String(open));
    toggle.textContent = open ? '접기 ▴' : '자세히 ▾';
  }
}

function settingsAgentFoldChip(kind: 'in-use' | 'login', text: string): HTMLElement {
  const chip = document.createElement('span');
  chip.className = 'login-chip';
  chip.dataset.chip = kind;
  chip.textContent = text;
  return chip;
}

function settingsAgentFoldPaint(fold: HTMLElement): void {
  const provider = fold.dataset.agentFold as AgentLoginStateProvider;
  const radio = fold.querySelector<HTMLInputElement>(`input[value="agent-${provider}"]`);
  const inUse = fold.querySelector<HTMLElement>('[data-chip="in-use"]');
  const login = fold.querySelector<HTMLElement>('[data-chip="login"]');
  if (inUse) inUse.hidden = !radio?.checked;
  if (!login) return;
  const status = fold.querySelector(`#agent-${provider}-status`);
  const { text, tone } = agentLoginStateChip(agentLoginStateOfText(status?.textContent));
  login.textContent = text;
  login.dataset.tone = tone;
}

/** Re-reads "사용 중" and the login word of every fold (a radio set by code fires no event). */
export function refreshSettingsAgentFolds(): void {
  document.querySelectorAll<HTMLElement>('#settings-agent-overview [data-agent-fold]').forEach(settingsAgentFoldPaint);
}

function settingsAgentFoldListen(): void {
  if (settingsAgentFoldListening) return;
  settingsAgentFoldListening = true;
  // Picking any engine (agent or not) can move "사용 중".
  document.addEventListener('change', (event) => {
    if ((event.target as HTMLInputElement | null)?.name === 'primaryGeminiTextModel') refreshSettingsAgentFolds();
  });
}

/** Wraps one agent: the card label becomes the folded line, `body` (the rest of its nodes) folds under it. */
export function settingsAgentFoldWrap(provider: AgentLoginStateProvider, card: HTMLElement, body: HTMLElement): HTMLElement {
  const fold = document.createElement('div');
  fold.className = 'settings-agent-fold';
  fold.dataset.agentFold = provider;
  const head = document.createElement('div');
  head.className = 'settings-agent-fold-head';
  const line = document.createElement('div');
  line.className = 'settings-agent-fold-line';
  const name = document.createElement('strong');
  name.textContent = agentLoginStateName(provider);
  const inUse = settingsAgentFoldChip('in-use', '사용 중');
  inUse.dataset.tone = 'ok';
  line.append(name, inUse, settingsAgentFoldChip('login', '확인 중'));
  (card.lastElementChild instanceof HTMLElement ? card.lastElementChild : card).prepend(line);
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'settings-agent-fold-toggle';
  body.classList.add('settings-agent-fold-body');
  body.id = `settings-agent-fold-body-${provider}`;
  toggle.setAttribute('aria-controls', body.id);
  toggle.addEventListener('click', () => {
    const open = fold.dataset.open !== 'true';
    settingsAgentFoldSet(fold, open);
    settingsAgentFoldRemember(provider, open);
  });
  head.append(card, toggle);
  fold.append(head, body);
  settingsAgentFoldSet(fold, settingsAgentFoldStored()[provider] === true);
  const status = card.querySelector(`#agent-${provider}-status`);
  if (status) new MutationObserver(() => settingsAgentFoldPaint(fold)).observe(status, { childList: true, characterData: true, subtree: true });
  settingsAgentFoldListen();
  settingsAgentFoldPaint(fold);
  return fold;
}

/** Unfolds one agent and brings it into view (the "로그인 관리" window's [환경 설정에서 자세히]). */
export function settingsAgentFoldOpen(provider: AgentLoginStateProvider): void {
  if (!SETTINGS_AGENT_FOLD_PROVIDERS.includes(provider)) return;
  const fold = document.querySelector<HTMLElement>(`#settings-agent-overview [data-agent-fold="${provider}"]`);
  if (!fold) return;
  settingsAgentFoldSet(fold, true);
  settingsAgentFoldRemember(provider, true);
  fold.scrollIntoView?.({ block: 'start' });
}
