import path from 'node:path';
import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test';
import { closeElectronTestSession, createElectronTestProfile, waitForMainWindow, type ElectronTestProfile } from './electronTestUtils';

/**
 * [2026-12-30] 「고쳐서 다시 쓰기」 in the real app: the comparison names what to mend, one press mends the text in the edit box, and one press
 * puts the old text back. The engine and the first page are stand-ins: nothing is searched, written by a model or published here.
 */
let app: ElectronApplication;
let page: Page;
let profile: ElectronTestProfile;

const OLD_LINE = '하루에 여덟 시간쯤 켠다고 치면 한 달 요금이 궁금해집니다';
const NEW_LINE = '100W 전기장판이라면 하루 8시간씩 30일에 24kWh쯤 씁니다';
const BODY = ['겨울밤 전기장판을 켤 때마다 요금부터 떠오르시죠', OLD_LINE, '', '## 전기장판 소비전력 보는 자리', '소비전력은 제품 뒷면 라벨에 적혀 있습니다', '라벨을 찾았다면 켜 두는 시간을 곱하면 됩니다', '',
  '## 전기장판 요금이 갑자기 뛰는 까닭', '전기장판만 켠다고 요금이 뛰지는 않습니다', '다른 난방 기구를 같이 켜면 누진 구간이 올라갑니다'].join('\n');
const TITLE = '전기장판 전기요금 한 달 얼마나 나올까';
const IDEA = '전기장판 전기요금 한 달 켜면 얼마일까';
const shot = (name: string) => (process.env.SHOT_DIR ? page.screenshot({ path: path.join(process.env.SHOT_DIR, `${name}.png`) }) : Promise.resolve());
const bodyBox = () => page.locator('#unified-generated-content');
const card = () => page.locator('#serp-rewrite-card');
const setAnswer = (answer: unknown) => app.evaluate((_electron, next) => { (globalThis as any).rewriteAnswer = next; }, answer);
const answer = () => app.evaluate(() => { (globalThis as any).releaseRewrite(); });

test.beforeAll(async () => {
  profile = await createElectronTestProfile('bln-serp-rewrite-');
  app = await electron.launch({
    args: ['-r', path.join(__dirname, 'offscreenWindowHook.cjs'), path.join(__dirname, '..', 'dist', 'main.js')],
    cwd: path.join(__dirname, '..'), env: { ...process.env, ...profile.env },
  });
  await app.evaluate(({ ipcMain }, lines) => {
    const handlers = (ipcMain as any)._invokeHandlers as Map<string, (...args: any[]) => unknown>;
    const world = globalThis as any;
    handlers.set('serp:benchmark', async () => ({
      ok: true,
      serpReport: { itemCount: 10, successCount: 8 },
      benchmark: { ourFinalScore: 63, serpAvgFinalScore: 71, serpMedianFinalScore: 71, ranking: 'below_median', summary: '상위 글보다 낮아요', strengths: [], topPriorityFix: ['값이 든 줄이 적어요'], signalGaps: [{ signal: '구체 수치(단위)', recommendation: 'improve', message: '값이 든 줄이 적어요' }] },
    }));
    handlers.set('serp:rewrite', async (event: any, request: any) => {
      world.rewriteRequest = request;
      event.sender.send('serp:rewriteStep', 2);
      const stopped = await new Promise((resolve) => { world.releaseRewrite = () => resolve(false); world.stopRewrite = () => resolve(true); });
      if (stopped) return { ok: false, stopped: true, error: '멈췄습니다' };
      if (world.rewriteAnswer) return world.rewriteAnswer;
      const swap = (text: string) => String(text || '').replace(lines.old, lines.next);
      const content = { ...request.content, introduction: swap(request.content.introduction), headings: request.content.headings.map((h: any) => ({ ...h, content: swap(h.content) })), bodyPlain: swap(request.content.bodyPlain) };
      return { ok: true, engine: 'agent-codex', status: 'changed', content, rivals: 7, titleIdea: lines.idea, added: ['한 달에 전기를 얼마나 쓰는지'], edits: [{ old: lines.old, next: lines.next }], before: { ours: 63, average: 71, ranking: 'below_median', fixes: [] }, after: { ours: 74, average: 71, ranking: 'near_median', fixes: [] } };
    });
    handlers.set('serp:rewriteStop', async () => { world.stopRewrite(); return { ok: true }; });
  }, { old: OLD_LINE, next: NEW_LINE, idea: IDEA });
  page = await waitForMainWindow(app);
  await expect(page.locator('#refresh-posts-list-btn')).toHaveAttribute('data-listener-added', 'true', { timeout: 45_000 });
  await page.locator('.tab-button[data-tab="unified"]').first().click();
});
test.afterAll(async () => { await closeElectronTestSession(app, profile); });
test.setTimeout(120_000);

