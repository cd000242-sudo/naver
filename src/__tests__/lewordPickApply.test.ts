// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { applyLewordPickExtras } from '../renderer/modules/lewordPickApply.js';

/**
 * [2026-11-27] Stage B: picking a LEWORD brief also fills the extra-request box with its writing guide
 * and sets the content category from the brief's field. Both must leave anything the user chose alone.
 */

const GUIDE_A = '이렇게 쓰세요: 방향 A\n노릴 검색어: 가\n반드시 들어갈 내용:\n- 항목 A1\n- 항목 A2';
const GUIDE_B = '이렇게 쓰세요: 방향 B\n반드시 들어갈 내용:\n- 항목 B1\n- 항목 B2';

function setupDom(): void {
  document.body.innerHTML = `
    <textarea id="unified-extra-request"></textarea>
    <select id="unified-article-type" data-user-selected="false">
      <option value="">카테고리를 선택해주세요</option>
      <option value="celebrity">스타·연예인</option>
      <option value="broadcast">방송</option>
    </select>
    <button id="open-category-modal-btn"><span id="selected-category-text">📂 카테고리 선택</span></button>
    <div id="selected-categories-display" style="display:none"><span id="selected-category-name"></span></div>`;
}

const area = () => document.getElementById('unified-extra-request') as HTMLTextAreaElement;
const select = () => document.getElementById('unified-article-type') as HTMLSelectElement;

describe('applyLewordPickExtras — extra-request textarea', () => {
  beforeEach(setupDom);

  it('fills an empty box, remembers it as its own, and fires a bubbling input event', () => {
    let inputs = 0;
    document.body.addEventListener('input', () => { inputs += 1; });
    const result = applyLewordPickExtras({ requestText: GUIDE_A });
    expect(area().value).toBe(GUIDE_A);
    expect(area().dataset.lewordFilled).toBe(GUIDE_A);
    expect(inputs).toBe(1);
    expect(result).toMatchObject({ requestFilled: true, requestKeptUserText: false });
  });

  it('treats a whitespace-only box as empty', () => {
    area().value = '  \n ';
    expect(applyLewordPickExtras({ requestText: GUIDE_A }).requestFilled).toBe(true);
    expect(area().value).toBe(GUIDE_A);
  });

  it('replaces its own earlier text on the next pick', () => {
    applyLewordPickExtras({ requestText: GUIDE_A });
    const result = applyLewordPickExtras({ requestText: GUIDE_B });
    expect(area().value).toBe(GUIDE_B);
    expect(area().dataset.lewordFilled).toBe(GUIDE_B);
    expect(result.requestFilled).toBe(true);
  });

  it('clears its own text when the next pick has no guide — a stale guide must not stay', () => {
    applyLewordPickExtras({ requestText: GUIDE_A });
    const result = applyLewordPickExtras({});
    expect(area().value).toBe('');
    expect('lewordFilled' in area().dataset).toBe(false);
    expect(result).toMatchObject({ requestFilled: false, requestKeptUserText: false });
  });

  it('never touches text the user typed, and says so when a guide was available', () => {
    area().value = '내가 직접 적은 요청';
    const result = applyLewordPickExtras({ requestText: GUIDE_A });
    expect(area().value).toBe('내가 직접 적은 요청');
    expect(result).toMatchObject({ requestFilled: false, requestKeptUserText: true });
  });

  it('does not report "kept" when there was nothing to write', () => {
    area().value = '내가 직접 적은 요청';
    const result = applyLewordPickExtras({});
    expect(area().value).toBe('내가 직접 적은 요청');
    expect(result.requestKeptUserText).toBe(false);
  });

  it('a user edit of the guide it filled makes the box the user\'s own', () => {
    applyLewordPickExtras({ requestText: GUIDE_A });
    area().value = `${GUIDE_A}\n- 내가 덧붙인 항목`;
    const result = applyLewordPickExtras({ requestText: GUIDE_B });
    expect(area().value).toBe(`${GUIDE_A}\n- 내가 덧붙인 항목`);
    expect(result.requestKeptUserText).toBe(true);
  });

  it('is a no-op without the textarea', () => {
    document.body.innerHTML = '';
    expect(applyLewordPickExtras({ requestText: GUIDE_A, field: '방송' })).toEqual({ requestFilled: false, requestKeptUserText: false, categoryLabel: '' });
  });
});

