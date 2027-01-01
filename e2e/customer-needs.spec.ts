import path from 'node:path';
import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test';
import { closeElectronTestSession, createElectronTestProfile, openPublishTab, waitForMainWindow, type ElectronTestProfile } from './electronTestUtils';

/**
 * [2027-01-01] The shop mode in the real app: 「명함 꾸미기」 keeps a logo with the shop and shows the card, and a topic of 「손님이 찾는 글감」
 * fills the keyword and the request box. No engine is called: the main process answers with prepared topics. REAL_CARD=1 draws the real card.
 */
let app: ElectronApplication;
let page: Page;
let profile: ElectronTestProfile;
const DOT = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

const card = (kind: 'help' | 'hire', i: number) => ({
  kind, title: kind === 'help' ? `변기 물이 안 내려갈 때 먼저 볼 것 ${i}` : `부산 변기막힘, 부르기 전에 물어볼 것 ${i}`, trouble: '뚫어뻥을 삼십 분째 해도 물이 안 내려간다', who: '사람을 부르기 전 혼자 해 보는 사람',
  typed: ['변기 막힘 원인', '변기 뚫는 법'], quotes: [{ said: '뚫어뻥을 삼십 분째 했는데 물이 안 내려가요', url: 'https://kin.naver.com/1' }], fear: '부르면 얼마가 나올지', tips: ['수건으로 둘레를 막고 눌러 본다', '뜨거운 물은 붓지 않는다'],
  shop: '혼자 해 볼 것을 알려 준 뒤', askShop: '밤에도 오시나요?', keyword: '변기 막힘 원인', photo: '변기 앞에 수건을 두른 모습', request: `[소재]\n글감 ${kind} ${i}\n제목 방향: 지역 이름 없이`, monthly: 1320,
});
const kept = { jobs: '하수구막힘, 변기막힘', region: '부산', foundAt: '2027-01-01T03:00:00.000Z', words: 71, questions: 24, shown: [], cards: [...Array.from({ length: 5 }, (_, i) => card('help', i + 1)), ...Array.from({ length: 3 }, (_, i) => card('hire', i + 1))] };
const shot = async (name: string): Promise<void> => { if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` }); };
const theme = (name: string): Promise<void> => page.evaluate((to) => { if (to) document.documentElement.setAttribute('data-theme', to); else document.documentElement.removeAttribute('data-theme'); }, name);

test.beforeAll(async () => {
  profile = await createElectronTestProfile('bln-customer-needs-');
  app = await electron.launch({
    args: ['-r', path.join(__dirname, 'offscreenWindowHook.cjs'), path.join(__dirname, '..', 'dist', 'main.js')],
    // Chrome does not start without the real user folder; the app's own files stay in the test profile (APPDATA).
    cwd: path.join(__dirname, '..'), env: { ...process.env, ...profile.env, ...(process.env.REAL_CARD ? { USERPROFILE: process.env.USERPROFILE } : {}) },
  });
  await app.evaluate(({ ipcMain }, { topics, dot, real }) => {
    const handlers = (ipcMain as any)._invokeHandlers as Map<string, (...args: any[]) => unknown>;
    handlers.set('business:needs', async (event: any, request: unknown) => {
      (globalThis as any).needsAsked = request;
      event.sender.send('business:needsStep', 1, '');
      event.sender.send('business:needsStep', 2, '검색창에 치는 말 71개를 모았습니다');
      await new Promise((done) => { (globalThis as any).needsDone = done; });
      return { ok: true, kept: topics };
    });
    if (!real) handlers.set('business-card:preview', async (_event: unknown, info: unknown, pictures: unknown) => {
      (globalThis as any).cardAsked = { info, pictures };
      return { ok: true, cards: [{ place: 'middle', url: `data:image/png;base64,${dot}` }, { place: 'end', url: `data:image/png;base64,${dot}` }] };
    });
  }, { topics: kept, dot: DOT, real: Boolean(process.env.REAL_CARD) });
  page = await waitForMainWindow(app);
  await expect(page.locator('#refresh-posts-list-btn')).toHaveAttribute('data-listener-added', 'true', { timeout: 45_000 });
  await openPublishTab(page);
  await page.locator('button.publish-flow-card[data-flow="app"]').click();
});
test.afterAll(async () => { await closeElectronTestSession(app, profile); });

test('the card of the shop is shown before anything is published, and its logo stays with the shop', async () => {
  await page.locator('.content-mode-btn[data-mode="business"]').click();
  await expect(page.locator('#business-global-modal')).toBeVisible();
  for (const [id, text] of [['name', '한결타일'], ['phone', '01012345678'], ['kakao', 'hangyeol_tile'], ['region', '부산, 울산'], ['industry', '욕실 타일'], ['address', '부산 해운대구 좌동순환로 100']]) await page.locator(`#bgm-${id}`).fill(text!);
  await page.locator('#bgm-card summary').click();
  await page.locator('#bgm-manager').fill('대표 김한결');
  await page.locator('#bgm-email').fill('help@hangyeoltile.co.kr');
  await page.locator('#bgm-card-logo').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: Buffer.from(DOT, 'base64') });
  await expect(page.locator('#bgm-card-logo-shown')).toBeVisible();
  await expect(page.locator('#bgm-card-face-shown')).toBeHidden();
  await page.locator('#bgm-card-preview-btn').click();
  await expect(page.locator('#bgm-card-preview figcaption')).toHaveText(['글 가운데', '글 끝'], { timeout: 60_000 });
  await page.locator('#bgm-card-preview').scrollIntoViewIfNeeded();
  await shot('card-form-light');
  await theme('dark');
  await shot('card-form-dark');
  await theme('');
  await page.locator('#business-global-modal-save').click();
  await expect(page.locator('#business-global-modal')).toBeHidden();
  expect(await page.evaluate(() => (window as any)._businessInfo)).toMatchObject({ manager: '대표 김한결', email: 'help@hangyeoltile.co.kr', cardPlaces: 'both' });
  await expect.poll(() => page.evaluate(async () => Object.keys(await (window as any).api.loadBusinessCardPictures('한결타일')))).toEqual(['logo']);
  await page.locator('#open-business-info-btn').click();
  await expect(page.locator('#bgm-manager')).toHaveValue('대표 김한결');
  await expect(page.locator('#bgm-card-logo-drop')).toHaveCount(1);
  await expect.poll(() => page.locator('#bgm-card-logo-shown').getAttribute('src')).toMatch(/^data:image\//u);
  await page.locator('#business-global-modal-cancel').click();
});