/** The article as it stands after a generation: typed into the box, with the keyword it was written for. */
async function openComparison(): Promise<void> {
  await page.evaluate(({ body, title }) => {
    document.getElementById('serp-rewrite-card')?.remove();
    const put = (id: string, value: string) => { const box = document.getElementById(id) as HTMLInputElement; box.value = value; box.dispatchEvent(new Event('input', { bubbles: true })); };
    put('unified-generated-title', title);
    put('unified-generated-content', body);
    (window as any).__lastGeneratedContent = { body, title, keyword: '전기장판 전기요금', mode: 'seo', autoSerpResult: null };
    (document.getElementById('serp-benchmark-btn') as HTMLElement).style.display = 'inline-flex';
  }, { body: BODY, title: TITLE });
  await expect.poll(() => page.evaluate(() => ((window as any).currentStructuredContent?.headings || []).length)).toBe(2);
  await page.evaluate(() => (document.getElementById('serp-benchmark-btn') as HTMLButtonElement).click());
  await expect(page.locator('#serp-benchmark-modal .serp-rewrite-start')).toBeVisible();
}

test('one press mends the text in the box, says what changed, and one press puts it back', async () => {
  await openComparison();
  await page.locator('#serp-benchmark-modal .serp-rewrite-start').click();
  await expect(page.locator('#serp-benchmark-modal')).toBeHidden();
  await expect(card().locator('.serp-rewrite-step')).toContainText('3/4');
  await shot('rewrite_1_running');
  expect(await bodyBox().inputValue()).toContain(OLD_LINE);
  await answer();
  await expect(card()).toContainText('1곳을 고쳤어요');
  await expect(card().locator('.serp-rewrite-score')).toContainText('63점 → 74점');
  await expect(card()).toContainText('한 달에 전기를 얼마나 쓰는지');
  await expect.poll(() => bodyBox().inputValue()).toContain(NEW_LINE);
  const request = await app.evaluate(() => (globalThis as any).rewriteRequest);
  expect(request).toMatchObject({ keyword: '전기장판 전기요금', mode: 'seo', content: { selectedTitle: TITLE } });
  expect(request.content.headings.map((h: any) => h.title)).toEqual(['전기장판 소비전력 보는 자리', '전기장판 요금이 갑자기 뛰는 까닭']);
  const titles = () => page.evaluate(() => (window as any).currentStructuredContent.headings.map((h: any) => h.title));
  expect(await titles()).toEqual(['전기장판 소비전력 보는 자리', '전기장판 요금이 갑자기 뛰는 까닭']);
  await card().locator('summary').click();
  await expect(card().locator('del')).toHaveText(OLD_LINE);
  await shot('rewrite_2_done');
  const box = await card().boundingBox();
  const view = await page.evaluate(() => [innerWidth, innerHeight]);
  expect(box!.x + box!.width).toBeLessThanOrEqual(view[0]!);
  expect(box!.y + box!.height).toBeLessThanOrEqual(view[1]!);

  await card().locator('.serp-rewrite-title-use').click();
  await expect(page.locator('#unified-generated-title')).toHaveValue(IDEA);
  await card().locator('.serp-rewrite-undo').click();
  await expect.poll(() => bodyBox().inputValue()).toContain(OLD_LINE);
  expect(await bodyBox().inputValue()).not.toContain(NEW_LINE);
});

test('text typed meanwhile is not overwritten without a yes', async () => {
  await openComparison();
  await page.locator('#serp-benchmark-modal .serp-rewrite-start').click();
  await expect(card().locator('.serp-rewrite-step')).toBeVisible();
  await page.evaluate((body) => { const box = document.getElementById('unified-generated-content') as HTMLTextAreaElement; box.value = `${body}\n그사이 내가 쓴 줄입니다`; box.dispatchEvent(new Event('input', { bubbles: true })); }, BODY);
  await expect.poll(() => page.evaluate(() => JSON.stringify((window as any).currentStructuredContent.headings))).toContain('그사이 내가 쓴 줄');
  await answer();
  await expect(card()).toContainText('고친 글이 준비됐어요');
  expect(await bodyBox().inputValue()).toContain('그사이 내가 쓴 줄입니다');
  await card().locator('.serp-rewrite-use').click();
  await expect.poll(() => bodyBox().inputValue()).toContain(NEW_LINE);
  await card().locator('.serp-rewrite-undo').click();
  await expect.poll(() => bodyBox().inputValue()).toContain('그사이 내가 쓴 줄입니다');
});

test('stopping and a problem leave the text as it is, and the reason is shown', async () => {
  await openComparison();
  await page.locator('#serp-benchmark-modal .serp-rewrite-start').click();
  await card().locator('.serp-rewrite-stop').click();
  await expect(card()).toContainText('멈췄어요');
  await setAnswer({ ok: false, error: '고른 글쓰기 엔진이 연결되어 있지 않습니다.' });
  await openComparison();
  await page.locator('#serp-benchmark-modal .serp-rewrite-start').click();
  await expect(card().locator('.serp-rewrite-step')).toBeVisible();
  await answer();
  await expect(card()).toContainText('고른 글쓰기 엔진이 연결되어 있지 않습니다.');
  await expect(card().locator('.serp-rewrite-start')).toBeVisible();
  expect(await bodyBox().inputValue()).toBe(BODY);
});
