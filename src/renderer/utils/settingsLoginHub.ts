// src/renderer/utils/settingsLoginHub.ts
// Saved-login lines (2026-12-01 사장님: 로그인 세션을 유지해야 되는 걸 한곳에 모아서 따로 관리). Same day, second ask
// ("매일 예약발행 좌측에 로그인 관련으로 해서 버튼 생성"): the lines moved out of the settings into the "로그인 관리"
// window (modules/loginManageDialog.ts); the settings no longer show them. One line each:
//   네이버      — summary chip ("3개 중 2개 연결됨", read only) + [계정 관리 열기] (the existing ⚙️ 계정 관리 window)
//   인스타그램 · 드롭샷 · 젠스파크 · Flow — chip + [로그인 창 열기] + [연결 확인] + [로그아웃] (asks once)
// Opening the window only READS (Naver status, Instagram's saved verdict); a browser starts only from a button.
// The existing login buttons on the image tab stay as they are; these lines call the same IPC.
// Look lives in public/login-manage.css (theme tokens, readable on every screen).
// NOTE: inline bundle = single scope. Every top-level identifier here is prefixed loginHub* / LOGIN_HUB_*.
import {
  loginHubChip, loginHubLogoutQuestion, loginHubNaverSummary, loginHubStateOf,
  type LoginHubNaverView, type LoginHubReply, type LoginHubSite, type LoginHubState, type LoginHubTone,
} from './settingsLoginHubView.js';

type LoginHubCall = () => Promise<LoginHubReply & { success?: boolean }>;
type LoginHubApi = Record<string, ((...args: unknown[]) => Promise<any>) | undefined>;
interface LoginHubRowSpec { site: LoginHubSite; label: string; open: string; check: string; logout: string }

const LOGIN_HUB_ROWS: readonly LoginHubRowSpec[] = [
  { site: 'instagram', label: '인스타그램', open: 'instagramOpenLogin', check: 'instagramCheck', logout: 'instagramLogout' },
  { site: 'dropshot', label: '드롭샷', open: 'dropshotLogin', check: 'checkDropshotLogin', logout: 'dropshotLogout' },
  { site: 'genspark', label: '젠스파크', open: 'openGensparkLogin', check: 'checkGensparkLogin', logout: 'gensparkLogout' },
  { site: 'flow', label: 'Flow', open: 'flowLogin', check: 'checkFlowLogin', logout: 'flowLogout' },
];
const LOGIN_HUB_STATUS_TIMEOUT_MS = 5_000;
/** What this app run last learned per site (kept while the window is closed and opened again). */
const loginHubStates: Partial<Record<LoginHubSite, LoginHubState>> = {};
const loginHubPainters: Partial<Record<LoginHubSite, () => void>> = {};
let loginHubNaverChip: HTMLElement | null = null;

export function loginHubApi(): LoginHubApi {
  return ((window as unknown as { api?: LoginHubApi }).api) ?? {};
}

function loginHubElement<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

export function loginHubButton(action: string, text: string): HTMLButtonElement {
  const button = loginHubElement('button', 'login-manage-btn', text);
  button.type = 'button';
  button.dataset.action = action;
  return button;
}

export function loginHubPaintChip(chip: HTMLElement, text: string, tone: LoginHubTone): void {
  chip.textContent = text;
  chip.dataset.tone = tone;
}

/** A short result under a line; failures in the warning colour. */
export function loginHubSay(note: HTMLElement, text: string, failed = false): void {
  note.textContent = text;
  note.dataset.failed = String(failed);
}

export async function loginHubWithTimeout<T>(request: Promise<T>, ms: number): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([request, new Promise<undefined>((resolve) => { timer = setTimeout(() => resolve(undefined), ms); })]);
  } catch { return undefined; } finally { if (timer) clearTimeout(timer); }
}

export function loginHubLine(label: string): { line: HTMLElement; chip: HTMLElement; tools: HTMLElement; note: HTMLElement } {
  const line = loginHubElement('div', 'login-manage-row');
  const head = loginHubElement('div', 'login-manage-row-head');
  const name = loginHubElement('strong', 'login-manage-name', label);
  const chip = loginHubElement('span', 'login-chip');
  const tools = loginHubElement('div', 'login-manage-tools');
  const note = loginHubElement('div', 'login-manage-note');
  note.setAttribute('role', 'status');
  head.append(name, chip, tools);
  line.append(head, note);
  return { line, chip, tools, note };
}

