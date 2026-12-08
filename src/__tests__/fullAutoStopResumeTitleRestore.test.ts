// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readManualTitleOverrideForPublish } from '../renderer/modules/publishingHandlers';
import { fullAutoStopResumePickInputs, fullAutoStopResumeStart } from '../renderer/modules/fullAutoStopResume';
// [2026-12-08] The URL tab's "use this title" field is read on every mode since v2.11.431. The resume must put the saved
// title back on that field, otherwise (app restarted -> empty field) the title is lost and the cache key no longer matches.
describe('풀오토 이어 가기: 「원하는 제목으로 사용」 칸 복원', () => {
  const TITLE_FIELD = 'shopping-connect-manual-title';
  const urlOnScreen = 'https://news.example.com/a';
  const saved: Array<Record<string, unknown>> = [];
  const titleField = () => document.getElementById(TITLE_FIELD) as HTMLInputElement;

  /** The screen the publish button reads; `typed` is what sits in the title field when the resume is pressed. */
  const screen = (typed: string) => {
    document.body.innerHTML = `<input id="unified-content-mode" value="homefeed"><input id="unified-keywords"><input id="unified-title">
      <input id="${TITLE_FIELD}" value="${typed}">
      <div id="unified-url-fields-container"><input class="unified-url-input" value=""></div>
      <button id="full-auto-publish-btn"></button>`;
    const button = document.getElementById('full-auto-publish-btn') as HTMLButtonElement;
    button.addEventListener('click', () => button.setAttribute('disabled', ''));
  };
  const record = (manualTitleOverride: string) => ({
    kind: 'full-auto', id: 'run-title', ledger: [],
    resumeData: { urls: [urlOnScreen], keywords: '', title: '', manualTitleOverride, contentMode: 'homefeed', toneStyle: '', categoryName: '', affiliateLink: '' },
    article: { selectedTitle: '써 둔 글', headings: [{ title: '소제목' }], bodyPlain: '본문' },
  });

  beforeEach(() => {
    saved.length = 0;
    vi.stubGlobal('saveFullAutoContentRetryCache', (formData: Record<string, unknown>) => { saved.push(formData); });
    vi.stubGlobal('getUnifiedUrls', () => Array.from(document.querySelectorAll('.unified-url-input'))
      .map((field) => (field as HTMLInputElement).value.trim()).filter(Boolean));
    vi.stubGlobal('UnifiedDOMCache', { getGenerator: () => 'gemini', getToneStyle: () => 'friendly', getRealCategoryName: () => '생활' });
    vi.stubGlobal('isShoppingConnectModeActive', () => false);
    vi.stubGlobal('readManualTitleOverrideForPublish', readManualTitleOverrideForPublish);
    vi.stubGlobal('appendLog', () => undefined);
  });
  afterEach(() => {
    document.body.innerHTML = '';
    vi.unstubAllGlobals();
  });

  it('저장된 제목이 있으면 비어 있는 칸에 되돌린다', async () => {
    screen('');
    expect(await fullAutoStopResumeStart(record('내가 정한 제목 그대로'))).toBe(true);
    expect(titleField().value).toBe('내가 정한 제목 그대로');
  });

  it('저장된 제목이 있으면 칸에 남아 있던 다른 값 대신 저장된 제목을 쓴다', async () => {
    screen('다른 제목');
    await fullAutoStopResumeStart(record('내가 정한 제목 그대로'));
    expect(titleField().value).toBe('내가 정한 제목 그대로');
  });

  it('저장된 제목이 없으면 칸을 건드리지 않는다 (방금 친 값을 지우지 않는다)', async () => {
    screen('방금 친 제목');
    await fullAutoStopResumeStart(record(''));
    expect(titleField().value).toBe('방금 친 제목');
  });

  it('칸이 화면에 없어도 던지지 않고 이어 간다', async () => {
    screen('');
    titleField().remove();
    await expect(fullAutoStopResumeStart(record('내가 정한 제목 그대로'))).resolves.toBe(true);
  });

  it('앱을 껐다 켠 뒤(빈 칸)에도 캐시 키의 제목이 멈추기 전과 같다', async () => {
    screen('내가 정한 제목 그대로');
    (document.querySelector('.unified-url-input') as HTMLInputElement).value = urlOnScreen;
    const before = readManualTitleOverrideForPublish('homefeed', true);
    const stopped = fullAutoStopResumePickInputs({ urls: [urlOnScreen], contentMode: 'homefeed', manualTitleOverride: before });
    expect(before).toBe('내가 정한 제목 그대로');

    screen(''); // app restarted: the title field is empty again
    expect(await fullAutoStopResumeStart(record(stopped.manualTitleOverride))).toBe(true);
    expect(saved).toHaveLength(1);
    expect(saved[0].manualTitleOverride).toBe(before);
  });
});