test('a topic customers look for fills the keyword and the request, in the shop mode', async () => {
  const sheet = page.locator('#customer-needs');
  // Stands on its own: a retry starts the app again with an empty shop form.
  await page.evaluate(() => { (window as any)._businessInfo = { name: '한결타일', phone: '01012345678', region: '부산, 울산', serviceArea: 'regional', industry: '욕실 타일' }; });
  await page.locator('.content-mode-btn[data-mode="business"]').click();
  await expect(page.locator('#business-global-modal')).toBeHidden();
  await page.locator('#unified-extra-request').evaluate((field: HTMLTextAreaElement) => { field.value = '존댓말로 써 주세요'; });
  await page.locator('#open-customer-needs-btn').scrollIntoViewIfNeeded();
  await shot('needs-button');
  await page.locator('#open-customer-needs-btn').click();
  await expect(sheet).toBeVisible();
  await expect(page.locator('#cust-needs-jobs')).toHaveValue('욕실 타일');
  await page.locator('#cust-needs-jobs').fill('하수구막힘, 변기막힘');
  await sheet.locator('[data-act="find"]').click();
  await expect(sheet.locator('.cust-needs-run')).toContainText('검색창에 치는 말 71개를 모았습니다');
  await shot('needs-running');
  await app.evaluate(() => { (globalThis as any).needsDone(); });
  await expect(sheet.locator('article')).toHaveCount(5);
  expect(await app.evaluate(() => (globalThis as any).needsAsked)).toMatchObject({ jobs: '하수구막힘, 변기막힘', info: { name: '한결타일', region: '부산, 울산' } });
  await shot('needs-light');
  await theme('dark');
  await sheet.locator('article summary').first().click();
  await shot('needs-dark-open');
  await theme('');
  await sheet.locator('[data-filter="hire"]').click();
  await expect(sheet.locator('article')).toHaveCount(3);
  await sheet.locator('[data-filter="all"]').click();
  await sheet.locator('[data-act="use"]').first().click();
  await expect(sheet).toBeHidden();
  await expect(page.locator('#unified-keywords')).toHaveValue('변기 막힘 원인');
  await expect(page.locator('#unified-content-mode')).toHaveValue('business');
  await expect(page.locator('#unified-extra-request')).toHaveValue('존댓말로 써 주세요\n\n[소재]\n글감 help 1\n제목 방향: 지역 이름 없이');
  await shot('needs-filled');
});
