/** The shop form is read once when the window opens and written when its save button is pressed (2026-12-30). */
import { app, ipcMain } from 'electron';
import { createBusinessProfileStore, type BusinessProfile } from '../services/businessProfileStore.js';

export function registerBusinessProfileHandlers(): void {
  const store = createBusinessProfileStore(() => app.getPath('userData'));
  ipcMain.handle('business-profile:load', (): Promise<BusinessProfile | null> => store.load());
  ipcMain.handle('business-profile:save', async (_event, value?: unknown): Promise<{ success: boolean; message?: string }> => {
    try {
      const { name } = await store.save(value);
      console.log(`[업체 정보] 「${name}」 저장했습니다.`);
      return { success: true };
    } catch (error) {
      console.error('[업체 정보] 저장 실패:', (error as Error).message);
      return { success: false, message: (error as Error).message };
    }
  });
}
