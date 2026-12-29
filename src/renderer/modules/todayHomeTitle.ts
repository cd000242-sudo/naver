// src/renderer/modules/todayHomeTitle.ts
// [2026-12-29 owner] "발행화면에서 손보기 하면 키워드에 제목을 선택한 대로 들어가고, 그대로 제목 사용하기를 자동으로 체크하도록".
// The keyword box then holds a sentence nobody searches for, so the real search word is kept beside it: the research, the
// hashtags and the exposure record go by that word, the article by the title.
// The box and its two check boxes stay the person's: an edit, another topic or an unchecked box is followed.

/** The semi-auto box and the full-auto one mean the same thing, so both follow the title. */
const TODAY_HOME_AS_TITLE = ['keyword-as-title', 'fullauto-keyword-as-title'] as const;
const TODAY_HOME_AT_FRONT = ['keyword-title-prefix', 'fullauto-keyword-title-prefix'] as const;
/** The title block of the guide, as todayHomeRequest writes it. */
const TODAY_HOME_TITLE_BLOCK = /\[제목\]\n[^\n]*\n- 이 제목으로 씁니다\n*/;

interface TodayHomeTitled { readonly title: string; readonly first: string; readonly word: string; readonly on: boolean }
let todayHomeTitled: TodayHomeTitled | null = null;
let todayHomeWriting = false;

const todayHomeInput = (id: string): HTMLInputElement | null => document.getElementById(id) as HTMLInputElement | null;
const todayHomeSquash = (text: string): string => text.replace(/\s+/g, '').toLowerCase();

/** Our own change to a box: the listeners below are for what the person does. */
function todayHomeQuietly(change: () => void): void {
  todayHomeWriting = true;
  try { change(); } finally { todayHomeWriting = false; }
}
function todayHomeCheck(ids: readonly string[], on: boolean): void {
  todayHomeQuietly(() => {
    for (const id of ids) {
      const box = todayHomeInput(id);
      if (box && box.checked !== on) { box.checked = on; box.dispatchEvent(new Event('change', { bubbles: true })); }
    }
  });
}
function todayHomePutKeyword(text: string): void {
  const field = todayHomeInput('unified-keywords');
  if (!field || field.value === text) return;
  todayHomeQuietly(() => { field.value = text; field.dispatchEvent(new Event('input', { bubbles: true })); });
}

/** Keeps the guide in the request box on the same title. '' takes the title block out. */
function todayHomePutTitleBlock(title: string): void {
  const area = document.getElementById('unified-extra-request') as HTMLTextAreaElement | null;
  if (!area) return;
  const block = title ? `[제목]\n${title}\n- 이 제목으로 씁니다\n\n` : '';
  const old = area.value;
  const next = TODAY_HOME_TITLE_BLOCK.test(old)
    ? old.replace(TODAY_HOME_TITLE_BLOCK, () => block)
    : old.replace(/^\[소재\]\n/m, (head) => block + head);
  if (next === old) return;
  area.value = next;
  area.dispatchEvent(new Event('input', { bubbles: true }));
}

/** Is an edited text still about the same thing? Two words of the picked title, or its only one. The last letter may be a particle. */
function todayHomeSameTopic(text: string, titled: TodayHomeTitled): boolean {
  const stems = (from: string): string[] => (from.match(/[0-9a-zA-Z가-힣]{2,}/g) ?? []).map((word) => (word.length > 2 ? word.slice(0, -1) : word));
  const known = [...new Set([...stems(titled.first), ...stems(titled.word)])];
  const body = todayHomeSquash(text);
  return known.filter((stem) => body.includes(todayHomeSquash(stem))).length >= Math.min(2, known.length);
}

/** What people search for, when `typed` is a title this module put in the keyword box. '' = it is an ordinary keyword. */
export function todayHomeSearchWord(typed: string): string {
  const titled = todayHomeTitled;
  return titled?.on && todayHomeSquash(typed) === todayHomeSquash(titled.title) ? titled.word : '';
}

/** The word the exposure record goes by, when the box holds a title or a shop product's name. '' = its first keyword does. */
export function todayHomeTrackedWord(typed: string): string {
  const { keywordOriginText, keywordOriginValue } = todayHomeInput('unified-keywords')?.dataset ?? {};
  return todayHomeSearchWord(typed) || (typed && typed === keywordOriginText && keywordOriginValue) || '';
}

/** Both words an article of ours may be reported under when it is up. */
export const todayHomeNames = (): string[] => (todayHomeTitled ? [todayHomeTitled.title, todayHomeTitled.word] : []);

/** Leaves the box alone, takes back only the check marks that came with the title. */
export function todayHomeForgetTitle(): void {
  const titled = todayHomeTitled;
  todayHomeTitled = null;
  if (titled?.on) todayHomeCheck(TODAY_HOME_AS_TITLE, false);
}

/** Ordinary fill: whatever an earlier article had switched on is off. */
export function todayHomeClearTitleOptions(): void {
  todayHomeTitled = null;
  todayHomeCheck([...TODAY_HOME_AS_TITLE, ...TODAY_HOME_AT_FRONT], false);
}

export function todayHomePutTitle(title: string, word: string): void {
  todayHomeClearTitleOptions();
  todayHomeTitled = { title, first: title, word, on: true };
  todayHomePutKeyword(title);
  todayHomeCheck(TODAY_HOME_AS_TITLE, true);
}

function todayHomeKeywordEdited(text: string): void {
  const titled = todayHomeTitled;
  if (!titled || todayHomeWriting) return;
  if (!titled.on) { if (text !== titled.word) todayHomeTitled = null; return; }
  if (text === titled.word || !todayHomeSameTopic(text, titled)) { todayHomeForgetTitle(); return; }
  todayHomeTitled = { ...titled, title: text };
  todayHomePutTitleBlock(text);
}

function todayHomeOptionChanged(id: string): void {
  const titled = todayHomeTitled;
  if (!titled || todayHomeWriting) return;
  const on = TODAY_HOME_AS_TITLE.some((own) => own === id) && todayHomeInput(id)?.checked === true;
  if (on === titled.on) return;
  todayHomeTitled = { ...titled, on };
  todayHomePutKeyword(on ? titled.title : titled.word);
  todayHomePutTitleBlock(on ? titled.title : '');
  todayHomeCheck(TODAY_HOME_AS_TITLE, on);
}

/** One listener on the document: the publish tab redraws parts of itself. */
export function initTodayHomeTitle(): void {
  if (document.documentElement.dataset.todayHomeTitleBound === '1') return;
  document.documentElement.dataset.todayHomeTitleBound = '1';
  document.addEventListener('input', (event) => {
    const field = event.target as HTMLInputElement;
    if (field?.id === 'unified-keywords') todayHomeKeywordEdited(field.value.trim());
  });
  document.addEventListener('change', (event) => {
    const id = (event.target as HTMLElement)?.id || '';
    if ([...TODAY_HOME_AS_TITLE, ...TODAY_HOME_AT_FRONT].some((own) => own === id)) todayHomeOptionChanged(id);
  });
}
