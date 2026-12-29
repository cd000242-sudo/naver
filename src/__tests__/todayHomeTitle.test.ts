// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { instructionTitleOf } from '../content/instructionTitle';
import { todayHomeFillPublishTab } from '../renderer/modules/todayHomeApply.js';
import { todayHomeForgetTitle, todayHomeSearchWord } from '../renderer/modules/todayHomeTitle.js';
import { initTodayHomeRun, TODAY_HOME_PUBLISHED_EVENT } from '../renderer/modules/todayHomeRun.js';
import { todayHomeOpenSheet } from '../renderer/modules/todayHomeSheet.js';
import { el, todayHomeMine as mine, todayHomeStage, todayHomeStoryOf as storyOf } from './todayHomeFixture';

/** [2026-12-29 사장님] "발행화면에서 손보기 하면 키워드에 제목을 선택한 대로 들어가고, 이 키워드로 제목 바로 사용하기를 자동으로 체크하도록". */
const story = storyOf('a'), angle = story.angles[0];
const TITLE = angle.titles[0];
const pick = (over = {}) => ({ story, angle, title: TITLE, blogCategories: mine, blogCategory: '야구 이야기', imageEngine: 'collect-photos', publishMode: 'publish' as const, ...over });
const byHand = (over = {}) => todayHomeFillPublishTab(pick({ titleInKeyword: true, ...over }));
const box = () => el('unified-keywords');
const request = () => el<HTMLTextAreaElement>('unified-extra-request').value;
const boxes = () => ['keyword-as-title', 'fullauto-keyword-as-title'].map((id) => el(id).checked);
const type = (text: string) => { box().value = text; box().dispatchEvent(new Event('input', { bubbles: true })); };
const toggle = (id: string, on: boolean) => { el(id).checked = on; el(id).dispatchEvent(new Event('change', { bubbles: true })); };
const settle = (ms = 0) => new Promise((resolve) => { setTimeout(resolve, ms); });

beforeEach(() => { todayHomeStage(); todayHomeForgetTitle(); });
initTodayHomeRun();

