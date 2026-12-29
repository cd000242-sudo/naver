// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { initTodayHomeBoard } from '../renderer/modules/todayHomeBoard.js';
import { initTodayHomeRun, TODAY_HOME_PUBLISHED_EVENT } from '../renderer/modules/todayHomeRun.js';
import { todayHomeUsed } from '../renderer/modules/todayHomeData.js';
import type { LewordShelfItem } from '../analytics/lewordShelf.js';
import { applyLewordPickExtras } from '../renderer/modules/lewordPickApply.js';
import { todayHomeTrackedWord } from '../renderer/modules/todayHomeTitle.js';
import { buildRendererContentPolicyContext } from '../renderer/utils/contentPolicyContext.js';
import { el, TODAY_HOME_HTML, todayHomeStage, todayHomeStoryOf as storyOf } from './todayHomeFixture';

/** [2026-12-29 사장님] "카테고리는 서랍형으로 좌측에 깔끔하게 … 제휴랑 네이버 추천 황금키워드도", "바로 링크 발급해서 바로 준비되도록". */
const word = (keyword: string, over: Partial<LewordShelfItem> = {}): LewordShelfItem => ({ keyword, volume: 5000, docs: 900, rank: 2, proof: '', ...over });
const wordShelf = { builtAt: '2026-12-29T05:00:00Z', groups: [
  { name: '스포츠', items: Array.from({ length: 14 }, (_, i) => word(`운동 ${i}`, { rank: i === 9 ? 0 : 2, proof: i === 9 ? '하루 30명 오는 블로그가 글을 쓴 그날 첫 화면에 올렸습니다.' : '' })) },
  { name: '건강·의학', items: [word('수면 자세'), word('<img src=x>')] }] };
const juice = { name: '더반한 양배추즙 100ml', price: 19900, reviews: 0, image: '', shop: 'coupang' as const };
const goodsShelf = { builtAt: '2026-12-29T05:00:00Z', groups: [
  { name: '가전디지털', items: [word('가습기 추천', { product: { name: '한일 가습기 3L', price: 49000, reviews: 210, image: 'https://shopping-phinf.pstatic.net/a.jpg', shop: '' } })] },
  { name: '쿠팡 인기 상품', items: [word('양배추즙', { volume: 40, docs: 0, product: juice })] }] };

const settle = (ms = 0) => new Promise((resolve) => { setTimeout(resolve, ms); });
const list = () => el<HTMLElement>('today-home-list');
const link = () => el<HTMLDialogElement>('today-home-link');
const press = async (selector: string, root: ParentNode = document) => { root.querySelector<HTMLElement>(selector)!.click(); await settle(); };
let copied: (found: unknown) => void;
const api = () => (window as any).api;
const publishedAs = async (keywords?: string) => { window.dispatchEvent(new CustomEvent(TODAY_HOME_PUBLISHED_EVENT, { detail: { keywords } })); await settle(); };
initTodayHomeRun();

beforeEach(async () => {
  todayHomeStage();
  document.body.insertAdjacentHTML('beforeend', TODAY_HOME_HTML);
  Object.assign(api(), {
    getHomefeedToday: vi.fn(async () => ({ success: true, board: { generatedAt: '2026-12-29T05:00:00Z', stories: [storyOf('a'), storyOf('b', { group: '건강' })] } })),
    getLewordShelf: vi.fn(async (kind: string) => ({ success: true, shelf: kind === 'words' ? wordShelf : goodsShelf })),
    openExternalUrl: vi.fn(async () => ({ success: true })),
    openAffiliateIssue: vi.fn(async () => ({ success: true, first: false })),
    waitAffiliateLink: vi.fn(() => new Promise((resolve) => { copied = resolve; })),
    takeAffiliateLink: vi.fn(async () => ({})),
    stopAffiliateWait: vi.fn(async () => undefined),
  });
  initTodayHomeBoard();
  await settle();
  await press('[data-drawer="feed"]');
});

