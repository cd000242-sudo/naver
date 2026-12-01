// src/renderer/utils/settingsLoginHubView.ts
// Pure text of the "로그인 연결" section (2026-12-01): the chip of each saved login and the Naver summary.
// The engines answer in their own shapes (Dropshot/Genspark { loggedIn, phase, code }, Flow { loggedIn, message },
// Instagram { state, code }); this file turns each into one of five chips.
// NOTE: inline bundle = single scope. Every top-level identifier here is prefixed loginHub* / LOGIN_HUB_*.

export type LoginHubSite = 'instagram' | 'dropshot' | 'genspark' | 'flow';
export type LoginHubState = 'connected' | 'login-required' | 'challenge' | 'unavailable' | 'unchecked';
export type LoginHubTone = 'ok' | 'warn' | 'unknown';
export type LoginHubAction = 'open' | 'check';
export interface LoginHubReply { state?: string; loggedIn?: boolean; phase?: string; code?: string; message?: string }
export interface LoginHubNaverView { connection?: { state?: string } }

const LOGIN_HUB_CHIPS: Record<LoginHubState, { text: string; tone: LoginHubTone }> = {
  connected: { text: '연결됨', tone: 'ok' },
  'login-required': { text: '로그인 필요', tone: 'warn' },
  challenge: { text: '본인 확인 필요', tone: 'warn' },
  unavailable: { text: '확인 못 함', tone: 'unknown' },
  unchecked: { text: '확인 전', tone: 'unknown' },
};
const LOGIN_HUB_BUSY_CODES = ['BUSY', 'GENERATION_ACTIVE', 'AUTH_OPERATION_ACTIVE'];

export function loginHubChip(state: LoginHubState, site?: LoginHubSite): { text: string; tone: LoginHubTone } {
  // Dropshot's check only sees a browser this app run already opened: right after a restart it cannot tell (known limit).
  if (site === 'dropshot' && state === 'unchecked') return { text: '확인 전 — [로그인 창 열기]를 눌러 주세요', tone: 'unknown' };
  return LOGIN_HUB_CHIPS[state] ?? LOGIN_HUB_CHIPS.unchecked;
}

/** The state an engine's answer means; null = it was busy, keep showing what was there. */
export function loginHubStateOf(site: LoginHubSite, action: LoginHubAction, reply: LoginHubReply | null | undefined): LoginHubState | null {
  if (!reply) return 'unavailable';
  if (reply.code && LOGIN_HUB_BUSY_CODES.includes(reply.code)) return null;
  if (site === 'instagram') {
    const known = ['connected', 'login-required', 'challenge', 'unavailable'];
    return known.includes(String(reply.state)) ? (reply.state as LoginHubState) : 'unavailable';
  }
  if (reply.loggedIn === true) return 'connected';
  if (site === 'dropshot') {
    if (reply.code === 'AUTH_PROBE_UNAVAILABLE' || reply.phase === 'error') return 'unavailable';
    if (action === 'check' && reply.phase === 'login_required') return 'unchecked';
    return 'login-required';
  }
  if (site === 'genspark') return reply.phase === 'logged-out' ? 'login-required' : 'unavailable';
  return /로그인이 필요|로그인 창에서|시간이 초과/.test(String(reply.message || '')) ? 'login-required' : 'unavailable';
}

/** "3개 중 2개 연결됨" from the read-only status of each saved account (the last check of this app run). */
export function loginHubNaverSummary(views: ReadonlyArray<LoginHubNaverView | undefined>): { text: string; tone: LoginHubTone } {
  const total = views.length;
  if (total === 0) return { text: '저장된 계정 없음', tone: 'unknown' };
  const checked = views.filter((view) => !!view?.connection?.state).length;
  if (checked === 0) return { text: `계정 ${total}개 · 확인 전`, tone: 'unknown' };
  const connected = views.filter((view) => view?.connection?.state === 'connected').length;
  return { text: `${total}개 중 ${connected}개 연결됨`, tone: connected === total ? 'ok' : 'warn' };
}

export function loginHubLogoutQuestion(label: string): string {
  return `이 PC에 저장된 ${label} 로그인을 지웁니다. 계속할까요?`;
}
