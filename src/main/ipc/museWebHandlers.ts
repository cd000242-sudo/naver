import { ipcMain, shell, type IpcMainInvokeEvent } from 'electron';
import { isAbsolute, join, resolve } from 'path';
import { fileURLToPath } from 'url';
import { getMuseCodeStatus, startMuseCodeLogin } from '../../agentCli/museCode.js';
import { getMuseWebConnectionInfo, getMuseWebStatus, startMuseWebBridge } from '../../museWeb/index.js';

interface MuseWebHandlerOptions {
  readonly trustedRendererPath: string;
  readonly userDataPath: string;
}

function normalizeMuseRendererPath(value: string): string {
  const resolved = resolve(value);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function requireMuseRenderer(event: IpcMainInvokeEvent, trustedPath: string): void {
  try {
    if (!event.senderFrame || event.senderFrame !== event.sender.mainFrame) throw new Error();
    const url = new URL(event.senderFrame.url || event.sender.getURL());
    if (url.protocol !== 'file:' || normalizeMuseRendererPath(fileURLToPath(url)) !== trustedPath) throw new Error();
  } catch {
    throw new Error('신뢰할 수 없는 화면의 Muse 연결 요청을 차단했습니다.');
  }
}

/** The connection code is revealed only to the app's own top-level settings UI. */
export function registerMuseWebHandlers(options: MuseWebHandlerOptions): void {
  if (![options.trustedRendererPath, options.userDataPath].every(isAbsolute)) {
    throw new Error('Muse 연결 경로는 절대 경로여야 합니다.');
  }
  const trustedPath = normalizeMuseRendererPath(options.trustedRendererPath);
  const tokenFile = join(options.userDataPath, 'muse-web-token');
  ipcMain.handle('muse:code-status', async event => {
    requireMuseRenderer(event, trustedPath);
    return getMuseCodeStatus();
  });
  ipcMain.handle('muse:code-login', async event => {
    requireMuseRenderer(event, trustedPath);
    return startMuseCodeLogin();
  });
  ipcMain.handle('muse:web-status', async event => {
    requireMuseRenderer(event, trustedPath);
    return getMuseWebStatus();
  });
  ipcMain.handle('muse:web-connection', async event => {
    requireMuseRenderer(event, trustedPath);
    await startMuseWebBridge({ tokenFile });
    return getMuseWebConnectionInfo();
  });
  ipcMain.handle('muse:web-open', async event => {
    requireMuseRenderer(event, trustedPath);
    await shell.openExternal('https://muse.ai/');
  });
}
