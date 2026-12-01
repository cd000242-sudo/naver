// src/renderer/utils/agentLoginState.ts
// One short word for a writing agent's login (2026-12-01 사장님: 에이전트 카드 접기 + 로그인 관리 창).
// The folded settings card reads the status line refreshAgentStatusBadges already draws; the "로그인 관리" window reads
// the agent:status reply. Both end in the same word so the two places never disagree.
// NOTE: inline bundle = single scope. Every top-level identifier here is prefixed agentLoginState* / AGENT_LOGIN_STATE_*.

export type AgentLoginStateProvider = 'codex' | 'claude' | 'gemini';
export type AgentLoginStateKey =
  | 'connected' | 'login-required' | 'install-required' | 'update-required' | 'limited' | 'subscription' | 'checking' | 'unknown';
export type AgentLoginStateTone = 'ok' | 'warn' | 'unknown';
export interface AgentLoginStatusView { installed?: boolean; loggedIn?: boolean; available?: boolean; errorCode?: string }
export interface AgentLoginStatusReply { success?: boolean; status?: AgentLoginStatusView }

const AGENT_LOGIN_STATE_CHIPS: Readonly<Record<AgentLoginStateKey, { text: string; tone: AgentLoginStateTone }>> = {
  connected: { text: '연결됨', tone: 'ok' },
  'login-required': { text: '로그인 필요', tone: 'warn' },
  'install-required': { text: '설치 필요', tone: 'warn' },
  'update-required': { text: '업데이트 필요', tone: 'warn' },
  limited: { text: '한도 도달', tone: 'warn' },
  subscription: { text: '구독 확인 필요', tone: 'warn' },
  checking: { text: '확인 중', tone: 'unknown' },
  unknown: { text: '확인 못 함', tone: 'unknown' },
};
const AGENT_LOGIN_STATE_NAMES: Readonly<Record<AgentLoginStateProvider, string>> = {
  claude: 'Claude Code',
  codex: 'Codex',
  // The owner calls this one "제미나이": keep the product name and show the familiar one next to it.
  gemini: 'Antigravity (Gemini)',
};
const AGENT_LOGIN_STATE_PROBE_FAILURES = ['timeout', 'aborted', 'spawn_failed'];

export function agentLoginStateName(provider: AgentLoginStateProvider): string {
  return AGENT_LOGIN_STATE_NAMES[provider];
}

export function agentLoginStateChip(state: AgentLoginStateKey): { text: string; tone: AgentLoginStateTone } {
  return AGENT_LOGIN_STATE_CHIPS[state] ?? AGENT_LOGIN_STATE_CHIPS.unknown;
}

/** Same order as refreshAgentStatusBadges: a probe that could not answer is never shown as "log in". */
export function agentLoginStateOfReply(reply: AgentLoginStatusReply | null | undefined): AgentLoginStateKey {
  const status = reply?.success ? reply.status : undefined;
  if (!status) return 'unknown';
  if (status.errorCode && AGENT_LOGIN_STATE_PROBE_FAILURES.includes(status.errorCode)) return 'unknown';
  if (status.errorCode === 'update_required') return 'update-required';
  if (!status.installed) return 'install-required';
  if (!status.loggedIn) return 'login-required';
  if (status.available !== true) {
    if (status.errorCode === 'rate_limited') return 'limited';
    if (status.errorCode === 'subscription_inactive') return 'subscription';
    return 'unknown';
  }
  return 'connected';
}

/** The status line of the settings card (#agent-*-status). "Connected" first: its tail may mention a quota reset. */
export function agentLoginStateOfText(text: string | null | undefined): AgentLoginStateKey {
  const line = String(text ?? '').trim();
  if (!line || line.startsWith('⏳ 상태 확인 중')) return 'checking';
  if (line.startsWith('✅ 준비됨') || line.startsWith('✅ 로그인 확인됨')) return 'connected';
  if (line.includes('로그인 필요')) return 'login-required';
  if (line.includes('미설치')) return 'install-required';
  if (line.includes('업데이트 필요')) return 'update-required';
  if (line.includes('구독 기간 만료')) return 'subscription';
  if (line.includes('한도 소진')) return 'limited';
  return 'unknown';
}
