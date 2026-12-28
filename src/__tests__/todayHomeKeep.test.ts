// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { todayHomeFillPublishTab } from '../renderer/modules/todayHomeApply.js';
import { todayHomeRestoreImages } from '../renderer/modules/todayHomeImages.js';
import { initTodayHomeRun, TODAY_HOME_PUBLISHED_EVENT } from '../renderer/modules/todayHomeRun.js';
import { todayHomeOpenSheet } from '../renderer/modules/todayHomeSheet.js';
import { el, todayHomeMine as mine, todayHomeStage, todayHomeStoryOf as storyOf } from './todayHomeFixture';

/** [2026-12-28] 「오늘의 홈판」 이 발행 화면을 쓰면서 앞 글과 저장해 둔 설정을 망가뜨리지 않는다. */
const story = storyOf('a'), angle = story.angles[0];
const pick = (over = {}) => ({ story, angle, title: angle.titles[0], blogCategories: mine, blogCategory: '야구 이야기', imageEngine: 'collect-photos', publishMode: 'publish' as const, ...over });
const published = (keywords: string) => window.dispatchEvent(new CustomEvent(TODAY_HOME_PUBLISHED_EVENT, { detail: { keywords } }));
const settle = (ms = 0) => new Promise((resolve) => { setTimeout(resolve, ms); });

beforeEach(todayHomeStage);
initTodayHomeRun();

describe('앞 글 지키기', () => {
  const root = () => el<HTMLDialogElement>('today-home-sheet');
  const press = (act: string) => root().querySelector<HTMLElement>(`[data-act="${act}"]`)!.click();
  const open = async () => {
    todayHomeOpenSheet(story, angle, vi.fn());
    await settle();
    const select = el<HTMLSelectElement>('today-home-blog-category');
    select.value = '야구 이야기';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const touched = () => [el('unified-keywords').value, el<HTMLSelectElement>('real-blog-category-select').value, el('unified-publish-mode').value, localStorage.getItem('globalImageSource')];

  it.each(['publish', 'fill'])('쓰던 글이 있으면 먼저 묻고, 취소하면 발행 화면을 하나도 바꾸지 않는다 (%s)', async (act) => {
    localStorage.setItem('globalImageSource', 'flow');
    (window as any).currentStructuredContent = { selectedTitle: '확장에서 받은 임시저장 원고', bodyPlain: '본문', headings: [] };
    window.confirm = vi.fn(() => false);
    await open();
    press(act);
    await settle(400);
    expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining('확장에서 받은 임시저장 원고'));
    expect(touched()).toEqual(['', '', 'schedule', 'flow']);
    expect([root().open, (el('full-auto-publish-btn') as unknown as HTMLButtonElement).disabled]).toEqual([true, false]);
    expect((window as any).currentStructuredContent.selectedTitle).toBe('확장에서 받은 임시저장 원고');
  });
  it('지우기로 하면 앞 글 · 메모가 비워지고 새 글감이 들어간다', async () => {
    el('unified-personal-experience').value = '지난주에 엔진오일을 갈았다';
    el('unified-generated-content').value = '앞 글의 본문';
    await open();
    press('publish');
    await settle(400);
    expect(window.confirm).toHaveBeenCalledTimes(1);
    expect((window as any).resetAllFields).toHaveBeenCalledTimes(1);
    expect([el('unified-personal-experience').value, el('unified-generated-content').value, el('unified-keywords').value]).toEqual(['', '', angle.keyword]);
  });
  it('남은 것이 없으면 묻지 않는다', async () => {
    await open();
    press('publish');
    await settle(400);
    expect(window.confirm).not.toHaveBeenCalled();
    expect((window as any).resetAllFields).not.toHaveBeenCalled();
  });
  it.each([
    ['발행 중', () => { el<HTMLElement>('unified-stop-btn').style.display = 'flex'; }],
    ['연속발행이 다음 글을 기다리는 중', () => { (window as any).isContinuousMode = true; }],
  ])('%s 이면 손보기도 막는다', async (_name, begin) => {
    begin();
    await open();
    press('fill');
    await settle(20);
    expect(el<HTMLElement>('today-home-problem').textContent).toContain('다른 글을 발행하고');
    expect(touched()).toEqual(['', '', 'schedule', null]);
  });
  it('글이 막 올라간 뒤 몇 초는 기다리게 한다 — 그때 화면이 저절로 비워진다', async () => {
    await open();
    published('방금 올라간 글');
    press('publish');
    expect(el<HTMLElement>('today-home-problem').textContent).toContain('다른 글을 발행하고');
    expect(touched()).toEqual(['', '', 'schedule', null]);
  });
  it('고쳐 둔 앞 글감의 지시문이나 붙여 넣은 다른 지시문은 따라오지 않고, 내가 쓴 부탁만 남는다', async () => {
    const box = el<HTMLTextAreaElement>('unified-extra-request');
    box.value = '존댓말로 써 주세요';
    await todayHomeFillPublishTab(pick());
    box.value += ' 조금 고침';
    const next = story.angles[1];
    await todayHomeFillPublishTab(pick({ angle: next, title: '' }));
    expect(box.value.startsWith('존댓말로 써 주세요\n\n[소재]')).toBe(true);
    expect(box.value).not.toContain('[제목]');
    box.value = '[제목]\n다른 글의 제목\n\n[소재]\n다른 소재';
    await todayHomeFillPublishTab(pick({ angle: next, title: '' }));
    expect(box.value.startsWith('[소재]')).toBe(true);
    expect(box.value).not.toContain('다른 글의 제목');
  });
});

