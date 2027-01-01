/**
 * imageNarrativeUpload.ts
 *
 * Handles drag-and-drop, file-select, and folder-select image upload for the
 * image-narrative flow. Validates file count (3–30), size (≤10 MB/image),
 * and detects HEIC format.
 *
 * Phase 3 — SPEC-IMAGE-NARRATIVE-2026
 */

import type { ImageExif } from '../../imageNarrative/types.js';
import { focusPhotoStep, isPhotoCardDrag, renderPhotoArrangeGrid, type ArrangeState } from './photoArrangeGrid.js';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface UploadedImage {
  /** Stable ID (filename or hash) for downstream reference. */
  readonly id: string;
  /** Raw base64-encoded image data (no data: URI prefix). */
  readonly base64: string;
  readonly mimeType: string;
  readonly fileName: string;
  readonly fileSizeBytes: number;
  /** Object URL for thumbnail preview. */
  readonly previewUrl: string;
  /** EXIF metadata if available (may be empty). */
  readonly exif: ImageExif;
  /** True when HEIC was auto-converted to JPEG. */
  readonly wasConverted: boolean;
}

// ---------------------------------------------------------------------------
// Constraints
// ---------------------------------------------------------------------------

export const UPLOAD_MIN = 3;
export const UPLOAD_MAX = 30;
const MAX_BYTES_PER_IMAGE = 10 * 1024 * 1024; // 10 MB
const ACCEPTED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'image/heic',
  'image/heif',
  // [2026-10-01] AVIF 추가. vision provider 는 AVIF 를 받지 않으므로 업로드 단계에서
  //   JPEG 로 바꿔 보낸다(HEIC 와 같은 경로).
  'image/avif',
]);

// ---------------------------------------------------------------------------
// Module state
// ---------------------------------------------------------------------------

let _uploadImages: UploadedImage[] = [];
/** The same photos as they were added, for 「처음 순서로」. */
let _addedOrder: readonly UploadedImage[] = [];
const APP_ARRANGES: ArrangeState = { keepOrder: false, coverId: '' };
let _arrange: ArrangeState = APP_ARRANGES;

/** What the person set on the cards: goes with the photos to the main process. */
export function getPhotoArrange(): ArrangeState {
  return { ..._arrange };
}

/** Returns a defensive copy of uploaded images. */
export function getUploadedImages(): readonly UploadedImage[] {
  return [..._uploadImages];
}

/**
 * [2026-08-25] 썸네일 재배치 — 화면 순서가 곧 사진 번호다.
 *
 * 메모("1번은 저녁 식사")는 언제나 눈에 보이는 번호를 가리키므로, 사용자가 순서를 바꾸면
 * Vision 에 넘기는 번호도 같은 배열을 봐야 한다. 원본은 건드리지 않고 새 배열을 돌려준다 —
 * 렌더러 상태를 제자리에서 뒤집으면 되돌리기·재렌더가 어긋난다.
 *
 * 인덱스가 범위를 벗어나면 아무것도 하지 않고 현재 순서를 그대로 돌려준다. 드래그가
 * 빗나갔을 때 사진이 사라지거나 엉뚱한 자리로 튀는 것보다 낫다.
 */
