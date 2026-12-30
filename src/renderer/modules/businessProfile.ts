/**
 * Brings the saved shop form back into the window and names the shop on the buttons that open it (2026-12-30).
 *
 * window._businessInfo stays the one place every publishing path reads. A queued article may put its own shop there, so only the save
 * button of the form writes to disk.
 */
const BUSINESS_PROFILE_BUTTONS = ['open-business-info-btn', 'image-narrative-business-info-btn'] as const;

interface BusinessProfileWindow {
  _businessInfo?: { readonly name?: string };
  api?: {
    loadBusinessProfile?: () => Promise<{ readonly name?: string } | null>;
    saveBusinessProfile?: (info: unknown) => Promise<{ success: boolean; message?: string }>;
  };
  toastManager?: { success?: (text: string) => void; error?: (text: string) => void };
}
const businessProfileWindow = (): BusinessProfileWindow => window as unknown as BusinessProfileWindow;

function showBusinessProfileName(name: string | undefined): void {
  if (!name) return;
  for (const id of BUSINESS_PROFILE_BUTTONS) {
    const button = document.getElementById(id);
    if (button) button.textContent = `🏢 ${name} · 업체 정보 고치기`;
  }
}

export async function initBusinessProfile(): Promise<void> {
  const own = businessProfileWindow();
  try {
    const saved = await own.api?.loadBusinessProfile?.();
    if (!saved) return;
    if (!own._businessInfo) own._businessInfo = saved;
    showBusinessProfileName(saved.name);
    console.log('[업체 정보] 저장해 둔 업체 정보를 불러왔습니다.');
  } catch (error) {
    console.warn('[업체 정보] 불러오지 못했습니다:', (error as Error).message);
  }
}

/** Says so when the form could not be kept: it still works until the app closes. */
export async function keepBusinessProfile(info: { readonly name?: string }): Promise<void> {
  const own = businessProfileWindow();
  showBusinessProfileName(info.name);
  const done = await own.api?.saveBusinessProfile?.(info).catch((error: Error) => ({ success: false, message: error.message }));
  if (done?.success) own.toastManager?.success?.('✅ 업체 정보를 저장했습니다. 앱을 껐다 켜도 그대로 있습니다.');
  else own.toastManager?.error?.(`업체 정보를 파일로 저장하지 못했습니다. 앱을 끄면 사라집니다. (${done?.message ?? '알 수 없는 오류'})`);
}