function loginHubSiteRow(spec: LoginHubRowSpec): HTMLElement {
  const { line, chip, tools, note } = loginHubLine(spec.label);
  line.dataset.site = spec.site;
  const open = loginHubButton('open', '로그인 창 열기');
  const check = loginHubButton('check', '연결 확인');
  const logout = loginHubButton('logout', '로그아웃');
  tools.append(open, check, logout);
  const paint = () => { const { text, tone } = loginHubChip(loginHubStates[spec.site] ?? 'unchecked', spec.site); loginHubPaintChip(chip, text, tone); };
  loginHubPainters[spec.site] = paint;
  const say = (text: string, failed = false) => loginHubSay(note, text, failed);
  const setBusy = (busy: boolean) => { open.disabled = check.disabled = logout.disabled = busy; };

  const run = async (action: 'open' | 'check') => {
    const call = loginHubApi()[action === 'open' ? spec.open : spec.check] as LoginHubCall | undefined;
    if (!call) { say('이 화면에서는 쓸 수 없습니다. 앱에서 열어 주세요.', true); return; }
    setBusy(true);
    say(action === 'open' ? '로그인 창을 여는 중입니다… 열린 창에서 직접 로그인해 주세요.' : '확인하는 중입니다…');
    const reply = await call().catch(() => undefined);
    setBusy(false);
    const next = loginHubStateOf(spec.site, action, reply);
    if (next) loginHubStates[spec.site] = next;
    paint();
    say(reply?.message || (reply ? '' : '응답을 받지 못했습니다. 잠시 뒤 다시 눌러 주세요.'), !reply || next !== 'connected');
  };
  const signOut = async () => {
    if (!window.confirm(loginHubLogoutQuestion(spec.label))) return;
    const call = loginHubApi()[spec.logout] as LoginHubCall | undefined;
    if (!call) { say('이 화면에서는 쓸 수 없습니다. 앱에서 열어 주세요.', true); return; }
    setBusy(true);
    const reply = await call().catch(() => undefined);
    setBusy(false);
    if (reply?.success) loginHubStates[spec.site] = 'login-required';
    paint();
    say(reply?.message || '지우지 못했습니다. 잠시 뒤 다시 눌러 주세요.', !reply?.success);
  };
  open.addEventListener('click', () => { void run('open'); });
  check.addEventListener('click', () => { void run('check'); });
  logout.addEventListener('click', () => { void signOut(); });
  paint();
  return line;
}

function loginHubNaverRow(): HTMLElement {
  const { line, chip, tools } = loginHubLine('네이버');
  line.dataset.site = 'naver';
  const manage = loginHubButton('manage', '계정 관리 열기');
  manage.addEventListener('click', () => {
    // Close the 로그인 관리 window first so the account manager is not left behind it.
    manage.closest('dialog')?.close();
    const openWindow = (window as unknown as { openAccountManageWindow?: () => Promise<void> }).openAccountManageWindow;
    void openWindow?.();
  });
  tools.append(manage);
  loginHubNaverChip = chip;
  loginHubPaintChip(chip, '확인 중', 'unknown');
  return line;
}

/** The lines of the "블로그 · 사진" group: Naver first, then the four saved site logins. Build once. */
export function loginHubBuildRows(): HTMLElement[] {
  return [loginHubNaverRow(), ...LOGIN_HUB_ROWS.map(loginHubSiteRow)];
}

async function loginHubRefreshNaver(): Promise<void> {
  const chip = loginHubNaverChip;
  if (!chip) return;
  const api = loginHubApi();
  const list = api.getAllBlogAccounts ? await loginHubWithTimeout(api.getAllBlogAccounts(), LOGIN_HUB_STATUS_TIMEOUT_MS) : undefined;
  if (!list?.success) { loginHubPaintChip(chip, '확인 못 함', 'unknown'); return; }
  const accounts: Array<{ id?: string }> = Array.isArray(list.accounts) ? list.accounts : [];
  const views = await Promise.all(accounts.map(async (account): Promise<LoginHubNaverView | undefined> => {
    if (!account?.id || !api.accountSafety) return undefined;
    const reply = await loginHubWithTimeout(api.accountSafety(account.id, 'status'), LOGIN_HUB_STATUS_TIMEOUT_MS);
    return reply?.success ? reply.state : undefined;
  }));
  const { text, tone } = loginHubNaverSummary(views);
  loginHubPaintChip(chip, text, tone);
}

async function loginHubRefreshInstagram(): Promise<void> {
  const status = loginHubApi().instagramStatus;
  const reply = status ? await loginHubWithTimeout(status(), LOGIN_HUB_STATUS_TIMEOUT_MS) : undefined;
  const state = reply?.state;
  if (['connected', 'login-required', 'challenge', 'unavailable', 'unchecked'].includes(state)) loginHubStates.instagram = state;
  loginHubPainters.instagram?.();
}

/** Read-only refresh when the window opens: Naver summary and Instagram's saved verdict. No browser starts. */
export async function refreshLoginHubRows(): Promise<void> {
  await Promise.all([loginHubRefreshNaver().catch(() => undefined), loginHubRefreshInstagram().catch(() => undefined)]);
}