export function reorderUploadedImages(
  images: readonly UploadedImage[],
  fromIndex: number,
  toIndex: number,
): UploadedImage[] {
  const next = [...images];
  const lastIndex = next.length - 1;
  const isValid = (index: number): boolean =>
    Number.isInteger(index) && index >= 0 && index <= lastIndex;

  if (!isValid(fromIndex) || !isValid(toIndex) || fromIndex === toIndex) return next;

  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

/** Clears all uploaded images and resets the thumbnail grid. */
export function clearUploadedImages(): void {
  _uploadImages.forEach((img) => URL.revokeObjectURL(img.previewUrl));
  _uploadImages = [];
  _addedOrder = [];
  _arrange = APP_ARRANGES;
  _renderThumbnails();
}

// ---------------------------------------------------------------------------
// Initialization
// ---------------------------------------------------------------------------

export function initImageNarrativeUpload(): void {
  _bindDropZone();
  _bindFileInput();
  _bindFolderInput();
}

// ---------------------------------------------------------------------------
// Drop zone
// ---------------------------------------------------------------------------

function _bindDropZone(): void {
  const zone = document.getElementById('image-narrative-drop-zone');
  if (!zone) return;

  zone.addEventListener('dragover', (e) => {
    e.preventDefault();
    zone.classList.add('image-narrative-upload-zone--drag-over');
  });

  zone.addEventListener('dragleave', () => {
    zone.classList.remove('image-narrative-upload-zone--drag-over');
  });

  zone.addEventListener('drop', async (e) => {
    e.preventDefault();
    zone.classList.remove('image-narrative-upload-zone--drag-over');
    if (isPhotoCardDrag(e)) return;
    const files = Array.from(e.dataTransfer?.files ?? []);
    await addFiles(files);
  });
}

// ---------------------------------------------------------------------------
// File / folder input
// ---------------------------------------------------------------------------

function _bindFileInput(): void {
  const btn = document.getElementById('image-narrative-file-btn');
  const input = document.getElementById('image-narrative-file-input') as HTMLInputElement | null;
  if (!btn || !input) return;

  btn.addEventListener('click', () => input.click());
  input.addEventListener('change', async () => {
    const files = Array.from(input.files ?? []);
    await addFiles(files);
    input.value = '';
  });
}

function _bindFolderInput(): void {
  const btn = document.getElementById('image-narrative-folder-btn');
  const input = document.getElementById('image-narrative-folder-input') as HTMLInputElement | null;
  if (!btn || !input) return;

  btn.addEventListener('click', () => input.click());
  input.addEventListener('change', async () => {
    const files = Array.from(input.files ?? []);
    await addFiles(files);
    input.value = '';
  });
}

// ---------------------------------------------------------------------------
// Core file processing
// ---------------------------------------------------------------------------

/**
 * Processes File[] from any source (file/folder input or drag-and-drop) and
 * appends valid images to the module's uploaded list. Re-renders thumbnails
 * and updates the count status afterward.
 *
 * Exposed so Quick Mode (which mounts its own file inputs with different IDs)
 * can forward files into the same pipeline that the standard upload zone uses.
 */
export async function addFiles(files: File[]): Promise<void> {
  const imageFiles = files.filter((f) => _isAcceptedImage(f));

  if (imageFiles.length === 0) {
    _showStatus('이미지 파일(JPG/PNG/HEIC 등)을 업로드해 주세요.', 'error');
    return;
  }

  const available = UPLOAD_MAX - _uploadImages.length;

  if (available <= 0) {
    _showStatus(`최대 ${UPLOAD_MAX}장까지 업로드 가능합니다.`, 'error');
    return;
  }

  const toProcess = imageFiles.slice(0, available);
  const processed: UploadedImage[] = [];

  for (const file of toProcess) {
    if (file.size > MAX_BYTES_PER_IMAGE) {
      _showStatus(`${file.name}: 파일 크기가 10MB를 초과합니다. 건너뜁니다.`, 'error');
      continue;
    }
    try {
      const uploaded = await _processFile(file);
      processed.push(uploaded);
    } catch (err) {
      console.error('[ImageNarrativeUpload] Failed to process file:', file.name, err);
      _showStatus(`${file.name} 처리 실패: ${(err as Error).message}`, 'error');
    }
  }

  _uploadImages = [..._uploadImages, ...processed];
  _addedOrder = [..._addedOrder, ...processed];
  _renderThumbnails();
  _updateUploadStatus();
}

/**
 * Returns true for files with accepted MIME types or HEIC file extensions.
 * Browser may not detect HEIC MIME type correctly on all platforms.
 */
export function _isAcceptedImage(file: File): boolean {
  if (ACCEPTED_MIME_TYPES.has(file.type)) return true;
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  return ['jpg', 'jpeg', 'jfif', 'jpe', 'png', 'gif', 'webp', 'heic', 'heif', 'avif'].includes(ext);
}

/**
 * Returns true when the file is a HEIC/HEIF image.
 * Checks both MIME type and extension.
 */
export function isHeicFile(file: File): boolean {
  if (file.type === 'image/heic' || file.type === 'image/heif') return true;
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  return ext === 'heic' || ext === 'heif';
}

/**
 * [2026-10-01] vision provider 가 못 받는 포맷인가.
 *
 * Claude 는 jpeg/png/gif/webp 만 받는다. HEIC 는 v2.11.135 에서 변환을 붙였지만
 * AVIF 는 빠져 있어서 업로드 자체가 거부됐다(_isAcceptedImage 에 avif 없음).
 * 둘 다 ISO-BMFF 계열이라 같은 변환 IPC 로 처리한다.
 * isHeicFile 은 그대로 둔다 — 기존 테스트가 "HEIC 판별" 계약으로 잠가 둔 함수다.
 */
export function needsVisionFormatConversion(file: File): boolean {
  if (isHeicFile(file)) return true;
  if (file.type === 'image/avif') return true;
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  return ext === 'avif';
}

/**
 * Convert a Uint8Array to a base64 string in fixed-size chunks.
 *
 * `btoa(String.fromCharCode(...bytes))` spreads every byte as a function
 * argument; for multi-MB images that exceeds the call-stack limit and throws
 * "Maximum call stack size exceeded". Processing in 32KB chunks keeps the
 * argument count small and safe for arbitrarily large files.
 */
export function uint8ToBase64(bytes: Uint8Array): string {
  const CHUNK = 0x8000; // 32768 — well below the argument-count limit
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    const slice = bytes.subarray(i, i + CHUNK);
    binary += String.fromCharCode.apply(null, slice as unknown as number[]);
  }
  return btoa(binary);
}

