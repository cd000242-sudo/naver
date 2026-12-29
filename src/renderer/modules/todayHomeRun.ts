// src/renderer/modules/todayHomeRun.ts
// [2026-12-28] What 「오늘의 홈판」 has to know about the publish tab before it writes there: is a run using it, is an
// unfinished article on it. A run reads the category and the publish mode when the article is done, not when it starts, so
// filling the tab during a run would send that article to the wrong place.
import { getActivePipelineRun } from '../utils/pipelineRunCoordinator.js';
import { clearPickedPlaces, readPickedPlaces } from './placePicker.js';
import { todayHomeRestoreImages } from './todayHomeImages.js';
import { initTodayHomeTitle, todayHomeForgetTitle, todayHomeNames } from './todayHomeTitle.js';

// Bundle-scope name of publishingHandlers: it is not on window, so it is declared and called directly.
declare function clearPublishContentRetryCache(): void;

/** Sent by the one function every publish goes through (renderer.ts executeUnifiedAutomation) when the article is up. */
export const TODAY_HOME_PUBLISHED_EVENT = 'bln:post-published';
/** The publish tab empties itself three seconds after an article is up. Filling it sooner would be wiped. */
const TODAY_HOME_AFTER_PUBLISH_MS = 4000;
const TODAY_HOME_ARTICLE_BOXES = ['unified-generated-content', 'unified-manual-content', 'unified-body'] as const;
const TODAY_HOME_MEMO_BOXES = ['unified-hook-sentence', 'unified-personal-experience'] as const;

let todayHomePublishedAt = 0;
let todayHomeWaiting: { readonly keyword: string; readonly done: () => void } | null = null;

const todayHomeBox = (id: string): HTMLInputElement | null => document.getElementById(id) as HTMLInputElement | null;
const todayHomeText = (id: string): string => (todayHomeBox(id)?.value || '').trim();

/** Why the publish tab may not be touched now, in words for the screen. '' = it may. */
export function todayHomeBusy(): string {
  const running = todayHomeBox('unified-stop-btn')?.style.display === 'flex'
    || (window as any).isContinuousMode === true || !!getActivePipelineRun() || Date.now() - todayHomePublishedAt < TODAY_HOME_AFTER_PUBLISH_MS;
  return running ? '지금 다른 글을 발행하고 있습니다. 끝난 뒤에 눌러 주세요.' : '';
}

/** Why the publish run cannot start now. '' = it can. */
export function todayHomeBlocked(): string {
  const busy = todayHomeBusy();
  if (busy) return busy;
  if (String((window as any).getAccountMode?.() || 'single') !== 'single') return '지금 다중계정 화면입니다. 글 발행하기에서 1개 계정으로 바꾼 뒤 눌러 주세요.';
  return '';
}

/** What an earlier article left on the publish tab. It would be published with this topic's category, or mixed into it. */
export function todayHomeLeftovers(): string[] {
  const made = (window as any).currentStructuredContent;
  const generated = !!made && (String(made.bodyPlain || made.content || '').trim() !== '' || (Array.isArray(made.headings) && made.headings.length > 0));
  const found: string[] = [];
  if (generated || TODAY_HOME_ARTICLE_BOXES.some((id) => todayHomeText(id) !== '')) {
    const title = String((generated && (made.selectedTitle || made.title)) || todayHomeText('unified-generated-title') || todayHomeText('unified-manual-title') || '제목 없음').trim();
    found.push(`쓰던 글 「${title.length > 30 ? `${title.slice(0, 30)}…` : title}」`);
  }
  if (TODAY_HOME_MEMO_BOXES.some((id) => todayHomeText(id) !== '')) found.push('직접 적어 둔 메모');
  const places = readPickedPlaces().length;
  if (places > 0) found.push(`골라 둔 장소 ${places}곳`);
  return found;
}

/** Asks once. False = everything on the publish tab stays as it is. */
export function todayHomeAskLeftovers(): boolean {
  const found = todayHomeLeftovers();
  if (found.length === 0) return true;
  if (!confirm(`발행 화면에 앞 글의 것이 남아 있습니다.\n\n${found.map((item) => `· ${item}`).join('\n')}\n\n모두 지우고 이 글감으로 새로 쓸까요?\n[취소]를 누르면 그대로 둡니다.`)) return false;
  (window as any).resetAllFields?.();
  // The same two copies the publish button drops when the person agrees to throw the article away.
  (window as any).clearFullAutoContentRetryCache?.();
  if (typeof clearPublishContentRetryCache === 'function') clearPublishContentRetryCache();
  for (const id of [...TODAY_HOME_ARTICLE_BOXES, ...TODAY_HOME_MEMO_BOXES]) {
    const box = todayHomeBox(id);
    if (box?.value) { box.value = ''; box.dispatchEvent(new Event('input', { bubbles: true })); }
  }
  clearPickedPlaces();
  return true;
}

/** `done` runs when the article about this keyword is really up, not when the button is pressed. */
export function todayHomeWhenPublished(keyword: string, done: () => void): void {
  todayHomeWaiting = { keyword: keyword.trim(), done };
}

export function initTodayHomeRun(): void {
  // The app was closed before the article was up: the person's own picture settings come back now.
  todayHomeRestoreImages();
  initTodayHomeTitle();
  window.addEventListener(TODAY_HOME_PUBLISHED_EVENT, (event) => {
    todayHomePublishedAt = Date.now();
    todayHomeRestoreImages();
    // A semi-auto publish names no keyword, but the box it was written from still holds it.
    const said = String((event as CustomEvent).detail?.keywords ?? todayHomeText('unified-keywords')).trim();
    const waiting = todayHomeWaiting;
    const ours = !!waiting && (said === waiting.keyword || (waiting.keyword === todayHomeNames()[0] && todayHomeNames().includes(said)));
    // The check marks belong to this one article.
    todayHomeForgetTitle();
    if (!waiting || !ours) return;
    todayHomeWaiting = null;
    waiting.done();
  });
}
