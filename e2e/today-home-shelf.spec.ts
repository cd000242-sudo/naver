import path from 'node:path';
import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test';
import { closeElectronTestSession, createElectronTestProfile, waitForMainWindow, type ElectronTestProfile } from './electronTestUtils';

/**
 * [2026-12-29] The left drawers of 「오늘의 홈판」 in the real app: recommended words, commission searches, and 「내 링크로
 * 글쓰기」. No browser is opened and no link is made here: the pages and the copied link are stand-ins.
 */
let app: ElectronApplication;
let page: Page;
let profile: ElectronTestProfile;

const word = (keyword: string, rank = 2, proof = '') => ({ keyword, volume: 5400, docs: 900, rank, proof });
const words = { builtAt: new Date().toISOString(), groups: [
  { name: '스포츠', items: [...Array.from({ length: 13 }, (_, i) => word(`운동 말 ${i}`)), word('작은 블로그가 오른 말', 0, '하루 30명 오는 블로그가 글을 쓴 그날 첫 화면에 올렸습니다.')] },
  { name: '건강·의학', items: [word('수면 자세')] }] };
const goods = { builtAt: new Date().toISOString(), groups: [
  { name: '가전디지털', items: [{ ...word('가습기 추천', 1, '이번 주에 쓴 블로그 글 4개가 첫 화면에 있습니다.'), product: { name: '한일 가습기 3L 저소음 대용량 가열식 스테인리스', price: 49000, reviews: 210, image: '', shop: '' } }] },
  { name: '쿠팡 인기 상품', items: [{ ...word('양배추즙'), product: { name: '더반한 양배추즙 100ml 30개', price: 19900, reviews: 0, image: '', shop: 'coupang' } }] }] };

test.beforeAll(async () => {
  profile = await createElectronTestProfile('bln-today-home-shelf-');
  app = await electron.launch({
    args: ['-r', path.join(__dirname, 'offscreenWindowHook.cjs'), path.join(__dirname, '..', 'dist', 'main.js')],
    cwd: path.join(__dirname, '..'), env: { ...process.env, ...profile.env },
  });
  await app.evaluate(({ ipcMain }, shelves) => {
    const handlers = (ipcMain as any)._invokeHandlers as Map<string, (...args: any[]) => unknown>;
    const kept = globalThis as any;
    kept.real = ['leword:shelf', 'affiliate:open', 'affiliate:wait', 'affiliate:take', 'affiliate:stop'].filter((channel) => handlers.has(channel));
    kept.opened = [];
    handlers.set('homefeed:today', async () => ({ success: false, message: '시험에서는 받지 않습니다' }));
    handlers.set('leword:shelf', async (_event: unknown, kind: string) => ({ success: true, shelf: kind === 'words' ? shelves.words : shelves.goods }));
    handlers.set('affiliate:open', async (_event: unknown, lane: string, text: string) => { kept.opened.push([lane, text]); return { success: true, first: false }; });
    handlers.set('affiliate:wait', () => new Promise((resolve) => { kept.copied = resolve; }));
    handlers.set('affiliate:stop', async () => { kept.copied?.({ stopped: 'cancelled' }); });
  }, { words, goods });
  page = await waitForMainWindow(app);
  await expect(page.locator('#refresh-posts-list-btn')).toHaveAttribute('data-listener-added', 'true', { timeout: 45_000 });
});
test.afterAll(async () => { await closeElectronTestSession(app, profile); });

const copied = (found: unknown) => app.evaluate((_electron, value) => { (globalThis as any).copied(value); }, found);
const filled = () => page.evaluate(() => {
  const value = (id: string) => (document.getElementById(id) as HTMLInputElement).value;
  return {
    mode: value('unified-content-mode'), keyword: value('unified-keywords'), link: value('shopping-connect-affiliate-link'), auto: value('publish-mode-top-select'),
    url: (document.querySelector('#unified-url-fields-container .unified-url-input') as HTMLInputElement).value, tab: document.querySelector('.tab-button.active')?.getAttribute('data-tab'),
    field: (document.getElementById('unified-article-type') as HTMLSelectElement).selectedOptions[0]?.textContent?.trim(),
  };
});