describe('applyLewordPickExtras — category', () => {
  beforeEach(setupDom);

  it('sets the category the user has not chosen, and mirrors the modal confirm handler', () => {
    let changes = 0;
    select().addEventListener('change', () => { changes += 1; });
    const result = applyLewordPickExtras({ field: '방송' });
    expect(select().value).toBe('broadcast');
    expect(select().getAttribute('data-user-selected')).toBe('true');
    expect(select().dataset.lewordAutoCategory).toBe('broadcast');
    expect(changes).toBe(1);
    expect(document.getElementById('selected-category-text')!.textContent).toBe('방송');
    expect(document.getElementById('selected-categories-display')!.style.display).toBe('block');
    expect(document.getElementById('selected-category-name')!.textContent).toBe('방송');
    expect(document.getElementById('open-category-modal-btn')!.style.background).toContain('linear-gradient');
    expect(result.categoryLabel).toBe('방송');
  });

  it('does not override a category the user picked', () => {
    select().value = 'celebrity';
    select().setAttribute('data-user-selected', 'true');
    let changes = 0;
    select().addEventListener('change', () => { changes += 1; });
    const result = applyLewordPickExtras({ field: '방송' });
    expect(select().value).toBe('celebrity');
    expect(changes).toBe(0);
    expect(result.categoryLabel).toBe('');
    expect(document.getElementById('selected-category-text')!.textContent).toBe('📂 카테고리 선택');
  });

  it('replaces a category it set itself earlier', () => {
    applyLewordPickExtras({ field: '방송' });
    const result = applyLewordPickExtras({ field: '스타·연예인' });
    expect(select().value).toBe('celebrity');
    expect(select().dataset.lewordAutoCategory).toBe('celebrity');
    expect(document.getElementById('selected-category-name')!.textContent).toBe('스타·연예인');
    expect(result.categoryLabel).toBe('스타·연예인');
  });

  it('stops replacing once the user changed it after the auto-pick', () => {
    applyLewordPickExtras({ field: '방송' });
    select().value = 'celebrity';
    const result = applyLewordPickExtras({ field: '방송' });
    expect(select().value).toBe('celebrity');
    expect(result.categoryLabel).toBe('');
  });

  it('returns the label but does nothing when the select already holds that value', () => {
    select().value = 'broadcast';
    let changes = 0;
    select().addEventListener('change', () => { changes += 1; });
    const result = applyLewordPickExtras({ field: '방송' });
    expect(result.categoryLabel).toBe('방송');
    expect(changes).toBe(0);
    expect(select().getAttribute('data-user-selected')).toBe('false');
    expect(document.getElementById('selected-categories-display')!.style.display).toBe('none');
  });

  it('does nothing for an unknown field, an empty field, or the placeholder option', () => {
    for (const field of ['없는 분야', '', undefined, '카테고리를 선택해주세요']) {
      const result = applyLewordPickExtras({ field });
      expect(result.categoryLabel).toBe('');
      expect(select().value).toBe('');
    }
    expect(select().getAttribute('data-user-selected')).toBe('false');
  });

  // A category chosen for one brief must not stay on the next keyword: a wrong category prompt is worse than none.
  it('takes back the category it set when the next pick has no field', () => {
    applyLewordPickExtras({ field: '방송' });
    applyLewordPickExtras({ field: '스타·연예인' });
    let changes = 0;
    select().addEventListener('change', () => { changes += 1; });
    const result = applyLewordPickExtras({});
    expect(result.categoryLabel).toBe('');
    expect(select().value).toBe('');
    expect(select().getAttribute('data-user-selected')).toBe('false');
    expect(select().dataset.lewordAutoCategory).toBeUndefined();
    expect(changes).toBe(1);
    expect(document.getElementById('selected-category-text')!.textContent).toBe('📂 카테고리 선택');
    expect(document.getElementById('selected-categories-display')!.style.display).toBe('none');
    expect(document.getElementById('selected-category-name')!.textContent).toBe('');
    expect(document.getElementById('open-category-modal-btn')!.style.background).toBe('');
  });

  it('leaves a category the user picked when the next pick has no field', () => {
    select().value = 'celebrity';
    select().setAttribute('data-user-selected', 'true');
    applyLewordPickExtras({});
    applyLewordPickExtras({ field: '없는 분야' });
    expect(select().value).toBe('celebrity');
    expect(select().getAttribute('data-user-selected')).toBe('true');
  });

  it('works when the visible category widgets are missing', () => {
    document.getElementById('open-category-modal-btn')!.remove();
    document.getElementById('selected-categories-display')!.remove();
    expect(applyLewordPickExtras({ field: '방송' }).categoryLabel).toBe('방송');
    expect(select().value).toBe('broadcast');
  });

  it('fills the guide and the category in one pick', () => {
    const result = applyLewordPickExtras({ requestText: GUIDE_A, field: '방송' });
    expect(result).toEqual({ requestFilled: true, requestKeptUserText: false, categoryLabel: '방송' });
  });
});
