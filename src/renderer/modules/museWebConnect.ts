import { loginHubButton, loginHubLine, loginHubPaintChip, loginHubSay, loginHubWithTimeout } from '../utils/settingsLoginHub.js';

export interface MuseWebUiStatus { state: 'disconnected' | 'ready' | 'login-required' | 'busy'; lastSeenAt: number | null }
export interface MuseCodeUiStatus { state: 'ready' | 'not-installed' | 'login-required' | 'unavailable'; detail: string }
export interface MuseWebUiApi {
  museCodeStatus?(): Promise<MuseCodeUiStatus>;
  museCodeLogin?(): Promise<{ success: boolean; message: string }>;
  museWebStatus?(): Promise<MuseWebUiStatus>;
  museWebConnectionInfo?(): Promise<{port:number;token:string}>;
  museWebOpen?(): Promise<void>;
}

export function museWebStatusChip(status?: MuseWebUiStatus): {text:string;tone:'ok'|'warn'|'unknown'} {
  if (status?.state === 'ready') return {text:'연결됨',tone:'ok'};
  if (status?.state === 'busy') return {text:'생성 중',tone:'warn'};
  if (status?.state === 'login-required') return {text:'웹 로그인 확인 필요',tone:'warn'};
  return {text:status ? 'LDB 워커 연결 필요' : '확인 못 함',tone:'unknown'};
}

export async function readMuseWebStatus(api: MuseWebUiApi): Promise<MuseWebUiStatus | undefined> {
  if (!api.museWebStatus) return undefined;
  return loginHubWithTimeout(api.museWebStatus(), 5000);
}

export function assertMuseWebVisionSupported(model: unknown): void {
  if (model === 'muse-code') throw new Error('Muse Code 연동은 사진 분석을 지원하지 않습니다. 사진 분석이 가능한 글 엔진을 선택해 주세요.');
  if (model === 'muse-web') throw new Error('Muse 웹 연동은 사진 분석을 아직 지원하지 않습니다. 사진으로 글쓰기를 사용하려면 사진 분석을 지원하는 글 엔진을 직접 선택해 주세요.');
}

export async function readMuseCodeStatus(api: MuseWebUiApi): Promise<MuseCodeUiStatus | undefined> {
  if (!api?.museCodeStatus) return undefined;
  return loginHubWithTimeout(api.museCodeStatus(), 15000);
}

export function museCodeStatusChip(status?: MuseCodeUiStatus): {text:string;tone:'ok'|'warn'|'unknown'} {
  if (status?.state === 'ready') return {text:'연결됨',tone:'ok'};
  if (status?.state === 'login-required') return {text:'로그인 필요',tone:'warn'};
  if (status?.state === 'not-installed') return {text:'설치 필요',tone:'warn'};
  return {text:status ? '이용 확인 필요' : '확인 못 함',tone:'unknown'};
}

function museCodeStatusNote(status?: MuseCodeUiStatus): string {
  if (status?.state === 'ready') return 'Muse Code CLI로 글을 생성합니다. CLI 계정의 사용 한도가 적용됩니다.';
  if (status?.state === 'not-installed') return 'Muse Code CLI를 설치한 뒤 연결을 다시 확인하세요.';
  if (status?.state === 'login-required') return '로그인 관리 → Muse Code에서 CLI 로그인을 진행하세요.';
  if (status?.state === 'unavailable' && status.detail) return status.detail;
  return 'Muse Code CLI 사용 가능 여부를 확인하지 못했습니다. 로그인 상태와 남은 사용량을 확인하세요.';
}

export async function ensureMuseCodeReady(api: MuseWebUiApi = (window as unknown as {api:MuseWebUiApi}).api): Promise<boolean> {
  const status = await readMuseCodeStatus(api);
  if (status?.state === 'ready') return true;
  window.alert(museCodeStatusNote(status));
  return false;
}

export function createMuseCodeConnectionRow(api: MuseWebUiApi = (window as unknown as {api:MuseWebUiApi}).api): {row:HTMLElement;refresh:()=>Promise<void>} {
  const {line:row,chip,tools,note} = loginHubLine('Muse Code · 글쓰기 CLI');
  row.dataset.site = 'muse-code';
  const login = loginHubButton('login','CLI 로그인');
  const check = loginHubButton('check','연결 확인');
  tools.append(login,check);
  loginHubPaintChip(chip,'확인 중','unknown');
  let busy = false;
  const run = async (signIn: boolean) => {
    if (busy) return;
    busy = true;
    login.disabled = check.disabled = true;
    try {
      if (signIn) {
        loginHubPaintChip(chip,'로그인 중','unknown');
        loginHubSay(note,'브라우저에서 Muse Code 로그인을 승인해 주세요. 최대 3분간 기다립니다.');
        const result = await api?.museCodeLogin?.();
        if (!result?.success) throw new Error('Muse Code login unavailable');
      }
      loginHubPaintChip(chip,'확인 중','unknown');
      const status = await readMuseCodeStatus(api);
      const view = museCodeStatusChip(status);
      loginHubPaintChip(chip,view.text,view.tone);
      loginHubSay(note,museCodeStatusNote(status));
      if (signIn || status) window.dispatchEvent(new CustomEvent('muse-code-status-changed'));
    } catch {
      loginHubPaintChip(chip,'확인 못 함','unknown');
      loginHubSay(note,'Muse Code 로그인을 확인하지 못했습니다. CLI 설치와 브라우저 승인 상태를 확인하세요.',true);
    } finally {
      busy = false;
      login.disabled = check.disabled = false;
    }
  };
  login.addEventListener('click',() => { void run(true); });
  check.addEventListener('click',() => { void run(false); });
  return {row,refresh:() => run(false)};
}