describe('왼쪽 서랍 세 개', () => {
  it('하나만 열려 있고, 누른 서랍의 분야만 보이며, 자료는 처음 열 때 한 번 받는다', async () => {
    const open = () => [...document.querySelectorAll<HTMLElement>('[data-drawer][aria-expanded="true"]')].map((head) => head.dataset.drawer);
    const groups = () => [...document.querySelectorAll<HTMLElement>('.today-home-tab')].map((tab) => tab.dataset.group);
    expect([open(), groups(), document.querySelectorAll('[data-drawer]').length]).toEqual([['feed'], ['전체', '스포츠·게임', '건강'], 3]);
    const before = api().getLewordShelf.mock.calls.length;
    await press('[data-drawer="words"]');
    expect([open(), groups(), el<HTMLElement>('today-home-title').textContent]).toEqual([['words'], ['전체', '스포츠', '건강·의학'], '네이버 추천 황금키워드']);
    expect(list().querySelectorAll('.today-home-row')).toHaveLength(12);
    await press('[data-group="건강·의학"]');
    expect(list().querySelectorAll('.today-home-row')).toHaveLength(2);
    await press('[data-drawer="feed"]'); await press('[data-drawer="words"]');
    // Each drawer remembers the category it was left on.
    expect(document.querySelector('.today-home-tab[aria-pressed="true"]')?.getAttribute('data-group')).toBe('건강·의학');
    expect(api().getLewordShelf.mock.calls.length - before).toBeLessThanOrEqual(1);
    await press('[data-group="전체"]');
  });
  it('작은 블로그가 오른 말이 맨 앞이고, 점수 · 확률은 없으며, 받은 글자는 그대로 태그가 되지 않는다', async () => {
    await press('[data-drawer="words"]');
    expect(list().querySelector('.today-home-row strong')?.textContent).toBe('운동 9');
    await press('.today-home-more');
    expect(list().querySelectorAll('.today-home-row')).toHaveLength(16);
    expect(list().querySelector('img')).toBeNull();
    expect(list().textContent).not.toMatch(/확률|점수|%/);
  });
  it('「LEWORD 열기」와 「다시 불러오기」는 열린 서랍을 따른다', async () => {
    await press('[data-drawer="goods"]');
    await press('#today-home-leword');
    expect(api().openExternalUrl).toHaveBeenLastCalledWith('https://www.leaderspro.kr/leword?tab=affiliate');
    await press('#today-home-reload');
    expect(api().getLewordShelf).toHaveBeenLastCalledWith('goods', true);
    api().getLewordShelf.mockResolvedValueOnce({ success: false, message: '키워드를 받지 못했습니다.' });
    await press('#today-home-reload');
    expect(el<HTMLElement>('today-home-when').textContent).toMatch(/^키워드를 받지 못했습니다\. 아래는 12월 29일/);
    expect(list().querySelectorAll('.today-home-row')).toHaveLength(2);
  });
});

describe('추천 황금키워드로 글쓰기', () => {
  it('검색 노출 모드로 키워드와 글 분야만 채우고, 반자동으로 두며, 발행하면 쓴 키워드로 간다', async () => {
    el('unified-content-mode').value = 'affiliate';
    await press('[data-drawer="words"]');
    await press('[data-word="운동 9"]'); await settle(420);
    expect([el('unified-content-mode').value, el('unified-keywords').value, el<HTMLSelectElement>('unified-article-type').value]).toEqual(['seo', '운동 9', 'sports']);
    expect(el('keyword-as-title').checked).toBe(false);
    expect((window as any).syncPublishMode).toHaveBeenLastCalledWith('semi-auto');
    expect(el<HTMLButtonElement>('full-auto-publish-btn').disabled).toBe(false);
    await publishedAs();
    expect(todayHomeUsed().has('words|운동 9')).toBe(true);
    expect(list().querySelector('.today-home-row strong')?.textContent).not.toBe('운동 9');
  });
  it('직접 적어 둔 요청은 그대로 두고, 다음에 LEWORD 에서 다른 글감을 골라도 지워지지 않는다', async () => {
    const request = el<HTMLTextAreaElement>('unified-extra-request');
    request.value = '존댓말로 써 주세요';
    await press('[data-drawer="words"]');
    await press('[data-word="운동 9"]'); await settle(420);
    expect(request.value).toBe('존댓말로 써 주세요');
    applyLewordPickExtras({ requestText: '', field: '' });
    expect(request.value).toBe('존댓말로 써 주세요');
  });
  it('다른 글을 발행하는 중이거나 쓰던 글을 지키겠다고 하면 아무것도 바꾸지 않는다', async () => {
    await press('[data-drawer="words"]');
    el('unified-stop-btn').style.display = 'flex';
    await press('[data-word="수면 자세"]');
    expect((window as any).toastManager.warning).toHaveBeenCalled();
    el('unified-stop-btn').style.display = 'none';
    el('unified-generated-content').value = '쓰던 글';
    (window.confirm as any).mockReturnValueOnce(false);
    await press('[data-word="수면 자세"]'); await settle(420);
    expect([el('unified-keywords').value, el('unified-generated-content').value]).toEqual(['', '쓰던 글']);
  });
});

