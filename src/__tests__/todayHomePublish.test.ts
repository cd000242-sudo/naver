// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { todayHomeFillPublishTab, todayHomeStartPublish } from '../renderer/modules/todayHomeApply.js';
import { initTodayHomeRun, todayHomeBlocked, TODAY_HOME_PUBLISHED_EVENT } from '../renderer/modules/todayHomeRun.js';
import { todayHomeFetchCategories, todayHomeLastCategory, todayHomeSavedCategories } from '../renderer/modules/todayHomeBlogCategories.js';
import { todayHomeOpenSheet } from '../renderer/modules/todayHomeSheet.js';
import { el, todayHomeMine as mine, todayHomeStage, todayHomeStoryOf as storyOf } from './todayHomeFixture';

/** [2026-12-28 사장님] "바로 발행하기 클릭하면 키워드 · 지시문 · 카테고리가 알아서 들어가고, 사용자는 본인 블로그 카테고리만 고르고 발행". */
const story = storyOf('a'), angle = story.angles[0];
const pick = (over = {}) => ({ story, angle, title: angle.titles[0], blogCategories: mine, blogCategory: '야구 이야기', imageEngine: 'collect-photos', publishMode: 'publish' as const, ...over });
const published = (keywords: string) => window.dispatchEvent(new CustomEvent(TODAY_HOME_PUBLISHED_EVENT, { detail: { keywords } }));
const settle = (ms = 0) => new Promise((resolve) => { setTimeout(resolve, ms); });

beforeEach(todayHomeStage);
initTodayHomeRun();

describe('발행 화면 채우기', () => {
  it('키워드 · 지시문 · 글 분야 · 내 카테고리 · 사진 · 올리는 방식이 한 번에 들어간다', async () => {
    const applied = await todayHomeFillPublishTab(pick());
    expect(applied).toEqual({ keyword: angle.keyword, field: '스포츠', blogCategory: true, image: true });
    await settle(120);
    expect(el('unified-content-mode').value).toBe('homefeed');
    expect(el<HTMLSelectElement>('unified-article-type').value).toBe('sports');
    expect(el<HTMLTextAreaElement>('unified-extra-request').value).toContain(`[제목]\n${angle.titles[0]}\n- 이 제목으로 씁니다`);
    const blog = el<HTMLSelectElement>('real-blog-category-select');
    expect([blog.value, blog.selectedOptions[0].dataset.realBlogCategoryId]).toEqual(['야구 이야기', '7']);
    expect(el<HTMLSelectElement>('image-source-select').value).toBe('collect-photos');
    expect(el('unified-publish-mode').value).toBe('publish');
    // [2026-12-29 사장님] "기본적으로 반자동발행으로": the screen used to be left on full-auto after every topic picked here.
    expect((window as any).syncPublishMode).toHaveBeenLastCalledWith('semi-auto');
    expect((window as any).syncPublishMode).not.toHaveBeenCalledWith('full-auto');
    expect(el('unified-keywords').dataset).toMatchObject({ keywordOrigin: 'leword', keywordOriginValue: angle.keyword });
  });
  it('전에 쓰던 주소 · 쇼핑 링크 · 키워드를 제목으로 같은 것이 새 글을 바꾸지 못한다', async () => {
    document.querySelector<HTMLInputElement>('.unified-url-input')!.value = 'https://n.news.naver.com/1';
    el('shopping-connect-affiliate-link').value = 'https://naver.me/x';
    el('fullauto-keyword-as-title').checked = true;
    await todayHomeFillPublishTab(pick());
    expect([document.querySelector<HTMLInputElement>('.unified-url-input')!.value, el('shopping-connect-affiliate-link').value, el('fullauto-keyword-as-title').checked]).toEqual(['', '', false]);
  });
  it('"이미지 없이"가 켜져 있어도 사진을 고르면 사진이 들어간다', async () => {
    localStorage.setItem('textOnlyPublish', 'true');
    localStorage.setItem('headingImageMode', 'none');
    await todayHomeFillPublishTab(pick({ imageEngine: 'flow' }));
    expect([localStorage.getItem('textOnlyPublish'), localStorage.getItem('headingImageMode'), el('unified-skip-images').checked]).toEqual(['false', 'all', false]);
    expect(el<HTMLSelectElement>('image-source-select').value).toBe('flow');
  });
  it('적어 둔 부탁은 남고, 다음 글감을 고르면 앞 글감의 지시문만 바뀐다', async () => {
    el<HTMLTextAreaElement>('unified-extra-request').value = '존댓말로 써 주세요';
    await todayHomeFillPublishTab(pick());
    const next = story.angles[1];
    await todayHomeFillPublishTab(pick({ angle: next, title: next.titles[0] }));
    const text = el<HTMLTextAreaElement>('unified-extra-request').value;
    expect(text.startsWith('존댓말로 써 주세요\n\n[제목]\n구본혁 트레이드는 없다')).toBe(true);
    expect(text).not.toContain('50억 박동원');
    expect(text.match(/존댓말로/g)).toHaveLength(1);
  });
  it('앞 글 때문에 골라 둔 글 분야도 이번 글감의 분야로 바뀐다', async () => {
    const select = el<HTMLSelectElement>('unified-article-type');
    el('unified-content-mode').value = 'homefeed';
    select.value = 'health';
    select.setAttribute('data-user-selected', 'true');
    await todayHomeFillPublishTab(pick());
    expect([select.value, el<HTMLElement>('selected-category-name').textContent]).toEqual(['sports', '스포츠']);
    await todayHomeFillPublishTab(pick({ story: storyOf('b', { field: '' }) }));
    expect([select.value, el<HTMLElement>('selected-category-text').textContent]).toEqual(['', '카테고리 선택하기']);
  });
  it('다른 글을 발행 중이거나 다중계정 화면이면 까닭을 말하고, 버튼이 잠겨 있으면 시작하지 않는다', () => {
    expect(todayHomeBlocked()).toBe('');
    el<HTMLElement>('unified-stop-btn').style.display = 'flex';
    expect(todayHomeBlocked()).toContain('다른 글을 발행하고');
    el<HTMLElement>('unified-stop-btn').style.display = 'none';
    (window as any).getAccountMode = () => 'multi';
    expect(todayHomeBlocked()).toContain('다중계정');
    expect(todayHomeStartPublish()).toBe(true);
    expect(todayHomeStartPublish()).toBe(false);
  });
});

