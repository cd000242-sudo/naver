// src/renderer/modules/lewordPickApply.ts
// [2026-11-27] Picking a LEWORD brief passes the whole brief, not only the keyword:
//   · its writing guide goes into the extra-request box (#unified-extra-request), and
//   · its field (분야) selects the content category (#unified-article-type).
// Neither may overwrite something the user chose themselves. Every top-level identifier here is
// prefixed leword/LEWORD_ because copy-static concatenates renderer modules into one scope.

export interface LewordPickExtras {
  requestText?: string;
  field?: string;
}

export interface LewordPickApplyResult {
  requestFilled: boolean;
  requestKeptUserText: boolean;
  categoryLabel: string;
}

const LEWORD_PICK_IDS = {
  request: 'unified-extra-request',
  category: 'unified-article-type',
  categoryText: 'selected-category-text',
  categoryBox: 'selected-categories-display',
  categoryName: 'selected-category-name',
  categoryButton: 'open-category-modal-btn',
} as const;

/** Same "chosen" look the category modal's confirm handler gives the button (renderer.ts). */
const LEWORD_PICK_CHOSEN_BACKGROUND = 'linear-gradient(135deg, #10b981, #059669)';

function lewordPickEl<T extends HTMLElement>(id: string): T | null {
  return document.getElementById(id) as T | null;
}

/**
 * The box is ours to write only when it is empty or still holds exactly what this module put there
 * (dataset.lewordFilled). Anything else is the user's text and stays untouched. A pick without a guide
 * clears our own earlier text, so a guide written for another keyword never stays behind.
 */
function lewordPickApplyRequest(wanted: string): { filled: boolean; keptUserText: boolean } {
  const area = lewordPickEl<HTMLTextAreaElement>(LEWORD_PICK_IDS.request);
  if (!area) return { filled: false, keptUserText: false };
  const current = area.value;
  const isOurs = current !== '' && current === area.dataset.lewordFilled;
  if (current.trim() !== '' && !isOurs) return { filled: false, keptUserText: wanted !== '' };

  area.value = wanted;
  if (wanted) area.dataset.lewordFilled = wanted;
  else delete area.dataset.lewordFilled;
  if (current !== wanted) area.dispatchEvent(new Event('input', { bubbles: true }));
  return { filled: wanted !== '', keptUserText: false };
}

/**
 * Sets the category whose label equals the brief's field, unless the user picked one.
 * "User picked" = data-user-selected is true and the value is not the one we set ourselves.
 */
function lewordPickApplyCategory(field: string | undefined): string {
  const label = (field || '').trim();
  const select = lewordPickEl<HTMLSelectElement>(LEWORD_PICK_IDS.category);
  if (!select) return '';
  const autoValue = select.dataset.lewordAutoCategory || '';
  const isOurs = autoValue !== '' && autoValue === select.value;
  const option = label
    ? Array.from(select.options).find((candidate) => candidate.value !== '' && (candidate.textContent || '').trim() === label)
    : undefined;
  if (!option) {
    // A category chosen for one brief must not stay on another keyword: a wrong category prompt is worse than none.
    if (isOurs) lewordPickUnsetCategory(select);
    return '';
  }
  if (select.value === option.value) return label;
  if (select.getAttribute('data-user-selected') === 'true' && !isOurs) return '';

  const buttonText = lewordPickEl(LEWORD_PICK_IDS.categoryText);
  const openButton = lewordPickEl(LEWORD_PICK_IDS.categoryButton);
  if (!isOurs) {
    // Remember the unselected look once, so taking the category back restores it exactly.
    select.dataset.lewordPrevCategoryText = buttonText?.textContent ?? '';
    select.dataset.lewordPrevCategoryBg = openButton?.style.background ?? '';
  }
  select.value = option.value;
  select.setAttribute('data-user-selected', 'true');
  select.dataset.lewordAutoCategory = option.value;
  select.dispatchEvent(new Event('change'));

  if (buttonText) buttonText.textContent = label;
  const box = lewordPickEl(LEWORD_PICK_IDS.categoryBox);
  if (box) box.style.display = 'block';
  const name = lewordPickEl(LEWORD_PICK_IDS.categoryName);
  if (name) name.textContent = label;
  if (openButton) openButton.style.background = LEWORD_PICK_CHOSEN_BACKGROUND;
  return label;
}

/** Back to "no category chosen", with the look the widgets had before this module's first auto-pick. */
function lewordPickUnsetCategory(select: HTMLSelectElement): void {
  const buttonText = lewordPickEl(LEWORD_PICK_IDS.categoryText);
  if (buttonText) buttonText.textContent = select.dataset.lewordPrevCategoryText ?? '';
  const openButton = lewordPickEl(LEWORD_PICK_IDS.categoryButton);
  if (openButton) openButton.style.background = select.dataset.lewordPrevCategoryBg ?? '';
  const box = lewordPickEl(LEWORD_PICK_IDS.categoryBox);
  if (box) box.style.display = 'none';
  const name = lewordPickEl(LEWORD_PICK_IDS.categoryName);
  if (name) name.textContent = '';
  select.value = '';
  select.setAttribute('data-user-selected', 'false');
  delete select.dataset.lewordAutoCategory;
  delete select.dataset.lewordPrevCategoryText;
  delete select.dataset.lewordPrevCategoryBg;
  select.dispatchEvent(new Event('change'));
}

/** Call after the keyword input was set. Safe when any of the elements is missing. */
export function applyLewordPickExtras(extras: LewordPickExtras): LewordPickApplyResult {
  const request = lewordPickApplyRequest(extras.requestText || '');
  return {
    requestFilled: request.filled,
    requestKeptUserText: request.keptUserText,
    categoryLabel: lewordPickApplyCategory(extras.field),
  };
}
