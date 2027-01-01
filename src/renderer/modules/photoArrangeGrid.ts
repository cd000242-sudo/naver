/**
 * The uploaded photos as cards that can be put in order, with one of them picked as the thumbnail (2027-01-01).
 *
 * Dragging is the quick way; the two arrows are for whoever finds dragging hard. Until something is moved the app places the photos by
 * itself, and the line above the cards says which of the two it is.
 */
export interface ArrangeCard { readonly id: string; readonly previewUrl: string; readonly fileName: string; readonly wasConverted: boolean }
export interface ArrangeState { readonly keepOrder: boolean; readonly coverId: string }
export interface ArrangeActions {
  readonly move: (from: number, to: number) => void;
  readonly cover: (id: string) => void;
  readonly remove: (index: number) => void;
  /** Back to the order of the upload, and to the app placing the photos. */
  readonly undo: () => void;
}

const PHOTO_DRAG_TYPE = 'application/x-bln-photo';
const BAR_CLASS = 'photo-arrange-bar';

/** A card of this grid is being dragged, not a file from the computer. */
export const isPhotoCardDrag = (event: DragEvent): boolean => Array.from(event.dataTransfer?.types ?? []).includes(PHOTO_DRAG_TYPE);

function photoEl<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ''): HTMLElementTagNameMap[K] {
  const made = document.createElement(tag);
  made.className = className;
  if (text) made.textContent = text;
  return made;
}

function photoButton(className: string, text: string, label: string, run: () => void): HTMLButtonElement {
  const button = photoEl('button', className, text);
  button.type = 'button';
  button.setAttribute('aria-label', label);
  button.title = label;
  button.addEventListener('click', run);
  return button;
}

function arrangeBar(grid: HTMLElement, cards: readonly ArrangeCard[], state: ArrangeState, actions: ArrangeActions): void {
  const before = grid.previousElementSibling;
  if (before?.classList.contains(BAR_CLASS)) before.remove();
  if (cards.length === 0) return;
  const bar = photoEl('div', BAR_CLASS);
  const at = cards.findIndex(({ id }) => id === state.coverId);
  const order = state.keepOrder ? '이 순서대로 첫 소제목부터 넣습니다.' : '사진을 끌거나 ◀ ▶ 를 눌러 순서를 정하세요. 그대로 두면 앱이 놓습니다.';
  const cover = at >= 0 ? `대표 사진(썸네일): ${at + 1}번` : '「대표」를 누르면 그 사진이 썸네일이 됩니다.';
  const says = photoEl('p', 'photo-arrange-says', `${order} ${cover}`);
  says.setAttribute('role', 'status');
  bar.append(says);
  if (state.keepOrder) bar.append(photoButton('photo-arrange-undo', '처음 순서로', '사진을 올린 순서로 되돌리고 앱이 놓게 하기', actions.undo));
  grid.before(bar);
}

function photoCard(card: ArrangeCard, index: number, count: number, state: ArrangeState, actions: ArrangeActions): HTMLElement {
  const isCover = card.id === state.coverId;
  const made = photoEl('div', `image-narrative-thumbnail photo-arrange-card${isCover ? ' is-cover' : ''}`);
  made.dataset.idx = String(index);
  made.draggable = true;
  const picture = document.createElement('img');
  picture.src = card.previewUrl;
  picture.alt = card.fileName;
  picture.loading = 'lazy';
  picture.draggable = false;
  const tools = photoEl('div', 'photo-arrange-tools');
  const back = photoButton('photo-arrange-step', '◀', `${index + 1}번 사진을 앞으로`, () => actions.move(index, index - 1));
  back.dataset.step = 'back';
  back.disabled = index === 0;
  const next = photoButton('photo-arrange-step', '▶', `${index + 1}번 사진을 뒤로`, () => actions.move(index, index + 1));
  next.dataset.step = 'next';
  next.disabled = index === count - 1;
  const pick = photoButton('photo-arrange-pick', isCover ? '대표 ✓' : '대표', `${index + 1}번 사진을 대표 사진으로`, () => actions.cover(card.id));
  pick.setAttribute('aria-pressed', String(isCover));
  tools.append(back, pick, next);
  const remove = photoButton('image-narrative-thumbnail__remove', '×', '이미지 제거', () => actions.remove(index));
  remove.dataset.removeIdx = String(index);
  made.append(picture, photoEl('span', 'photo-arrange-number', String(index + 1)), remove);
  if (card.wasConverted) made.append(photoEl('span', 'image-narrative-thumbnail__badge', 'HEIC→JPG'));
  made.append(tools);

  made.addEventListener('dragstart', (event) => {
    event.dataTransfer?.setData(PHOTO_DRAG_TYPE, String(index));
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
    made.classList.add('is-moving');
  });
  made.addEventListener('dragend', () => made.classList.remove('is-moving'));
  made.addEventListener('dragover', (event) => {
    if (!isPhotoCardDrag(event)) return;
    event.preventDefault();
    made.classList.add('is-target');
  });
  made.addEventListener('dragleave', () => made.classList.remove('is-target'));
  made.addEventListener('drop', (event) => {
    made.classList.remove('is-target');
    if (!isPhotoCardDrag(event)) return;
    event.preventDefault();
    event.stopPropagation();
    actions.move(Number(event.dataTransfer?.getData(PHOTO_DRAG_TYPE)), index);
  });
  return made;
}

export function renderPhotoArrangeGrid(grid: HTMLElement, cards: readonly ArrangeCard[], state: ArrangeState, actions: ArrangeActions): void {
  arrangeBar(grid, cards, state, actions);
  grid.replaceChildren(...cards.map((card, index) => photoCard(card, index, cards.length, state, actions)));
}

/** After a step the same arrow of the same photo keeps the focus, so that it can be pressed again. */
export function focusPhotoStep(grid: HTMLElement, index: number, step: 'back' | 'next'): void {
  const card = grid.querySelector(`[data-idx="${index}"]`);
  const wanted = card?.querySelector<HTMLButtonElement>(`[data-step="${step}"]`);
  (wanted?.disabled ? card?.querySelector<HTMLButtonElement>('.photo-arrange-pick') : wanted)?.focus();
}