describe('내 블로그 카테고리', () => {
  it('한 번 읽은 목록은 기억하고, 못 읽었다고 지우지 않는다', async () => {
    expect(await todayHomeFetchCategories('someone')).toEqual(mine);
    (window as any).api.fetchBlogCategories = async () => ({ success: false, message: 'x' });
    expect(await todayHomeFetchCategories('someone')).toEqual([]);
    expect(todayHomeSavedCategories('someone')).toEqual(mine);
    expect(todayHomeSavedCategories('other')).toEqual([]);
  });
});

describe('발행 창', () => {
  const root = () => el<HTMLDialogElement>('today-home-sheet');
  const press = (act: string) => root().querySelector<HTMLElement>(`[data-act="${act}"]`)!.click();
  const choose = (id: string, value: string) => { const select = el<HTMLSelectElement>(id); select.value = value; select.dispatchEvent(new Event('change', { bubbles: true })); };
  const check = (name: string, value: string) => { const radio = root().querySelector<HTMLInputElement>(`input[name="${name}"][value="${value}"]`)!; radio.checked = true; radio.dispatchEvent(new Event('change', { bubbles: true })); };
  it('카테고리만 고르면 발행이 시작되고, 다음에 같은 분야를 열면 그 카테고리가 골라져 있다', async () => {
    const done = vi.fn();
    todayHomeOpenSheet(story, angle, done);
    await settle();
    expect(root().open).toBe(true);
    press('publish');
    expect(el<HTMLElement>('today-home-problem').textContent).toBe('내 블로그 카테고리를 골라 주세요.');
    expect((el('full-auto-publish-btn') as unknown as HTMLButtonElement).disabled).toBe(false);
    choose('today-home-blog-category', '야구 이야기');
    press('publish');
    await settle(400);
    expect(root().open).toBe(false);
    expect((el('full-auto-publish-btn') as unknown as HTMLButtonElement).disabled).toBe(true);
    // The button was pressed. The angle counts as used only when its article is up.
    expect(done).not.toHaveBeenCalled();
    published('다른 글의 키워드');
    expect(done).not.toHaveBeenCalled();
    published(angle.keyword);
    expect(done).toHaveBeenCalledTimes(1);
    expect(todayHomeLastCategory('someone', story.group)).toBe('야구 이야기');
    todayHomeOpenSheet(story, angle, done);
    await settle();
    expect(el<HTMLSelectElement>('today-home-blog-category').value).toBe('야구 이야기');
  });
  it('AI 를 고르면 그림 엔진 목록이 나오고, 수집과 폴더는 그 목록에 없다', async () => {
    todayHomeOpenSheet(story, angle, vi.fn());
    await settle();
    expect(Array.from(el<HTMLSelectElement>('today-home-engine').options, (option) => option.value)).toEqual(['codex-image', 'flow']);
    check('today-home-image', 'collect');
    await settle();
    expect(el<HTMLElement>('today-home-engine-row').hidden).toBe(true);
    check('today-home-image', 'ai');
    choose('today-home-engine', 'flow');
    check('today-home-mode', 'draft');
    choose('today-home-blog-category', '일상');
    press('fill');
    await settle(400);
    expect([el<HTMLSelectElement>('image-source-select').value, el('unified-publish-mode').value]).toEqual(['flow', 'draft']);
    // The boxes that were filled are on the screen, and the flow this person starts with is not stored over.
    expect([el('content-generation-tabs').style.display, localStorage.getItem('bln.publishFlow')]).toEqual(['', null]);
    expect((el('full-auto-publish-btn') as unknown as HTMLButtonElement).disabled).toBe(false);
  });
  it('그림 엔진을 직접 고른 적이 없으면 사진 수집이 먼저고, 직접 골랐으면 그 엔진이 먼저다', async () => {
    const collect = () => root().querySelector<HTMLInputElement>('input[name="today-home-image"][value="collect"]')!.checked;
    todayHomeOpenSheet(story, angle, vi.fn());
    expect(collect()).toBe(true);
    press('close');
    localStorage.setItem('imageEnginePickedV1', 'codex-image');
    todayHomeOpenSheet(story, angle, vi.fn());
    expect([collect(), el<HTMLSelectElement>('today-home-engine').value]).toEqual([false, 'codex-image']);
  });
  it('저작권 안내는 이 창이 비켜난 뒤에 나오고, 거절하면 아무것도 시작하지 않고 창으로 돌아온다', async () => {
    let openAtNotice: boolean | null = null;
    (window as any).api.getConfig = async () => { openAtNotice = root().open; return { savedNaverId: 'someone' }; };
    todayHomeOpenSheet(story, angle, vi.fn());
    await settle();
    choose('today-home-blog-category', '일상');
    press('publish');
    await settle(20);
    expect(openAtNotice).toBe(false);
    const refuse = Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find((button) => /취소|동의하지|닫기/.test(button.textContent || '') && !root().contains(button));
    expect(refuse).toBeTruthy();
    refuse!.click();
    await settle(20);
    expect([root().open, el('unified-keywords').value]).toEqual([true, '']);
  });
  it('카테고리를 못 불러오면 막지 않고 어디에 올라가는지 말한다', async () => {
    (window as any).api.fetchBlogCategories = async () => { throw new Error('offline'); };
    todayHomeOpenSheet(story, angle, vi.fn());
    await settle();
    expect(root().textContent).toContain('기본 카테고리에 올라갑니다');
    press('publish');
    await settle(400);
    expect((el('full-auto-publish-btn') as unknown as HTMLButtonElement).disabled).toBe(true);
  });
  it('네이버 아이디가 없으면 로그인 관리로 보낸다', async () => {
    (window as any).api.getConfig = async () => ({});
    const opened = vi.fn();
    el('open-login-manage').addEventListener('click', opened);
    todayHomeOpenSheet(story, angle, vi.fn());
    await settle();
    press('publish');
    expect(el<HTMLElement>('today-home-problem').textContent).toContain('네이버 아이디');
    press('login');
    expect(opened).toHaveBeenCalled();
  });
});
