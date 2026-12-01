// src/renderer/modules/loginManageAgents.ts
// "글쓰기 에이전트" lines of the "로그인 관리" window (2026-12-01): Claude Code · Codex · Antigravity (Gemini).
// One chip (agent:status, a CLI probe: no browser) + [로그인] + [환경 설정에서 자세히].
// [로그인] runs the same one-button chain as the settings card (agentConnectRun: install if missing → agent:login →
// check), with its code prompt mounted on this line. Accounts, model and usage stay in the settings.
// NOTE: inline bundle = single scope. Every top-level identifier here is prefixed loginManageAgent* / LOGIN_MANAGE_AGENT_*.
import {
  loginHubButton, loginHubLine, loginHubPaintChip, loginHubSay, loginHubWithTimeout,
} from '../utils/settingsLoginHub.js';
import {
  agentLoginStateChip, agentLoginStateName, agentLoginStateOfReply,
  type AgentLoginStateKey, type AgentLoginStateProvider, type AgentLoginStatusReply,
} from '../utils/agentLoginState.js';
import { agentConnectRun, type AgentConnectApi } from './agentConnectFlow.js';

export interface LoginManageAgentHooks { readonly openDetails: (provider: AgentLoginStateProvider) => void }

const LOGIN_MANAGE_AGENT_ORDER: readonly AgentLoginStateProvider[] = ['claude', 'codex', 'gemini'];
// A cold CLI probe can take a few seconds; past this the chip says "확인 못 함" instead of spinning.
const LOGIN_MANAGE_AGENT_TIMEOUT_MS = 20_000;
const loginManageAgentChips: Partial<Record<AgentLoginStateProvider, HTMLElement>> = {};
const loginManageAgentBusy = new Set<AgentLoginStateProvider>();

function loginManageAgentApi(): (AgentConnectApi & Partial<Window['api']>) | undefined {
  return (window as unknown as { api?: AgentConnectApi & Partial<Window['api']> }).api;
}

function loginManageAgentPaint(provider: AgentLoginStateProvider, state: AgentLoginStateKey): void {
  const chip = loginManageAgentChips[provider];
  if (!chip) return;
  const { text, tone } = agentLoginStateChip(state);
  loginHubPaintChip(chip, text, tone);
}

/** Read-only: agent:status (no forced refresh) for each agent. Never starts a login or a browser. */
export async function loginManageRefreshAgents(providers: readonly AgentLoginStateProvider[] = LOGIN_MANAGE_AGENT_ORDER): Promise<void> {
  const status = loginManageAgentApi()?.agentStatus;
  await Promise.all(providers.map(async (provider) => {
    if (loginManageAgentBusy.has(provider)) return;
    if (typeof status !== 'function') { loginManageAgentPaint(provider, 'unknown'); return; }
    loginManageAgentPaint(provider, 'checking');
    const reply = await loginHubWithTimeout(status(provider) as Promise<AgentLoginStatusReply>, LOGIN_MANAGE_AGENT_TIMEOUT_MS);
    if (!loginManageAgentBusy.has(provider)) loginManageAgentPaint(provider, agentLoginStateOfReply(reply));
  }));
}

async function loginManageAgentConnect(provider: AgentLoginStateProvider, line: HTMLElement, note: HTMLElement, button: HTMLButtonElement): Promise<void> {
  if (loginManageAgentBusy.has(provider)) return;
  const api = loginManageAgentApi();
  if (typeof api?.agentStatus !== 'function' || typeof api?.agentLogin !== 'function') {
    loginHubSay(note, '이 화면에서는 쓸 수 없습니다. 앱에서 열어 주세요.', true);
    return;
  }
  loginManageAgentBusy.add(provider);
  button.disabled = true;
  loginManageAgentPaint(provider, 'checking');
  try {
    const result = await agentConnectRun({
      provider, api, mountElement: line, statusElement: note,
      report: (text, tone) => loginHubSay(note, text, tone === 'error'),
    });
    loginHubSay(note, result.message, !result.ok);
  } finally {
    loginManageAgentBusy.delete(provider);
    button.disabled = false;
    await loginManageRefreshAgents([provider]);
    // The settings card (status badge, usage, accounts) re-reads the login, the same way an account switch does.
    window.dispatchEvent(new CustomEvent('agent-account-changed', { detail: { provider } }));
  }
}

function loginManageAgentRow(provider: AgentLoginStateProvider, hooks: LoginManageAgentHooks): HTMLElement {
  const { line, chip, tools, note } = loginHubLine(agentLoginStateName(provider));
  line.dataset.site = `agent-${provider}`;
  loginManageAgentChips[provider] = chip;
  const login = loginHubButton('login', '로그인');
  const detail = loginHubButton('detail', '환경 설정에서 자세히');
  tools.append(login, detail);
  login.addEventListener('click', () => { void loginManageAgentConnect(provider, line, note, login); });
  detail.addEventListener('click', () => hooks.openDetails(provider));
  loginManageAgentPaint(provider, 'checking');
  return line;
}

/** The "글쓰기 에이전트" lines, Claude Code first (the default writing engine, same order as the settings). */
export function loginManageAgentRows(hooks: LoginManageAgentHooks): HTMLElement[] {
  return LOGIN_MANAGE_AGENT_ORDER.map((provider) => loginManageAgentRow(provider, hooks));
}
