// src/renderer/modules/imageOnlyReset.ts
// [v2.11.422 owner 2026-12-02] "이미지만 초기화시킬 수 있게 해 주고, 기존 이미지가 있는 상태에서 수집하거나 생성하면
// 기존 이미지를 바꾼다는 개념으로 해 줘."
//   · imageSlotPutGenerated — one picture for a heading replaces whatever the heading held.
//   · imageOnlyResetRun     — empties every heading's pictures; the article and the headings stay.
// Inline bundle = single scope → every top-level identifier is prefixed imageSlot* / imageOnlyReset*.

// Globals provided by other inlined modules (single-scope bundle).
declare function displayGeneratedImages(images: any[]): void;
declare function updatePromptItemsWithImages(images: any[]): void;
declare function updateReserveImagesThumbnails(): void;
declare function appendLog(message: string, logOutputId?: string): void;

export const IMAGE_ONLY_RESET_BUTTON_ID = 'images-only-reset-btn';

/** The heading's pictures become this one picture. Falls back to the older calls when the manager has no replaceImages. */
export function imageSlotPutGenerated(manager: any, heading: string, image: any): void {
  if (typeof manager?.replaceImages === 'function') manager.replaceImages(heading, [image]);
  else if (typeof manager?.setImage === 'function') manager.setImage(heading, image);
  else manager?.addImage?.(heading, image);
}

export interface ImageOnlyResetDeps {
  /** Pictures held right now, over every heading. */
  count(): number;
  /** Asks the owner; false cancels. */
  confirm(message: string): boolean;
  /** Empties the pictures and returns how many were removed. */
  clear(): number;
  /** Redraws the grid, the heading cards and the reserve strip from an empty list. */
  refresh(): void;
  log(message: string): void;
}

export function imageOnlyResetConfirmText(count: number): string {
  return `이미지 ${count}장을 비웁니다.\n\n글과 소제목은 그대로 둡니다.\n저장된 그림 파일은 폴더에 그대로 남습니다.`;
}

/** Returns the number of pictures removed (0 when there was nothing to remove or the owner cancelled). */
export function imageOnlyResetRun(deps: ImageOnlyResetDeps): number {
  const count = deps.count();
  if (count <= 0) { deps.log('ℹ️ 비울 이미지가 없습니다.'); return 0; }
  if (!deps.confirm(imageOnlyResetConfirmText(count))) return 0;
  const removed = deps.clear();
  try { deps.refresh(); } catch { /* the pictures are already gone; a redraw failure must not undo that */ }
  deps.log(`🗑️ 이미지 ${removed}장을 비웠습니다. 글과 소제목은 그대로입니다.`);
  return removed;
}

function imageOnlyResetFromWindow(): number {
  const manager = (window as any).ImageManager;
  if (!manager || typeof manager.clearImagesOnly !== 'function') return 0;
  return imageOnlyResetRun({
    count: () => (typeof manager.getAllImages === 'function' ? manager.getAllImages().length : 0),
    confirm: (message) => window.confirm(message),
    clear: () => manager.clearImagesOnly(),
    refresh: () => {
      try { displayGeneratedImages([]); } catch { /* grid not mounted */ }
      try { updatePromptItemsWithImages([]); } catch { /* cards not mounted */ }
      try { updateReserveImagesThumbnails(); } catch { /* reserve UI not mounted */ }
    },
    log: (message) => { try { appendLog(message, 'images-log-output'); } catch { /* log panel not mounted */ } },
  });
}

// One delegated listener: the button lives in static markup, and a rebuilt tab keeps working.
if (typeof document !== 'undefined' && !(document as any).__imageOnlyResetBound) {
  (document as any).__imageOnlyResetBound = true;
  document.addEventListener('click', (event) => {
    const target = (event.target as HTMLElement | null)?.closest?.(`#${IMAGE_ONLY_RESET_BUTTON_ID}`);
    if (target) imageOnlyResetFromWindow();
  });
}