describe('제휴 황금키워드 — 내 링크로 글쓰기', () => {
  const url = () => document.querySelector<HTMLInputElement>('.unified-url-input')!;
  const start = async (lane: string, keyword = '가습기 추천') => { await press('[data-drawer="goods"]'); await press(`[data-lane="${lane}"][data-goods="${keyword}"]`); };
  it('네이버: 내 화면을 열고 기다리다가, 복사된 링크로 쇼핑 모드 · 링크 · 키워드를 채우고 발행 화면을 연다', async () => {
    await start('brandconnect');
    expect(api().openAffiliateIssue).toHaveBeenLastCalledWith('brandconnect', '가습기 추천');
    expect(link().open).toBe(true);
    copied({ link: 'https://naver.me/5NeGzZUG' }); await settle(420);
    expect(link().open).toBe(false);
    expect([el('unified-content-mode').value, el('unified-keywords').value, url().value, el('shopping-connect-affiliate-link').value]).toEqual(['affiliate', '가습기 추천', 'https://naver.me/5NeGzZUG', 'https://naver.me/5NeGzZUG']);
    expect(el<HTMLSelectElement>('unified-article-type').value).toBe('shopping_review');
    expect((window as any).switchGenerationTab).toHaveBeenLastCalledWith('url');
    expect((window as any).syncPublishMode).toHaveBeenLastCalledWith('semi-auto');
    expect(el<HTMLButtonElement>('full-auto-publish-btn').disabled).toBe(false);
    await publishedAs();
    expect(todayHomeUsed().has('goods|가습기 추천')).toBe(true);
  });
  it('네이버를 처음 쓰면 순서를 알려 주고, 주소를 복사하면 검색 결과를 다시 연다', async () => {
    api().openAffiliateIssue.mockResolvedValueOnce({ success: true, first: true });
    await start('brandconnect');
    expect(link().textContent).toContain('주소창의 주소를 복사해 주세요');
    copied({ space: '904012345678' }); await settle();
    expect(api().openAffiliateIssue).toHaveBeenCalledTimes(2);
    expect(link().textContent).not.toContain('주소창의 주소를');
    await press('[data-act="close"]', link());
  });
  it('쿠팡 인기 상품은 쿠팡 단추만 있고, 그 상품 이름으로 찾아 상품 이름을 키워드 칸에 넣는다', async () => {
    await press('[data-drawer="goods"]');
    expect([...document.querySelectorAll('[data-goods="양배추즙"]')].map((button) => button.textContent)).toEqual(['쿠팡']);
    await start('coupang', '양배추즙');
    expect(api().openAffiliateIssue).toHaveBeenLastCalledWith('coupang', juice.name);
    copied({ link: 'https://link.coupang.com/a/abc' }); await settle(420);
    expect([el('unified-keywords').value, url().value]).toEqual([juice.name, 'https://link.coupang.com/a/abc']);
    await publishedAs(juice.name);
    expect(todayHomeUsed().has('goods|양배추즙')).toBe(true);
  });
  it('토스와 쿠팡은 고른 상품의 이름을 한 번 확인받고 채운다', async () => {
    await start('toss');
    copied({ link: 'https://toss.im/_m/abc' }); await settle();
    const name = el('today-home-goods-name');
    expect([link().open, name.value]).toEqual([true, '한일 가습기 3L']);
    name.value = '';
    await press('[data-act="named"]', link());
    expect(el<HTMLElement>('today-home-link-problem').textContent).toBe('상품 이름을 적어 주세요.');
    el('today-home-goods-name').value = '듀플렉스 초음파 가습기 5L';
    await press('[data-act="named"]', link()); await settle(420);
    const text = el('unified-keywords').value;
    expect([link().open, text, url().value]).toEqual([false, '듀플렉스 초음파 가습기 5L, 가습기 추천', 'https://toss.im/_m/abc']);
    // The product name leads the writing; the exposure record goes by the word people search for.
    const tracked = () => buildRendererContentPolicyContext({ title: '', keywords: el('unified-keywords').value.split(',').map((word) => word.trim()) } as never).trackingKeyword;
    expect([todayHomeTrackedWord(text), tracked()]).toEqual(['가습기 추천', { value: '가습기 추천', source: 'leword' }]);
    el('unified-keywords').value = '다른 상품, 물티슈';
    expect([todayHomeTrackedWord('다른 상품, 물티슈'), tracked()?.value]).toEqual(['', '다른 상품']);
  });
  it('직접 붙여 넣은 링크도 받고, 남의 주소는 까닭을 말한다', async () => {
    await start('brandconnect');
    el('today-home-link-text').value = 'https://blog.naver.com/x';
    await press('[data-act="take"]', link());
    expect(el<HTMLElement>('today-home-link-problem').textContent).toContain('네이버에서 만든 내 링크가 아닙니다');
    expect(el('today-home-link-text').value).toBe('https://blog.naver.com/x');
    api().takeAffiliateLink.mockResolvedValueOnce({ link: 'https://naver.me/abc' });
    await press('[data-act="take"]', link()); await settle(420);
    expect([link().open, url().value]).toEqual([false, 'https://naver.me/abc']);
  });
  it('쓰던 글을 지키겠다고 하면 링크를 칸에 남겨 두고, 그만두면 기다리기를 멈춘다', async () => {
    await start('brandconnect');
    el('unified-generated-content').value = '쓰던 글';
    (window.confirm as any).mockReturnValueOnce(false);
    copied({ link: 'https://naver.me/abc' }); await settle(420);
    expect([link().open, el('today-home-link-text').value, el('unified-generated-content').value, el('unified-keywords').value]).toEqual([true, 'https://naver.me/abc', '쓰던 글', '']);
    await press('[data-act="close"]', link());
    expect(link().open).toBe(false);
    expect(api().stopAffiliateWait).toHaveBeenCalled();
  });
  it('다른 상품으로 바꾼 뒤에 앞 상품의 링크가 늦게 와도 섞이지 않는다', async () => {
    await start('brandconnect');
    const first = copied;
    await press('[data-act="close"]', link());
    await start('coupang', '양배추즙');
    first({ link: 'https://naver.me/first' }); await settle(420);
    expect([link().open, url().value]).toEqual([true, '']);
    copied({ link: 'https://link.coupang.com/a/second' }); await settle(420);
    expect([el('unified-keywords').value, url().value]).toEqual([juice.name, 'https://link.coupang.com/a/second']);
  });
  it('그만둔 뒤에 늦게 온 링크는 아무것도 채우지 않고, 창을 못 열거나 시간이 지나면 까닭을 말한다', async () => {
    await start('brandconnect');
    await press('[data-act="close"]', link());
    copied({ link: 'https://naver.me/late' }); await settle(420);
    expect(url().value).toBe('');
    api().openAffiliateIssue.mockResolvedValueOnce({ success: false, message: '브라우저를 열지 못했습니다.' });
    await start('coupang');
    expect(el<HTMLElement>('today-home-link-problem').textContent).toBe('브라우저를 열지 못했습니다.');
    await press('[data-act="reopen"]', link());
    copied({ stopped: 'timeout' }); await settle();
    expect(el<HTMLElement>('today-home-link-problem').textContent).toContain('10분이 지나');
    await press('[data-act="close"]', link());
  });
});
