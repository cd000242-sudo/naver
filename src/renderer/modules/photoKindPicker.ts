/**
 * What the photos are for: travel, food, a shop's own work and so on (2026-12-30).
 *
 * The kinds stand as buttons above the upload box. They were one folded list below it, so the shop button (「내 시공 사진으로 쓰기」),
 * which sets the kind to the shop's work, left a travel or food writer with the boxes of a job and no sign of where his own had gone.
 * The list stays in the page as the one place the value is kept.
 */
import type { InferenceMode } from '../../imageNarrative/types.js';
import { getUploadedImages } from './imageNarrativeUpload.js';

/** Boxes that only a job asks for. */
const PHOTO_KIND_JOB_BOXES = ['context-said', 'context-hard', 'context-after', 'context-less', 'context-paid', 'search-word'] as const;

/** A shop is asked for the job, everybody else for the day. */
const PHOTO_KIND_WORK_NOTES = {
  label: '이 일에서 겪은 것 · 손님이 한 말',
  placeholder: '사진 번호로 적어 주세요. 예: 1번은 줄눈이 다 떨어져 있던 바닥. 뜯어 보니 방수층이 갈라져 있었음. 방수를 두 번 칠하고 하루 말림. 총 3일 걸림. 원인을 어떻게 찾았는지, 끝나고 나아졌는지, 비슷한 집에 꼭 알려 주고 싶은 것도 적어 주세요.',
} as const;

let photoKindDayNotes: { readonly label: string; readonly placeholder: string } | null = null;
/** True while the kind is the shop button's choice and not the person's. */
let photoKindSetByShopButton = false;

const photoKindList = (): HTMLSelectElement | null => document.getElementById('image-narrative-kind') as HTMLSelectElement | null;

/** What the person picked; the main process checks the value. */
export function readPhotoKind(): InferenceMode {
  return (photoKindList()?.value.trim() || 'auto') as InferenceMode;
}

/**
 * Whether the article speaks for the shop, and so carries its card. What the photos show decides over the mode: a food post written while
 * the shop mode is on is not the shop's.
 */
export function isShopArticle(photoKind: string | undefined, contentMode: string | undefined): boolean {
  return photoKind ? photoKind === 'work' || photoKind === 'promo' : contentMode === 'business';
}

function setPhotoKind(kind: string): void {
  const list = photoKindList();
  if (!list) return;
  list.value = kind;
  list.dispatchEvent(new Event('change', { bubbles: true }));
}

function drawPhotoKindButtons(): void {
  const box = document.getElementById('image-narrative-kind-buttons');
  const list = photoKindList();
  if (!box || !list) return;
  if (box.childElementCount !== list.options.length) {
    box.replaceChildren(...Array.from(list.options, (option) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.photoKindPick = option.value;
      button.addEventListener('click', () => { photoKindSetByShopButton = false; setPhotoKind(option.value); });
      return button;
    }));
  }
  Array.from(list.options).forEach((option, k) => {
    const button = box.children[k] as HTMLButtonElement;
    button.textContent = option.textContent;
    button.setAttribute('aria-pressed', String(option.value === list.value));
  });
}

/** Shows the boxes that belong to the kind. A box that is already filled in never disappears. */
function fitBoxesToPhotoKind(): void {
  drawPhotoKindButtons();
  const label = document.getElementById('image-narrative-notes-label');
  const notes = document.getElementById('image-narrative-context-notes') as HTMLTextAreaElement | null;
  if (!label || !notes) return;
  photoKindDayNotes ??= { label: label.textContent ?? '', placeholder: notes.placeholder };
  const picked = photoKindList()?.value || document.getElementById('image-narrative-kind-row')?.dataset.readKind;
  const shown = picked === 'work' || picked === 'promo' ? PHOTO_KIND_WORK_NOTES : photoKindDayNotes;
  label.textContent = shown.label;
  notes.placeholder = shown.placeholder;
  const place = document.getElementById('image-narrative-context-place') as HTMLInputElement | null;
  if (place) place.placeholder = picked === 'work' ? '예: 부산진구 연지동 아파트' : '예: 강릉 바다';
  for (const box of document.querySelectorAll<HTMLElement>('.image-narrative-context-field[data-photo-kind]')) {
    const isFilled = Boolean(box.querySelector('input')?.value.trim());
    box.hidden = !isFilled && (box.dataset.photoKind === 'job') !== (picked === 'work');
  }
}

/** Tells what the photos were taken for. A shop's photos also bring up the button for the shop form. */
export function showReadPhotoKind(kind?: InferenceMode): void {
  const row = document.getElementById('image-narrative-kind-row');
  const auto = document.querySelector<HTMLOptionElement>('#image-narrative-kind option[value=""]');
  if (!row || !auto) return;
  row.dataset.readKind = kind ?? '';
  const name = kind ? document.querySelector(`#image-narrative-kind option[value="${kind}"]`)?.textContent : '';
  auto.textContent = name ? `알아서 (${name})` : '알아서';
  fitBoxesToPhotoKind();
}

/** From the shop mode straight to the place where the shop's own photos go in. */
function openShopPhotos(): void {
  (window as any).switchGenerationTab?.('image');
  if (photoKindList()?.value !== 'work' && photoKindList()?.value !== 'promo') {
    setPhotoKind('work');
    photoKindSetByShopButton = true;
  }
  document.getElementById('content-generation-tabs')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/** Coming to the photos another way is not a shop's job any more, unless the job has been started. */
function letGoOfShopPhotos(): void {
  if (!photoKindSetByShopButton) return;
  const isStarted = getUploadedImages().length > 0 || PHOTO_KIND_JOB_BOXES
    .some((id) => (document.getElementById(`image-narrative-${id}`) as HTMLInputElement | null)?.value.trim());
  if (isStarted) return;
  photoKindSetByShopButton = false;
  setPhotoKind('');
}

export function initPhotoKindPicker(): void {
  photoKindList()?.addEventListener('change', fitBoxesToPhotoKind);
  document.getElementById('open-work-photos-btn')?.addEventListener('click', openShopPhotos);
  // Before the tab opens: pressing the tab that is already open changes nothing.
  document.getElementById('tab-image-btn')?.addEventListener('click', () => {
    if (document.getElementById('tab-content-image')?.style.display === 'none') letGoOfShopPhotos();
  }, true);
  document.getElementById('unified-content-mode')?.addEventListener('change', (event) => {
    if ((event.target as HTMLInputElement).value !== 'business') letGoOfShopPhotos();
  });
  fitBoxesToPhotoKind();
}
