import path from 'node:path';
import { test, expect, _electron as electron, type Dialog, type ElectronApplication, type Page } from '@playwright/test';
import { closeElectronTestSession, createElectronTestProfile, waitForMainWindow, type ElectronTestProfile } from './electronTestUtils';

/**
 * [2026-12-28] First tab 「오늘의 홈판」 in the real app: the topics are listed by category and split into angles, and
 * 「바로 발행하기」 fills the keyword, the writing guide, the topic category and the blog category, then starts the
 * publish run of the publish tab. The run itself is stopped at its first step: nothing is written or published here.
 */
let app: ElectronApplication;
let page: Page;
let profile: ElectronTestProfile;

const angle = (kind: string, title: string, keyword: string) => ({ kind, why: `${kind} 이야기는 아직 덜 나왔다`, titles: [title, `${title} 다시`], keyword, photo: '한 장면', guide: `[소재]\n${title}\n\n[이 글의 각도]\n- ${kind}\n\n[찾아 둔 사실]\n- 첫 사실` });
const story = (id: string, group: string, field: string, title: string) => ({ id, group, field, tier: 0, publishedAt: new Date(Date.now() - 3_600_000 * 2).toISOString(), signs: ['6곳이 다룸'], words: ['5억'], seen: `${title} 소재`, angles: [angle('돈과 값', title, `${id} 찾을 말`), angle('다음 일', `${title} 그다음`, `${id} 다음 일`)] });
const feed = {
  generatedAt: new Date().toISOString(),
  stories: [...Array.from({ length: 7 }, (_, i) => story(`s${i}`, '스포츠·게임', '스포츠', `야구 이야기 ${i}번째 제목`)), story('h0', '건강', '건강·의학', '겨울 감기 이야기 제목')],
};