describe('손보기 = 고른 제목이 키워드 칸에, 「그대로 제목」은 켜진 채로', () => {
  it('고른 제목이 들어가고 체크가 켜지며, 자료를 찾는 말은 원래 키워드로 남는다', async () => {
    const applied = await byHand();
    expect([box().value, ...boxes()]).toEqual([TITLE, true, true]);
    expect(applied.keyword).toBe(TITLE);
    expect(todayHomeSearchWord(TITLE)).toBe(angle.keyword);
    expect(todayHomeSearchWord('다른 글 제목')).toBe('');
    expect(box().dataset.keywordOriginValue).toBe(angle.keyword);
  });
  it('멈춘 풀오토를 이어 갈 때처럼 원래 키워드가 칸에 돌아와도, 지시문의 고른 제목은 남아 그 제목으로 쓴다', async () => {
    await byHand();
    type(angle.keyword);
    expect(instructionTitleOf({ customPrompt: request(), metadata: { keywords: [angle.keyword] } } as never).title).toBe(TITLE);
  });
  it('다중계정 발행도 해시태그와 키워드에는 제목이 아니라 찾는 말을 넘긴다', () => {
    const handlers = readFileSync('src/renderer/modules/publishingHandlers.ts', 'utf8');
    const settings = handlers.slice(handlers.indexOf('const mainSettings = {'), handlers.indexOf('const rawScheduleDate = mainSettings'));
    expect(settings).toContain('keywords: todayHomeSearchWord(');
  });
  it('「앱이 새로 짓게」를 고르거나 바로 발행하면 지금처럼 키워드가 들어가고 체크는 꺼져 있다', async () => {
    toggle('keyword-as-title', true);
    toggle('fullauto-keyword-title-prefix', true);
    await byHand({ title: '' });
    expect([box().value, ...boxes(), el('fullauto-keyword-title-prefix').checked]).toEqual([angle.keyword, false, false, false]);
    await byHand();
    await todayHomeFillPublishTab(pick());
    expect([box().value, ...boxes()]).toEqual([angle.keyword, false, false]);
    expect(todayHomeSearchWord(TITLE)).toBe('');
  });
  it('제목을 조금 고치면 지시문의 제목도 따라 바뀌고, 찾는 말은 그대로다', async () => {
    await byHand();
    type('50억 박동원 보내고, 두산에서 받은 건 5억$&');
    expect(request()).toContain('[제목]\n50억 박동원 보내고, 두산에서 받은 건 5억$&\n- 이 제목으로 씁니다');
    expect(request()).not.toContain(TITLE);
    expect(todayHomeSearchWord(box().value)).toBe(angle.keyword);
    expect(boxes()).toEqual([true, true]);
  });
  it('다른 주제를 적거나 칸을 비우면 체크가 꺼져 다음 글에 남지 않는다', async () => {
    await byHand();
    type('겨울 제철 굴 손질법');
    expect([...boxes(), todayHomeSearchWord(TITLE)]).toEqual([false, false, '']);
    await byHand();
    type('');
    expect(boxes()).toEqual([false, false]);
  });
  it('체크를 끄면 원래 키워드로 돌아가고, 다시 켜면 그 제목이 돌아온다', async () => {
    await byHand();
    toggle('keyword-as-title', false);
    expect([box().value, ...boxes()]).toEqual([angle.keyword, false, false]);
    expect(request()).not.toContain('이 제목으로 씁니다');
    expect(request()).toContain('[소재]');
    toggle('keyword-as-title', true);
    expect([box().value, ...boxes()]).toEqual([TITLE, true, true]);
    expect(request()).toContain(`[제목]\n${TITLE}\n- 이 제목으로 씁니다\n\n[소재]`);
    // The other option of the same pair switches ours off without telling (renderer.ts), so its own change is read.
    el('keyword-as-title').checked = false;
    toggle('keyword-title-prefix', true);
    expect([box().value, ...boxes(), el('keyword-title-prefix').checked]).toEqual([angle.keyword, false, false, true]);
  });
  it('사람이 직접 켜 둔 체크는 건드리지 않는다', () => {
    type('내가 쓴 제목');
    toggle('keyword-as-title', true);
    type('내가 쓴 다른 제목');
    expect(el('keyword-as-title').checked).toBe(true);
  });
  it('발행이 끝나면 쓴 각도로 표시되고 체크가 꺼진다 — 반자동은 키워드를 따로 알려 주지 않는다', async () => {
    for (const keywords of [undefined, angle.keyword, TITLE]) {
      const done = vi.fn();
      todayHomeStage();
      todayHomeOpenSheet(story, angle, done);
      await settle();
      el<HTMLElement>('today-home-sheet').querySelector<HTMLElement>('[data-act="fill"]')!.click();
      await settle(400);
      expect([box().value, ...boxes()]).toEqual([TITLE, true, true]);
      window.dispatchEvent(new CustomEvent(TODAY_HOME_PUBLISHED_EVENT, { detail: { keywords } }));
      expect(done).toHaveBeenCalledTimes(1);
      expect(boxes()).toEqual([false, false]);
    }
  });
});

describe('글쓰기가 원래 키워드로 자료를 찾는다', () => {
  const read = (path: string) => readFileSync(`src/renderer/${path}`, 'utf8');
  it('반자동 · 풀오토 · 노출 추적이 모두 제목이 아니라 찾는 말을 쓴다', () => {
    expect(read('modules/contentGeneration.ts')).toContain('normalizeKeywordsForGeneration(title, todayHomeSearchWord(keywords) || keywords)');
    expect(read('modules/publishingHandlers.ts')).toMatch(/const titledWord = todayHomeSearchWord\(typedKeywords[^)]*\);\s+const keywords = titledWord \|\| typedKeywords;/);
    expect(read('modules/publishingHandlers.ts')).toContain('const faKeywordAsTitle = !titledWord &&');
    expect(read('renderer.ts')).toMatch(/resolveTrackingKeyword[\s\S]{0,400}todayHomeTrackedWord\(/);
  });
});