async function _processFile(file: File): Promise<UploadedImage> {
  let processedFile: File = file;
  let wasConverted = false;
  // [2026-10-01] EXIF 는 변환 전 원본에서 읽는다 — 아래 참조.
  let originalBase64 = '';

  // Delegate HEIC/AVIF conversion to main process via IPC
  if (needsVisionFormatConversion(file)) {
    try {
      const arrayBuffer = await file.arrayBuffer();
      const base64Input = uint8ToBase64(new Uint8Array(arrayBuffer));
      originalBase64 = base64Input;
      const converted = await (window as any).electronAPI?.convertHeic?.({ base64: base64Input });
      if (converted?.base64) {
        const bytes = Uint8Array.from(atob(converted.base64), (c) => c.charCodeAt(0));
        // [2026-10-01] 종전 정규식 /\.heic?$/i 는 ".hei"·".heic" 만 맞아서 .heif/.avif 는
        //   확장자가 그대로 남았다 (type 은 image/jpeg 인데 이름은 .heif).
        processedFile = new File([bytes], file.name.replace(/\.(heic|heif|avif)$/i, '.jpg'), {
          type: 'image/jpeg',
        });
        wasConverted = true;
      }
    } catch (err) {
      console.warn('[ImageNarrativeUpload] HEIC/AVIF conversion failed, using original:', err);
    }
  }

  const arrayBuffer = await processedFile.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);
  const base64 = uint8ToBase64(bytes);
  const previewUrl = URL.createObjectURL(processedFile);

  // Extract EXIF via main process (sharp)
  //
  // [2026-10-01] 변환본이 아니라 원본 바이트로 읽는다. 변환은 JPEG 재인코딩이라
  //   메타데이터가 사라지고, 그래서 아이폰 HEIC 사진의 촬영 날짜·위치가 사진 모드
  //   추론 재료에서 통째로 비어 있었다(변환을 붙인 v2.11.135 부터). AVIF 도 같다.
  //   원본이 없으면(변환 안 한 일반 JPEG) 지금까지처럼 그 바이트를 쓴다.
  let exif: ImageExif = {};
  try {
    const exifSource = wasConverted && originalBase64 ? originalBase64 : base64;
    const exifMime = wasConverted && originalBase64 ? (file.type || '') : processedFile.type;
    const exifResult = await (window as any).electronAPI?.extractExif?.({ base64: exifSource, mimeType: exifMime });
    if (exifResult) exif = exifResult;
  } catch {
    // EXIF extraction is best-effort; non-fatal
  }

  return {
    id: `${file.name}-${file.lastModified}-${file.size}`,
    base64,
    mimeType: processedFile.type || 'image/jpeg',
    fileName: processedFile.name,
    fileSizeBytes: processedFile.size,
    previewUrl,
    exif,
    wasConverted,
  };
}

