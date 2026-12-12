// src/renderer/modules/loginManageDialog.ts
// "로그인 관리" window (2026-12-01 사장님: "매일 예약발행 좌측에 로그인 관련으로 해서 버튼 생성해 주고, 거기에 하나하나
// 배선해서 처리 가능하도록"). Opened by #open-login-manage, right of which sits [매일 예약발행]; same <dialog> look.
// Two groups: "블로그 · 사진" (네이버 · 인스타그램 · 드롭샷 · 젠스파크 · Flow, utils/settingsLoginHub.ts) and
// "글쓰기 에이전트" (Claude Code · Codex · Antigravity, loginManageAgents.ts). Opening only reads; every button calls
// the existing IPC. [환경 설정에서 자세히] closes this window and unfolds that agent in the settings.
// NOTE: inline bundle = single scope. Every top-level identifier here is prefixed loginManage* / LOGIN_MANAGE_*.
import { loginHubBuildRows, refreshLoginHubRows } from '../utils/settingsLoginHub.js';
import { openSettingsModal } from '../utils/settingsModal.js';
import { settingsAgentFoldOpen } from '../utils/settingsAgentFold.js';
import type { AgentLoginStateProvider } from '../utils/agentLoginState.js';
import { loginManageAgentRows, loginManageRefreshAgents } from './loginManageAgents.js';
import { createMuseCodeConnectionRow, createMuseWebConnectionRow } from './museWebConnect.js';

function loginManageGroup(title: string, rows: readonly HTMLElement[]): HTMLElement {
  const group = document.createElement('section');
  group.className = 'login-manage-group';
  const heading = document.createElement('h3');
  heading.textContent = title;
  group.append(heading, ...rows);
  return group;
}

export function mountLoginManageDialog(root: HTMLDialogElement): { open: () => Promise<void>; close: () => void } {
  root.classList.add('daily-publishing-dialog', 'login-manage-dialog');
  const header = document.createElement('header');
  header.className = 'daily-panel-header';
  const title = document.createElement('h2');
  title.textContent = '로그인 관리';
  const closeButton = document.createElement('button');
  closeButton.type = 'button';
  closeButton.dataset.action = 'close';
  closeButton.setAttribute('aria-label', '닫기');
  closeButton.textContent = '닫기';
  header.append(title, closeButton);

  const close = () => { root.close?.(); root.removeAttribute('open'); };
  const openDetails = (provider: AgentLoginStateProvider) => {
    close();
    openSettingsModal();
    settingsAgentFoldOpen(provider);
  };
  const muse = createMuseWebConnectionRow();
  const museCode = createMuseCodeConnectionRow();
  root.replaceChildren(
    header,
    loginManageGroup('블로그 · 사진', loginHubBuildRows()),
    loginManageGroup('글쓰기 에이전트', [...loginManageAgentRows({ openDetails }), museCode.row]),
    loginManageGroup('Muse 웹 연결', [muse.row]),
  );
  closeButton.addEventListener('click', close);
  root.addEventListener('cancel', close);

  const open = async () => {
    if (!root.open) {
      if (typeof root.showModal === 'function') root.showModal();
      else root.setAttribute('open', '');
    }
    await Promise.all([refreshLoginHubRows(), loginManageRefreshAgents(), museCode.refresh(), muse.refresh()]);
  };
  return { open, close };
}

export function initLoginManageDialog(): void {
  const button = document.getElementById('open-login-manage');
  const root = document.getElementById('login-manage-dialog') as HTMLDialogElement | null;
  if (!button || !root || button.dataset.bound === 'true') return;
  button.dataset.bound = 'true';
  let instance: ReturnType<typeof mountLoginManageDialog> | undefined;
  button.addEventListener('click', () => {
    instance ??= mountLoginManageDialog(root);
    void instance.open();
  });
}