test.beforeAll(async () => {
  profile = await createElectronTestProfile('bln-today-home-');
  app = await electron.launch({
    args: ['-r', path.join(__dirname, 'offscreenWindowHook.cjs'), path.join(__dirname, '..', 'dist', 'main.js')],
    cwd: path.join(__dirname, '..'), env: { ...process.env, ...profile.env },
  });
  await app.evaluate(({ ipcMain }, board) => {
    // Set on the handler table itself: the app guards ipcMain.handle against a second registration of a channel.
    const handlers = (ipcMain as any)._invokeHandlers as Map<string, (...args: any[]) => unknown>;
    handlers.set('homefeed:today', async () => ({ success: true, board }));
    // A 1x1 JPEG is enough: what is tested is that the picture reaches its card.
    handlers.set('homefeed:picture', async (_event: unknown, id: string) => (id === 's1' ? null : { image: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', source: '스포츠신문' }));
    handlers.set('openExternalUrl', async (_event: unknown, url: string) => { (globalThis as any).openedUrl = url; return { success: true }; });
    handlers.set('blog:fetchCategories', async () => ({ success: true, categories: [{ id: '7', name: '야구 이야기' }, { id: '8', name: '일상' }] }));
  }, feed);
  page = await waitForMainWindow(app);
  await expect(page.locator('#refresh-posts-list-btn')).toHaveAttribute('data-listener-added', 'true', { timeout: 45_000 });
  await page.locator('#today-home-reload').click();
  await expect(page.locator('.today-home-card').first()).toBeVisible();
});
test.afterAll(async () => { await closeElectronTestSession(app, profile); });

test('topics stand by category, six at a time, and the calendar is one press away', async () => {
  await expect(page.locator('.tab-button[data-tab="main"]')).toHaveText('🏠 오늘의 홈판');
  await expect(page.locator('.today-home-card')).toHaveCount(2);
  await page.locator('.today-home-tab[data-group="스포츠·게임"]').click();
  await expect(page.locator('.today-home-card')).toHaveCount(6);
  await page.locator('.today-home-more').click();
  await expect(page.locator('.today-home-card')).toHaveCount(7);
  await expect(page.locator('#calendar-widget')).toBeHidden();
  await page.locator('#today-home-calendar-btn').click();
  await expect(page.locator('#calendar-widget')).toBeVisible();
  await expect(page.locator('#current-time')).not.toHaveText('--:--:--');
  await page.locator('#today-home-calendar-btn').click();
  await expect(page.locator('.today-home-card').first()).toBeVisible();
});

test('every topic has its picture place, the cards stand side by side, and LEWORD opens on its home-feed page', async () => {
  await page.locator('.today-home-tab[data-group="스포츠·게임"]').click();
  // The order differs on every PC, so the topic without a photo may be the seventh: open all seven before counting.
  await page.locator('.today-home-more').click();
  await expect(page.locator('.today-home-card')).toHaveCount(7);
  await expect(page.locator('.today-home-photo img')).toHaveCount(6);
  await expect(page.locator('.today-home-photo span').first()).toHaveText('사진 스포츠신문');
  // The topic without a photo keeps its own words in a tile of the same size.
  const tiles = await page.locator('.today-home-photo').evaluateAll((all) => all.map((el) => { const r = el.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }));
  expect(new Set(tiles.map(String)).size).toBe(1);
  const tops = await page.locator('.today-home-card').evaluateAll((all) => all.slice(0, 2).map((el) => Math.round(el.getBoundingClientRect().top)));
  expect(tops[0]).toBe(tops[1]);
  await page.locator('#today-home-leword').click();
  await expect.poll(() => app.evaluate(() => (globalThis as any).openedUrl)).toBe('https://www.leaderspro.kr/leword?tab=homefeed');
  await page.locator('.today-home-tab').first().click();
});

test('no button is covered by the floating tools at any scroll position, and the publish window stands in the middle', async () => {
  const covered = await page.evaluate(() => {
    const visible = (el: Element) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    // Only the sides matter: the page scrolls under these tools, so a button further left is never covered.
    const left = Math.min(...Array.from(document.querySelectorAll('#right-floating-buttons > *, .ai-btn-title')).filter(visible).map((el) => el.getBoundingClientRect().left));
    return Array.from(document.querySelectorAll('.today-home-go, .today-home-tools button, .today-home-tab')).filter((el) => el.getBoundingClientRect().right > left).map((el) => el.textContent);
  });
  expect(covered).toEqual([]);
  await page.locator('.today-home-go').first().click();
  const middle = await page.evaluate(() => { const r = document.getElementById('today-home-sheet')!.getBoundingClientRect(); return [(r.left + r.right) / 2 - innerWidth / 2, (r.top + r.bottom) / 2 - innerHeight / 2].map(Math.abs); });
  expect(Math.max(...middle)).toBeLessThan(12);
  await page.locator('#today-home-sheet [data-act="close"]').click();
});

test('바로 발행하기 fills everything and starts the publish run', async () => {
  const engineBefore = await page.evaluate(() => [localStorage.getItem('globalImageSource'), (document.getElementById('image-source-select') as HTMLSelectElement).value]);
  await page.evaluate(() => { (document.getElementById('naver-id') as HTMLInputElement).value = 'e2e-user'; });
  await page.locator('.today-home-tab[data-group="스포츠·게임"]').click();
  const card = page.locator('.today-home-card').first();
  const title = (await card.locator('.today-home-angle-text strong').first().textContent())!;
  await card.locator('.today-home-go').first().click();
  const sheet = page.locator('#today-home-sheet');
  await expect(sheet).toBeVisible();
  await expect(sheet.locator('#today-home-blog-category option')).toHaveCount(3);
  await sheet.locator('[data-act="publish"]').click();
  await expect(sheet.locator('#today-home-problem')).toHaveText('내 블로그 카테고리를 골라 주세요.');
  await sheet.locator('#today-home-blog-category').selectOption('야구 이야기');
  await sheet.locator('input[name="today-home-image"][value="ai"]').check();
  await sheet.locator('#today-home-engine').selectOption('flow');
  // The run must stop before it writes: the button is swapped for one that only remembers it was pressed.
  await page.evaluate(() => {
    const old = document.getElementById('full-auto-publish-btn') as HTMLButtonElement;
    const button = old.cloneNode(true) as HTMLButtonElement;
    old.replaceWith(button);
    button.disabled = false;
    button.addEventListener('click', () => { button.disabled = true; button.dataset.pressed = '1'; });
  });
  await sheet.locator('[data-act="publish"]').click();
  await expect(page.locator('#full-auto-publish-btn')).toHaveAttribute('data-pressed', '1');
  await expect(sheet).toBeHidden();
  // The writing-mode change redraws the category list 100 ms later. What was chosen has to survive it.
  await page.waitForTimeout(400);
  const filled = await page.evaluate(() => {
    const value = (id: string) => (document.getElementById(id) as HTMLInputElement).value;
    const label = (id: string) => (document.getElementById(id) as HTMLSelectElement).selectedOptions[0]?.textContent?.trim();
    return {
      keyword: value('unified-keywords'), request: value('unified-extra-request'), mode: value('unified-content-mode'), publish: value('unified-publish-mode'),
      field: label('unified-article-type'), blog: label('real-blog-category-select'), blogId: (document.getElementById('real-blog-category-select') as HTMLSelectElement).selectedOptions[0]?.dataset.realBlogCategoryId,
      engine: localStorage.getItem('globalImageSource'), auto: value('publish-mode-top-select'), tab: document.querySelector('.tab-button.active')?.getAttribute('data-tab'),
    };
  });
  expect(filled).toMatchObject({ mode: 'homefeed', publish: 'publish', field: '스포츠', blog: '야구 이야기', blogId: '7', engine: 'flow', auto: 'semi-auto', tab: 'unified' });
  expect(filled.keyword).toMatch(/찾을 말$/);
  expect(filled.request.startsWith(`[제목]\n${title}\n- 이 제목으로 씁니다`)).toBe(true);
  // Pressing the button is not publishing: the angle is marked, and the person's own picture setting is back, when the article is up.
  await page.locator('.tab-button[data-tab="main"]').click();
  await expect(page.locator('.today-home-angle[data-done="true"]')).toHaveCount(0);
  await page.evaluate((keywords) => { window.dispatchEvent(new CustomEvent('bln:post-published', { detail: { keywords } })); }, filled.keyword);
  await expect(page.locator('.today-home-angle[data-done="true"]')).toHaveCount(1);
  expect(await page.evaluate(() => [localStorage.getItem('globalImageSource'), (document.getElementById('image-source-select') as HTMLSelectElement).value])).toEqual(engineBefore);
});

test('an article that is still on the publish tab is not touched without a yes', async () => {
  const state = () => page.evaluate(() => ['unified-keywords', 'unified-publish-mode', 'real-blog-category-select', 'unified-generated-content', 'unified-extra-request'].map((id) => (document.getElementById(id) as HTMLInputElement).value));
  await page.waitForTimeout(4200);
  await page.evaluate(() => {
    (document.getElementById('unified-generated-title') as HTMLInputElement).value = '확장에서 받은 원고';
    (document.getElementById('unified-generated-content') as HTMLTextAreaElement).value = '아직 올리지 않은 본문입니다.';
  });
  const before = await state();
  const asked: string[] = [];
  const answer = (dialog: Dialog) => { asked.push(dialog.message()); void (asked.length === 1 ? dialog.dismiss() : dialog.accept()); };
  page.on('dialog', answer);
  await page.locator('.today-home-go').nth(1).click();
  const sheet = page.locator('#today-home-sheet');
  await sheet.locator('[data-act="fill"]').click();
  await expect(sheet.locator('#today-home-problem')).toHaveText('쓰던 것을 그대로 두었습니다.');
  expect(await state()).toEqual(before);
  await sheet.locator('[data-act="fill"]').click();
  await expect(sheet).toBeHidden();
  await expect(page.locator('#unified-generated-content')).toHaveValue('');
  await expect(page.locator('#unified-keywords')).not.toHaveValue(before[0]);
  page.off('dialog', answer);
  expect(asked).toHaveLength(2);
  expect(asked[0]).toContain('쓰던 글 「확장에서 받은 원고」');
  await page.locator('.tab-button[data-tab="main"]').click();
});

test('손보기 only fills, and shows the boxes it filled', async () => {
  // Nothing is left over, so nothing is asked.
  const asked: string[] = [];
  page.on('dialog', (dialog) => { asked.push(dialog.message()); void dialog.dismiss(); });
  const title = (await page.locator('.today-home-angle-text strong').nth(1).textContent())!;
  await page.locator('.today-home-go').nth(1).click();
  await page.locator('#today-home-sheet [data-act="fill"]').click();
  await expect(page.locator('#unified-keywords')).toBeInViewport();
  await expect(page.locator('#unified-extra-request')).toBeVisible();
  // The picked title is in the keyword box, and "use it as the title" is on for both ways of writing.
  await expect(page.locator('#unified-keywords')).toHaveValue(title);
  expect(await page.evaluate(() => ['keyword-as-title', 'fullauto-keyword-as-title'].map((id) => (document.getElementById(id) as HTMLInputElement).checked))).toEqual([true, true]);
  // The flow this person starts with stays what it was.
  expect(await page.evaluate(() => localStorage.getItem('bln.publishFlow'))).toBe('import');
  expect(asked).toEqual([]);
});

test('changing the writing mode keeps the category that was chosen', async () => {
  await page.locator('.tab-button[data-tab="unified"]').click();
  // The mode buttons sit in the folded settings of this flow.
  await page.locator('.content-mode-btn[data-mode="seo"]').dispatchEvent('click');
  await expect(page.locator('#unified-content-mode')).toHaveValue('seo');
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => (document.getElementById('unified-article-type') as HTMLSelectElement).selectedOptions[0]?.textContent?.trim())).toBe('스포츠');
});

// [2026-12-30] "오른쪽 공간 비는데 꽉채우세요": 292px stayed empty even with the tools folded away.
test('folded tools leave no empty strip: the board reaches the right edge at every width', async () => {
  const gaps = async (): Promise<{ board: number; card: number; columns: number }> => page.evaluate(() => {
    const list = document.getElementById('today-home-list')!.getBoundingClientRect();
    const cards = Array.from(document.querySelectorAll('.today-home-card')).map((el) => el.getBoundingClientRect());
    const top = Math.min(...cards.map((r) => r.top));
    const row = cards.filter((r) => Math.abs(r.top - top) < 4);
    return { board: Math.round(document.documentElement.clientWidth - list.right), card: Math.round(list.right - Math.max(...row.map((r) => r.right))), columns: row.length };
  });
  await page.locator('.tab-button[data-tab="main"]').click();
  await page.locator('.today-home-tab[data-group="스포츠·게임"]').click();
  await page.locator('#right-toolbar-toggle').click();
  await expect(page.locator('#right-toolbar-toggle')).toHaveText('도구 펼치기 ‹');
  for (const [width, columns] of [[960, 2], [1280, 3], [1600, 4]] as const) {
    await app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows().forEach((win) => win.setContentSize(size, 720)), width);
    // The window frame adds a few pixels on Windows.
    await expect.poll(() => page.evaluate((size) => Math.abs(innerWidth - size) < 24, width)).toBe(true);
    const now = await gaps();
    expect(now.board, `${width}`).toBeLessThan(48);
    expect(now.card, `${width}`).toBeLessThan(4);
    expect(now.columns, `${width}`).toBeGreaterThanOrEqual(columns);
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/today-${width}.png` });
  }
  await page.locator('#right-toolbar-toggle').click();
});
