// src/renderer/modules/articleBodyStyleChoice.ts
// [2026-12-01] Article format choice on the publish screen (발행 모드 box, under 팩트체크 엔진).
//   섞어서 (default) / 색 글씨 소제목 / 인용구 소제목  ->  config.bodyStyle = 'mix' | 'modern' | 'classic'.
// The publish screen has no save button, so the select saves the moment it changes (the same way the
// 팩트체크 엔진 select does). A missing or unknown saved value shows as 'mix', the same rule that
// automation/articleBodyStyle.ts applies; the rule is repeated here because renderer bundle modules
// do not import main-process code.
// NOTE: inline bundle = single scope. Every top-level identifier is prefixed articleBodyStyleChoice*.

const articleBodyStyleChoiceSelectId = 'article-body-style-select';

type articleBodyStyleChoiceKind = 'mix' | 'modern' | 'classic';
type articleBodyStyleChoiceSave = (patch: { readonly bodyStyle: articleBodyStyleChoiceKind }) => unknown;

function articleBodyStyleChoiceSelect(): HTMLSelectElement | null {
  return document.getElementById(articleBodyStyleChoiceSelectId) as HTMLSelectElement | null;
}

function articleBodyStyleChoiceNormalize(value: unknown): articleBodyStyleChoiceKind {
  const text = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return text === 'modern' || text === 'classic' ? text : 'mix';
}

/** Shows the saved choice. A missing config, a missing key and an unknown value all show 'mix'. */
export function articleBodyStyleChoiceLoad(config: { readonly bodyStyle?: unknown } | null | undefined): void {
  const select = articleBodyStyleChoiceSelect();
  if (select) select.value = articleBodyStyleChoiceNormalize(config?.bodyStyle);
}

/** The choice on screen, or undefined when the select is not on screen (so nothing gets saved by accident). */
export function articleBodyStyleChoiceValue(): articleBodyStyleChoiceKind | undefined {
  const select = articleBodyStyleChoiceSelect();
  return select ? articleBodyStyleChoiceNormalize(select.value) : undefined;
}

/** Saves { bodyStyle } on every change. Safe to call twice; a failed save goes to onError, never silently dropped. */
export function articleBodyStyleChoiceBind(
  save: articleBodyStyleChoiceSave,
  onError: (error: unknown) => void,
): void {
  const select = articleBodyStyleChoiceSelect();
  if (!select || select.dataset.articleBodyStyleBound === '1') return;
  select.dataset.articleBodyStyleBound = '1';
  select.addEventListener('change', () => {
    const patch = { bodyStyle: articleBodyStyleChoiceNormalize(select.value) };
    try {
      Promise.resolve(save(patch)).catch(onError);
    } catch (error) {
      onError(error);
    }
  });
}