// ---------------------------------------------------------------------------
// UI helpers
// ---------------------------------------------------------------------------

function _renderThumbnails(): void {
  // [v2.11.4 FIX] Quick Mode 모달은 별도 grid ID(quick-thumbnail-grid) 사용 — 둘 다 지원.
  const grid = document.getElementById('image-narrative-thumbnail-grid')
    || document.getElementById('quick-thumbnail-grid');
  if (!grid) return;

  renderPhotoArrangeGrid(grid, _uploadImages, _arrange, {
    move: _movePhoto,
    cover: _pickCover,
    remove: _removeImage,
    undo: _undoPhotoOrder,
  });
}

/** From the grid: a photo goes to another place, and from then on the order is the person's own. */
function _movePhoto(from: number, to: number): void {
  const next = reorderUploadedImages(_uploadImages, from, to);
  if (next.every((image, index) => image === _uploadImages[index])) return;
  _uploadImages = next;
  _arrange = { ..._arrange, keepOrder: true };
  _renderThumbnails();
  const grid = document.getElementById('image-narrative-thumbnail-grid') || document.getElementById('quick-thumbnail-grid');
  if (grid && Math.abs(from - to) === 1) focusPhotoStep(grid, to, to < from ? 'back' : 'next');
}

/** Pressed again, the app picks the cover itself. */
function _pickCover(id: string): void {
  _arrange = { ..._arrange, coverId: _arrange.coverId === id ? '' : id };
  _renderThumbnails();
}

function _undoPhotoOrder(): void {
  _uploadImages = [..._addedOrder];
  _arrange = { ..._arrange, keepOrder: false };
  _renderThumbnails();
}

function _removeImage(idx: number): void {
  const removed = _uploadImages[idx];
  if (removed) URL.revokeObjectURL(removed.previewUrl);
  _uploadImages = _uploadImages.filter((_, i) => i !== idx);
  _addedOrder = _addedOrder.filter((image) => image !== removed);
  if (removed && _arrange.coverId === removed.id) _arrange = { ..._arrange, coverId: '' };
  _renderThumbnails();
  _updateUploadStatus();
}

function _updateUploadStatus(): void {
  _updateInferButtonState();
  const statusEl = document.getElementById('image-narrative-upload-count');
  if (statusEl) {
    statusEl.textContent = `${_uploadImages.length}장 업로드됨 (최소 ${UPLOAD_MIN}장, 최대 ${UPLOAD_MAX}장)`;
  }
}

function _updateInferButtonState(): void {
  const btn = document.getElementById('image-narrative-infer-btn') as HTMLButtonElement | null;
  if (!btn) return;
  btn.disabled = _uploadImages.length < UPLOAD_MIN;
}

function _showStatus(message: string, type: 'error' | 'info'): void {
  const el = document.getElementById('image-narrative-upload-status');
  if (!el) return;
  el.textContent = message;
  el.className = `image-narrative-upload-status image-narrative-upload-status--${type}`;
  setTimeout(() => {
    el.textContent = '';
    el.className = 'image-narrative-upload-status';
  }, 4000);
}
