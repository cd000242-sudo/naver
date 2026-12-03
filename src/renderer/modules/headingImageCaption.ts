import { deriveImageSourceCaption, getStableImageKey, IMAGE_CAPTION_MAX_LENGTH } from '../utils/imageHelpers.js';

interface HeadingCaptionImage { heading?: string; caption?: string; captionTouched?: boolean; [key: string]: unknown }
interface HeadingCaptionManager {
  getImages(heading: string): HeadingCaptionImage[];
  setImageCaption(heading: string, key: string, caption: string): void;
  setImageCaptionPrefill(heading: string, key: string, caption: string): void;
}

/** The field follows the large preview's selected photo, never a mutable numeric index. */
export function renderHeadingImageCaption(card: HTMLElement, heading: string, image: HeadingCaptionImage | null | undefined, manager: HeadingCaptionManager): void {
  const container = card.querySelector<HTMLElement>('.generated-images-container');
  if (!container) return;
  let panel = container.querySelector<HTMLElement>('.heading-image-source-caption');
  const key = getStableImageKey(image);
  if (!key) { if (panel) panel.hidden = true; return; }
  if (!panel) {
    panel = document.createElement('div'); panel.className = 'heading-image-source-caption';
    panel.style.cssText = 'margin:12px 0;padding:12px;border:1px solid var(--border-light);border-radius:8px;background:var(--bg-secondary);';
    const label = document.createElement('label');
    label.style.cssText = 'display:flex;flex-direction:column;gap:7px;color:var(--text-strong);font-size:0.85rem;font-weight:600;';
    label.append(document.createTextNode('선택한 사진 출처'));
    const input = document.createElement('input'); input.type = 'text'; input.className = 'heading-image-source-caption-input';
    input.maxLength = IMAGE_CAPTION_MAX_LENGTH; input.placeholder = '예: 홍길동 인스타그램 · 사진 제공: ○○';
    input.style.cssText = 'box-sizing:border-box;width:100%;min-width:0;padding:9px 10px;border:1px solid var(--border-light);border-radius:6px;background:var(--bg-primary);color:var(--text-strong);font:inherit;font-weight:400;';
    const help = document.createElement('p'); help.textContent = '사진을 선택하면 해당 사진의 출처를 편집합니다. 비우면 표시하지 않습니다.';
    help.style.cssText = 'margin:7px 0 0;font-size:0.75rem;color:var(--text-muted);';
    const status = document.createElement('p'); status.className = 'heading-image-caption-status'; status.setAttribute('role', 'status');
    status.style.cssText = 'margin:5px 0 0;font-size:0.75rem;color:var(--text-muted);';
    label.append(input); panel.append(label, help, status);
    const grid = container.querySelector('.images-grid');
    if (grid) grid.after(panel); else container.append(panel);
  }
  panel.hidden = false;
  const input = panel.querySelector<HTMLInputElement>('input')!;
  const status = panel.querySelector<HTMLElement>('.heading-image-caption-status')!;
  status.textContent = '입력하면 바로 적용됩니다. 원고를 저장하면 출처도 함께 보관됩니다.';
  const owner = String(image?.heading || heading);
  let caption = String(image?.caption || '').trim();
  if (!caption && image?.captionTouched !== true) {
    const prefill = deriveImageSourceCaption(image);
    if (prefill) {
      try { manager.setImageCaptionPrefill(owner, key, prefill); caption = prefill; }
      catch { status.textContent = '출처를 불러오지 못했습니다. 직접 입력해 주세요.'; }
    }
  }
  // A refresh of this photo must not move a user's caret or trim an in-progress word.
  if (panel.dataset.imageKey !== key || document.activeElement !== input) input.value = caption;
  panel.dataset.imageKey = key;
  const save = (normalize = false) => {
    try {
      if (!manager.getImages(owner).some(item => getStableImageKey(item) === key)) {
        status.textContent = '사진이 변경됐습니다. 사진을 다시 선택해 주세요.'; return;
      }
      const text = input.value.trim().slice(0, IMAGE_CAPTION_MAX_LENGTH);
      manager.setImageCaption(owner, key, text);
      if (normalize) input.value = text;
      status.textContent = text ? '출처 적용됨 · 발행 시 사진 아래에 표시됩니다.' : '출처 비움 · 사진 아래에 표시하지 않습니다.';
    } catch { status.textContent = '출처를 저장하지 못했습니다. 다시 입력해 주세요.'; }
  };
  input.oninput = () => save();
  input.onchange = () => save(true);
  input.onclick = event => event.stopPropagation();
  input.onmousedown = event => event.stopPropagation();
  input.onkeydown = event => {
    event.stopPropagation();
    if (event.key === 'Enter') { event.preventDefault(); save(true); }
  };
}