/** Checks the web connection, never a Muse Code subscription or installation. */
export async function ensureMuseWebReady(api: MuseWebUiApi = (window as unknown as {api:MuseWebUiApi}).api): Promise<boolean> {
  const status = await readMuseWebStatus(api ?? {});
  if (status?.state === 'ready') return true;
  const message = status?.state === 'busy' ? 'Muse에서 글·이미지를 생성하고 있습니다. 완료한 뒤 다시 시작해 주세요.'
    : status?.state === 'login-required' ? '열린 Muse 웹 탭에서 로그인 상태를 확인한 뒤 다시 시작해 주세요.'
    : '로그인 관리 → Muse 웹에서 연결 코드를 복사한 뒤 LDB 워커의 “Muse 연결”에서 앱을 연결하고 “Muse 작업 창 열기”를 눌러 주세요.';
  window.alert(message);
  return false;
}

export function createMuseWebConnectionRow(api: MuseWebUiApi = (window as unknown as {api:MuseWebUiApi}).api): {row:HTMLElement;refresh:()=>Promise<void>} {
  const {line:row,chip,tools,note} = loginHubLine('Muse 웹 · 글·이미지');
  row.dataset.site = 'muse-web';
  const open = loginHubButton('open','Muse 열기');
  const check = loginHubButton('check','연결 확인');
  const setup = loginHubButton('setup','LDB 워커 연결 방법');
  setup.setAttribute('aria-expanded','false');
  tools.append(open,check,setup);
  const help = document.createElement('div'); help.hidden = true; help.className = 'login-manage-note';
  const instructions = document.createElement('p');
  instructions.textContent = '아래에서 연결 코드를 복사하세요. Chrome의 LDB 워커 사이드 패널에서 “Muse 연결”을 열고 코드를 붙여넣은 뒤 “앱 연결”을 누르세요. “Muse 작업 창 열기”를 누르고 작업 탭을 열어 두세요. 로그인한 Muse 계정의 사용 한도가 적용됩니다.';
  const copy = loginHubButton('copy','연결 코드 복사');
  help.append(instructions,copy); row.append(help);
  let sequence = 0;
  const refresh = async () => {
    const current = ++sequence;
    loginHubPaintChip(chip,'확인 중','unknown');
    const status = await readMuseWebStatus(api ?? {});
    if (sequence !== current) return;
    const view = museWebStatusChip(status); loginHubPaintChip(chip,view.text,view.tone);
    loginHubSay(note,status?.state === 'ready' ? '기존 Muse 웹 로그인으로 글·이미지 생성 준비가 되었습니다.'
      : status?.state === 'disconnected' ? 'LDB 워커의 “Muse 연결”에서 앱 연결 상태를 확인하고 Muse 작업 창을 열어 주세요.' : '');
    window.dispatchEvent(new CustomEvent('muse-web-status-changed'));
  };
  const run = async (button:HTMLButtonElement, action:()=>Promise<void>) => {
    if (button.disabled) return;
    button.disabled = true;
    try { await action(); } catch { loginHubSay(note,'작업을 완료하지 못했습니다. 연결 상태를 확인한 뒤 다시 시도해 주세요.',true); }
    finally { button.disabled = false; }
  };
  open.addEventListener('click',()=>{void run(open,async()=>{
    if (!api?.museWebOpen) throw new Error('Muse unavailable');
    await api.museWebOpen(); loginHubSay(note,'로그인 후 LDB 워커의 “Muse 연결”에서 “Muse 작업 창 열기”를 눌러 주세요.');
  });});
  check.addEventListener('click',()=>{void run(check,refresh);});
  setup.addEventListener('click',()=>{help.hidden = !help.hidden;setup.setAttribute('aria-expanded',String(!help.hidden));});
  copy.addEventListener('click',()=>{void run(copy,async()=>{
    const info = await api?.museWebConnectionInfo?.();
    if (!info?.token) throw new Error('Pairing unavailable');
    await navigator.clipboard.writeText(info.token);
    loginHubSay(note,'연결 코드를 복사했습니다. LDB 워커의 “Muse 연결”에 붙여넣어 주세요.');
  });});
  loginHubPaintChip(chip,'확인 중','unknown');
  return {row,refresh};
}