test('the five channels are registered in the real app, and the drawers stand on the left, one open', async () => {
  expect(await app.evaluate(() => (globalThis as any).real)).toHaveLength(5);
  await expect(page.locator('[data-drawer]')).toHaveText(['홈판 글감', '네이버 추천 황금키워드', '제휴 황금키워드']);
  await page.locator('[data-drawer="words"]').click();
  await expect(page.locator('[data-drawer][aria-expanded="true"]')).toHaveText('네이버 추천 황금키워드');
  await expect(page.locator('.today-home-row')).toHaveCount(12);
  await expect(page.locator('.today-home-row strong').first()).toHaveText('작은 블로그가 오른 말');
  const [drawer, list] = await Promise.all(['#today-home-drawers', '#today-home-list'].map((id) => page.locator(id).boundingBox()));
  expect(drawer!.x + drawer!.width).toBeLessThanOrEqual(list!.x);
  expect(Math.abs(drawer!.y - list!.y)).toBeLessThan(2);
  await page.locator('.today-home-tab[data-group="건강·의학"]').click();
  await expect(page.locator('.today-home-row')).toHaveCount(1);
});

test('no button of either list is covered by the floating tools', async () => {
  for (const drawer of ['words', 'goods']) {
    await page.locator(`[data-drawer="${drawer}"]`).click();
    await expect(page.locator('.today-home-row').first()).toBeVisible();
    expect(await page.evaluate(() => {
      const visible = (el: Element) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
      const left = Math.min(...Array.from(document.querySelectorAll('#right-floating-buttons > *, .ai-btn-title')).filter(visible).map((el) => el.getBoundingClientRect().left));
      return Array.from(document.querySelectorAll('.today-home button')).filter(visible).filter((el) => el.getBoundingClientRect().right > left).map((el) => el.textContent);
    })).toEqual([]);
  }
});

test('a recommended word goes to the keyword box in the search mode', async () => {
  await page.locator('[data-drawer="words"]').click();
  await page.locator('.today-home-tab').first().click();
  await page.locator('[data-word="작은 블로그가 오른 말"]').click();
  await expect(page.locator('#unified-keywords')).toBeInViewport();
  await page.waitForTimeout(400);
  expect(await filled()).toMatchObject({ mode: 'seo', keyword: '작은 블로그가 오른 말', field: '스포츠', auto: 'semi-auto', tab: 'unified', url: '', link: '' });
});

test('네이버: the copied link fills the shopping mode and shows the boxes it filled', async () => {
  await page.locator('.tab-button[data-tab="main"]').click();
  await page.locator('[data-drawer="goods"]').click();
  await page.locator('[data-lane="brandconnect"][data-goods="가습기 추천"]').click();
  const dialog = page.locator('#today-home-link');
  await expect(dialog).toContainText('네이버 링크를 기다리는 중');
  await copied({ link: 'https://naver.me/5NeGzZUG' });
  await expect(dialog).toBeHidden();
  await page.waitForTimeout(400);
  expect(await filled()).toMatchObject({ mode: 'affiliate', field: '상품리뷰', keyword: '가습기 추천', url: 'https://naver.me/5NeGzZUG', link: 'https://naver.me/5NeGzZUG', auto: 'semi-auto', tab: 'unified' });
  await expect(page.locator('#unified-url-fields-container .unified-url-input').first()).toBeInViewport();
  await expect(page.locator('#generate-from-url-btn')).toBeVisible();
});

test('쿠팡: the product name leads, and Escape ends the wait', async () => {
  await page.locator('.tab-button[data-tab="main"]').click();
  await page.locator('[data-drawer="goods"]').click();
  await page.locator('[data-lane="coupang"][data-goods="양배추즙"]').click();
  await page.keyboard.press('Escape');
  await expect(page.locator('#today-home-link')).toBeHidden();
  expect(await filled()).toMatchObject({ keyword: '가습기 추천' });
  await page.locator('[data-lane="coupang"][data-goods="양배추즙"]').click();
  await expect(page.locator('#today-home-link')).toBeVisible();
  expect(await app.evaluate(() => (globalThis as any).opened)).toEqual([['brandconnect', '가습기 추천'], ['coupang', '더반한 양배추즙 100ml 30개'], ['coupang', '더반한 양배추즙 100ml 30개']]);
  await copied({ link: 'https://link.coupang.com/a/abc123' });
  await expect(page.locator('#today-home-link')).toBeHidden();
  await page.waitForTimeout(400);
  expect(await filled()).toMatchObject({ mode: 'affiliate', keyword: '더반한 양배추즙 100ml 30개', url: 'https://link.coupang.com/a/abc123', link: 'https://link.coupang.com/a/abc123' });
});