describe('사진 선택은 이번 글에만', () => {
  const stored = () => ['globalImageSource', 'fullAutoImageSource', 'imageEnginePickedV1', 'headingImageMode', 'textOnlyPublish'].map((key) => localStorage.getItem(key));
  const mineBefore = () => {
    localStorage.setItem('globalImageSource', 'flow');
    localStorage.setItem('fullAutoImageSource', 'flow');
    localStorage.setItem('headingImageMode', 'none');
    localStorage.setItem('textOnlyPublish', 'true');
    el<HTMLSelectElement>('image-source-select').value = 'flow';
    el('unified-skip-images').checked = true;
  };
  it('글이 올라가면 저장해 둔 엔진 · 글만 발행 설정이 그대로 돌아온다', async () => {
    mineBefore();
    await todayHomeFillPublishTab(pick());
    expect(stored()).toEqual(['collect-photos', 'collect-photos', 'collect-photos', 'all', 'false']);
    await todayHomeFillPublishTab(pick({ imageEngine: 'codex-image' }));
    published('무엇이든');
    expect(stored()).toEqual(['flow', 'flow', null, 'none', 'true']);
    expect([el<HTMLSelectElement>('image-source-select').value, el('unified-skip-images').checked]).toEqual(['flow', true]);
  });
  it('그 사이에 직접 바꾼 엔진은 건드리지 않는다', async () => {
    mineBefore();
    await todayHomeFillPublishTab(pick());
    localStorage.setItem('globalImageSource', 'codex-image');
    todayHomeRestoreImages();
    expect(localStorage.getItem('globalImageSource')).toBe('codex-image');
    expect(localStorage.getItem('todayHome.imageBefore')).toBeNull();
  });
  it('쇼핑커넥트 이미지 설정은 바꾸지 않고, 창은 지난번에 고른 방식으로 열린다', async () => {
    localStorage.setItem('scSubImageMode', 'collected');
    todayHomeOpenSheet(story, angle, vi.fn());
    await settle();
    const root = el<HTMLDialogElement>('today-home-sheet');
    const radio = root.querySelector<HTMLInputElement>('input[name="today-home-image"][value="ai"]')!;
    radio.checked = true;
    radio.dispatchEvent(new Event('change', { bubbles: true }));
    root.querySelector<HTMLElement>('[data-act="fill"]')!.click();
    await settle(400);
    expect([localStorage.getItem('scSubImageMode'), localStorage.getItem('todayHome.lastImage')]).toEqual(['collected', 'codex-image']);
    todayHomeOpenSheet(story, angle, vi.fn());
    expect(root.querySelector<HTMLInputElement>('input[name="today-home-image"][value="ai"]')!.checked).toBe(true);
  });
});

describe('카테고리가 바뀐 블로그', () => {
  it('기억해 둔 목록을 먼저 보여 주고, 블로그에서 없어진 카테고리는 다시 고르게 한다', async () => {
    (window as any).api.getConfig = async () => ({ savedNaverId: 'renamed' });
    localStorage.setItem('todayHome.blogCategories', JSON.stringify({ renamed: [{ id: '7', name: '옛 이름' }] }));
    localStorage.setItem('todayHome.lastBlogCategory', JSON.stringify({ [`renamed|${story.group}`]: '옛 이름' }));
    let answer: (value: unknown) => void = () => undefined;
    (window as any).api.fetchBlogCategories = () => new Promise((resolve) => { answer = resolve; });
    todayHomeOpenSheet(story, angle, vi.fn());
    await settle(5);
    expect(el<HTMLSelectElement>('today-home-blog-category').value).toBe('옛 이름');
    answer({ success: true, categories: [{ id: '7', name: '새 이름' }] });
    await settle(5);
    expect(el<HTMLSelectElement>('today-home-blog-category').value).toBe('');
    expect(el<HTMLElement>('today-home-sheet').textContent).toContain('「옛 이름」 카테고리가 블로그에 없습니다');
  });
});
