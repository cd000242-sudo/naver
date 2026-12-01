// src/main/ipc/loginHubHandlers.ts
// IPC of the "로그인 연결" section (2026-12-01): the Instagram session (open-login / status / check / logout) and the
// [로그아웃] of the image engines (dropshot:logout · genspark:logout · flow:logout).
// Every handler answers with a plain object and never throws to the renderer; no cookie value or account name is sent.

import { ipcMain } from 'electron';

function failure(prefix: string, error: unknown): { state: 'unavailable'; message: string } {
  const detail = error instanceof Error ? error.message.split('\n')[0].slice(0, 120) : '';
  return { state: 'unavailable', message: `${prefix}${detail ? ` (${detail})` : ''}` };
}

export function registerLoginHubHandlers(): void {
  ipcMain.handle('instagram:status', async () => {
    try {
      const { instagramSessionStatus } = await import('../../social/instagram/instagramSession.js');
      return await instagramSessionStatus();
    } catch {
      return { state: 'unchecked', busy: false };
    }
  });

  ipcMain.handle('instagram:check', async () => {
    try {
      const { checkInstagramSession } = await import('../../social/instagram/instagramSession.js');
      return await checkInstagramSession();
    } catch (error) {
      return failure('인스타그램 연결을 확인하지 못했습니다', error);
    }
  });

  ipcMain.handle('instagram:open-login', async () => {
    try {
      const { openInstagramLoginWindow } = await import('../../social/instagram/instagramSession.js');
      return await openInstagramLoginWindow();
    } catch (error) {
      return failure('인스타그램 로그인 창을 열지 못했습니다', error);
    }
  });

  ipcMain.handle('instagram:logout', async () => {
    try {
      const { logoutInstagram } = await import('../../social/instagram/instagramSession.js');
      return await logoutInstagram();
    } catch (error) {
      return { success: false, message: failure('인스타그램 로그인을 지우지 못했습니다', error).message };
    }
  });

  // Dropshot · Genspark · Flow: only that site's cookies and storage in the engine's own profile (the folder stays).
  ipcMain.handle('dropshot:logout', () => logoutEngine('dropshot'));
  ipcMain.handle('genspark:logout', () => logoutEngine('genspark'));
  ipcMain.handle('flow:logout', () => logoutEngine('flow'));
}

async function logoutEngine(kind: 'dropshot' | 'genspark' | 'flow'): Promise<{ success: boolean; message: string; code?: string }> {
  try {
    const { logoutEngineSite } = await import('../../image/engineSiteLogout.js');
    return await logoutEngineSite(kind);
  } catch (error) {
    return { success: false, message: failure('저장된 로그인을 지우지 못했습니다', error).message };
  }
}
