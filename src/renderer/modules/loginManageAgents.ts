// src/renderer/modules/loginManageAgents.ts
// "글쓰기 에이전트" lines of the "로그인 관리" window (2026-12-01): Claude Code · Codex · Antigravity (Gemini).
// A read-only chip, explicit live check, compatible installer, login and settings details.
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
const loginManageAgentSequences = new Map<AgentLoginStateProvider, number>();

function loginManageAgentApi(): (AgentConnectApi & Partial<Window['api']>) | undefined {
  return (window as unknown as { api?: AgentConnectApi & Partial<Window['api']> }).api;
}

function loginManageAgentPaint(provider: AgentLoginStateProvider, state: AgentLoginStateKey): void {
  const chip = loginManageAgentChips[provider];
  if (!chip) return;
  const { text, tone } = agentLoginStateChip(state);
  loginHubPaintChip(chip, text, tone);
}

async function loginManageAgentProbe(provider: AgentLoginStateProvider, forceRefresh = false): Promise<AgentLoginStatusReply | undefined> {
  const sequence = (loginManageAgentSequences.get(provider) ?? 0) + 1;
  loginManageAgentSequences.set(provider, sequence);
  const chip = loginManageAgentChips[provider];
  const status = loginManageAgentApi()?.agentStatus;
  if (typeof status !== 'function') { loginManageAgentPaint(provider, 'unknown'); return undefined; }
  loginManageAgentPaint(provider, 'checking');
  const reply = await loginHubWithTimeout(
    (forceRefresh ? status(provider, { forceRefresh: true }) : status(provider)) as Promise<AgentLoginStatusReply>,
    LOGIN_MANAGE_AGENT_TIMEOUT_MS,
  );
  if (chip === loginManageAgentChips[provider] && sequence === loginManageAgentSequences.get(provider)
    && (forceRefresh || !loginManageAgentBusy.has(provider))) loginManageAgentPaint(provider, agentLoginStateOfReply(reply));
  return reply;
}

/** Opening reads cached state only. Explicit actions below bypass that cache. */
export async function loginManageRefreshAgents(providers: readonly AgentLoginStateProvider[] = LOGIN_MANAGE_AGENT_ORDER): Promise<void> {
  await Promise.all(providers.map(async (provider) => {
    if (loginManageAgentBusy.has(provider)) return;
    await loginManageAgentProbe(provider);
  }));
}

async function loginManageAgentInstall(provider: AgentLoginStateProvider, api: AgentConnectApi, note: HTMLElement): Promise<void> {
  let removeProgress: (() => void) | undefined;
  let listening = true;
  let result: Awaited<ReturnType<AgentConnectApi['agentInstall']>>;
  loginHubSay(note, '앱과 호환되는 에이전트를 설치·업데이트하고 있습니다…');
  try {
    removeProgress = api.onAgentInstallProgress?.(progress => {
      if (listening && progress.provider === provider) loginHubSay(note, progress.message);
    });
    result = await api.agentInstall(provider);
  } finally {
    listening = false;
    try { removeProgress?.(); } catch { /* The renderer event source may have closed. */ }
  }
  const reply = await loginManageAgentProbe(provider, true);
  if (!result?.success) { loginHubSay(note, result?.message || '설치에 실패했습니다. 다시 시도해 주세요.', true); return; }
  const state = agentLoginStateOfReply(reply);
  if (state === 'unknown' || state === 'install-required' || state === 'update-required') {
    loginHubSay(note, '설치 작업은 끝났지만 실행 상태를 확인하지 못했습니다. 연결 확인을 다시 눌러 주세요.', true);
    return;
  }
  loginHubSay(note, `설치 완료 · ${agentLoginStateChip(state).text}${state === 'login-required' ? ' — 로그인 버튼을 눌러 주세요.' : ''}`, state !== 'connected');
}

async function loginManageAgentAction(provider: AgentLoginStateProvider, line: HTMLElement, note: HTMLElement, action: 'login' | 'check' | 'install'): Promise<void> {
  if (loginManageAgentBusy.has(provider)) return;
  const api = loginManageAgentApi();
  if (typeof api?.agentStatus !== 'function' || (action === 'login' && typeof api.agentLogin !== 'function')
    || (action === 'install' && typeof api.agentInstall !== 'function')) {
    loginHubSay(note, '이 화면에서는 쓸 수 없습니다. 앱에서 열어 주세요.', true);
    return;
  }
  loginManageAgentBusy.add(provider);
  const buttons = [...line.querySelectorAll<HTMLButtonElement>('button')];
  buttons.forEach(button => { button.disabled = true; });
  loginManageAgentPaint(provider, 'checking');
  try {
    if (action === 'install') await loginManageAgentInstall(provider, api, note);
    else if (action === 'check') {
      loginHubSay(note, '현재 설치·로그인 상태를 확인하고 있습니다…');
      const state = agentLoginStateOfReply(await loginManageAgentProbe(provider, true));
      loginHubSay(note, `현재 상태: ${agentLoginStateChip(state).text}`, state !== 'connected');
    } else {
      const result = await agentConnectRun({
        provider, api, mountElement: line, statusElement: note,
        report: (text, tone) => loginHubSay(note, text, tone === 'error'),
      });
      loginHubSay(note, result.message, !result.ok);
      await loginManageAgentProbe(provider, true);
    }
  } catch {
    loginManageAgentPaint(provider, 'unknown');
    loginHubSay(note, '작업에 실패했습니다. 연결 상태를 확인한 뒤 다시 시도해 주세요.', true);
  } finally {
    loginManageAgentBusy.delete(provider);
    buttons.forEach(button => { button.disabled = false; });
    // The settings card (status badge, usage, accounts) re-reads the login, the same way an account switch does.
    window.dispatchEvent(new CustomEvent('agent-account-changed', { detail: { provider } }));
  }
}

function loginManageAgentRow(provider: AgentLoginStateProvider, hooks: LoginManageAgentHooks): HTMLElement {
  const { line, chip, tools, note } = loginHubLine(agentLoginStateName(provider));
  line.dataset.site = `agent-${provider}`;
  loginManageAgentChips[provider] = chip;
  const login = loginHubButton('login', '로그인');
  const check = loginHubButton('check', '연결 확인');
  const install = loginHubButton('install', '설치 · 업데이트');
  install.title = '앱 호환 버전을 설치·업데이트합니다. 로그인은 별도로 확인합니다.';
  const detail = loginHubButton('detail', '환경 설정에서 자세히');
  tools.append(login, check, install, detail);
  login.addEventListener('click', () => { void loginManageAgentAction(provider, line, note, 'login'); });
  check.addEventListener('click', () => { void loginManageAgentAction(provider, line, note, 'check'); });
  install.addEventListener('click', () => { void loginManageAgentAction(provider, line, note, 'install'); });
  detail.addEventListener('click', () => hooks.openDetails(provider));
  loginManageAgentPaint(provider, 'checking');
  return line;
}

/** The "글쓰기 에이전트" lines, Claude Code first (the default writing engine, same order as the settings). */
export function loginManageAgentRows(hooks: LoginManageAgentHooks): HTMLElement[] {
  return LOGIN_MANAGE_AGENT_ORDER.map((provider) => loginManageAgentRow(provider, hooks));
}
