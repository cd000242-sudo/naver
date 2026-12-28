// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { instructionTitleOf } from '../content/instructionTitle';
import { TODAY_HOME_REQUEST_MAX, todayHomeAgo, todayHomeGroups, todayHomeMarkUsed, todayHomeOrder, todayHomeRequest, todayHomeUsed, todayHomeWhen } from '../renderer/modules/todayHomeData.js';
import { TODAY_HOME_PAGE_SIZE, todayHomeListHtml, todayHomeTabsHtml } from '../renderer/modules/todayHomeView.js';
import { initTodayHomeBoard } from '../renderer/modules/todayHomeBoard.js';
import { todayHomeAngleOf as angleOf, todayHomeStoryOf as storyOf } from './todayHomeFixture';

/** [2026-12-28 사장님] "달력은 안 쓰는 것 같은데 … 홈판 키워드를 카테고리별로", "각도를 여러 개로 쪼개서 보여 주고". */
const NOW = Date.parse('2026-12-28T05:00:00Z');
beforeEach(() => { localStorage.clear(); document.body.innerHTML = ''; });

describe('오늘의 홈판 — 순서와 묶음', () => {
  const many = Array.from({ length: 12 }, (_, i) => storyOf(`s${i}`, { tier: i < 6 ? 0 : 1 }));
  it('잰 순서가 먼저고, 같은 순서 안에서는 PC 마다 다르며, 한 PC 에서는 늘 같다', () => {
    const one = todayHomeOrder(many, 'aaaa').map((item) => item.id), two = todayHomeOrder(many, 'bbbb').map((item) => item.id);
    expect(one).toEqual(todayHomeOrder([...many].reverse(), 'aaaa').map((item) => item.id));
    expect(one).not.toEqual(two);
    expect(todayHomeOrder(many, 'aaaa').map((item) => item.tier)).toEqual([0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1]);
  });
  it('각도를 다 쓴 글감은 맨 뒤로 간다', () => {
    const [first] = todayHomeOrder(many, 'aaaa');
    const used = new Set(first.angles.map((angle) => `${first.id}|${angle.kind}`));
    expect(todayHomeOrder(many, 'aaaa', used).at(-1)?.id).toBe(first.id);
  });
  it('쓴 표시는 일주일이 지나면 지워지고, 깨진 기록은 새로 시작한다', () => {
    todayHomeMarkUsed('old|돈과 값', NOW - 8 * 86400_000);
    todayHomeMarkUsed('new|돈과 값', NOW);
    expect([...todayHomeUsed(NOW)]).toEqual(['new|돈과 값']);
    localStorage.setItem('todayHome.used', '{깨짐');
    expect(todayHomeUsed(NOW).size).toBe(0);
  });
  it('분야는 정해진 순서로 서고 글감이 없는 분야는 안 보인다', () => {
    expect(todayHomeGroups([storyOf('a', { group: '건강' }), storyOf('b', { group: '연예·방송' }), storyOf('c', { group: '새 분야' })]).map((group) => group.name)).toEqual(['연예·방송', '건강', '새 분야']);
  });
  it('시각은 사람이 읽는 말로 적는다', () => {
    expect(todayHomeAgo('2026-12-28T00:00:00Z', NOW)).toBe('5시간 전 소식');
    expect(todayHomeAgo('2026-12-27T03:00:00Z', NOW)).toBe('어제 나온 소식');
    expect(todayHomeWhen('엉뚱한 값')).toBe('');
  });
});

describe('오늘의 홈판 — 지시문', () => {
  it('고른 제목은 글쓰기가 읽는 모양으로 맨 앞에 서고, 실제로 그 제목으로 읽힌다', () => {
    const angle = angleOf(), text = todayHomeRequest(angle, angle.titles[0]);
    expect(text.startsWith('[제목]\n50억 박동원 보내고 받은 건 5억\n- 이 제목으로 씁니다\n\n[소재]\n박동원 보상선수 현금 5억\n박동원이')).toBe(true);
    expect(instructionTitleOf({ customPrompt: text, metadata: { keywords: [angle.keyword] } } as never).title).toBe(angle.titles[0]);
    expect(todayHomeRequest(angle, '')).not.toContain('[제목]');
  });
  it('적어 둔 부탁은 앞에 남기고, 칸을 넘으면 뒤쪽 묶음부터 통째로 뺀다', () => {
    expect(todayHomeRequest(angleOf(), '제목', '존댓말로 써 주세요').startsWith('존댓말로 써 주세요\n\n[제목]')).toBe(true);
    const text = todayHomeRequest(angleOf(), '제목', '가'.repeat(1880));
    expect(text.length).toBeLessThanOrEqual(TODAY_HOME_REQUEST_MAX);
    expect(text).toContain('[이 글의 각도]');
    expect(text).not.toContain('[사진]');
  });
});

describe('오늘의 홈판 — 화면', () => {
  it('전체에서는 분야마다 하나, 분야를 고르면 여섯 개씩 보인다', () => {
    const stories = [...Array.from({ length: 7 }, (_, i) => storyOf(`s${i}`)), storyOf('h', { group: '건강' })];
    const all = todayHomeListHtml(stories, '전체', 5, new Set(), NOW), one = todayHomeListHtml(stories, '스포츠·게임', TODAY_HOME_PAGE_SIZE, new Set(), NOW);
    expect(all.match(/today-home-card"/g)).toHaveLength(2);
    expect(all).toContain('7개 모두 보기');
    expect(one.match(/today-home-card"/g)).toHaveLength(6);
    expect(one).toContain('1개 더 보기');
    expect(one.match(/바로 발행하기<\/button>/g)).toHaveLength(12);
    // Every card has a picture place that says which topic it is and shows the topic's own words until the picture is there.
    expect(one.match(/class="today-home-photo" data-photo-of="s\d"><b>[^<]+<\/b>/g)).toHaveLength(6);
    expect(todayHomeTabsHtml(stories, '건강')).toContain('data-group="건강" aria-selected="true"');
  });
  it('받은 글은 그대로 적지 않고 기호를 바꿔 적는다', () => {
    const html = todayHomeListHtml([storyOf('x', { seen: '"><img src=x onerror=alert(1)>' })], '전체', 5, new Set(), NOW);
    expect(html).not.toContain('<img');
  });
  it('점수나 확률은 어디에도 적지 않는다', () => {
    expect(todayHomeListHtml([storyOf('x')], '전체', 5, new Set(), NOW)).not.toMatch(/확률|점수|%/);
  });

  const board = '<button class="tab-button" data-tab="main"></button><section id="today-home"><p id="today-home-when"></p><button id="today-home-reload"></button><button id="today-home-calendar-btn">달력 · 메모</button><div id="today-home-board"><div id="today-home-tabs"></div><div id="today-home-list"></div></div></section><section id="today-home-calendar" hidden></section>';
  const settle = () => new Promise((resolve) => { setTimeout(resolve, 0); });
  it('앱을 켜면 글감을 불러오고, 분야를 고르고, 달력을 열고 닫을 수 있다', async () => {
    document.body.innerHTML = board;
    const getHomefeedToday = vi.fn(async () => ({ success: true, board: { generatedAt: '2026-12-28T02:30:00Z', stories: [storyOf('a'), storyOf('b', { group: '건강' })] } }));
    (window as any).api = { getHomefeedToday };
    initTodayHomeBoard();
    await settle();
    const el = (id: string) => document.getElementById(id) as HTMLElement;
    expect(el('today-home-list').querySelectorAll('.today-home-card')).toHaveLength(2);
    expect(el('today-home-when').textContent).toContain('새로 고침');
    (el('today-home-tabs').querySelector('[data-group="건강"]') as HTMLElement).click();
    expect(el('today-home-list').querySelectorAll('.today-home-card')).toHaveLength(1);
    el('today-home-calendar-btn').click();
    expect([el('today-home-board').hidden, el('today-home-calendar').hidden, el('today-home-calendar-btn').textContent]).toEqual([true, false, '홈판 글감 보기']);
    el('today-home-calendar-btn').click();
    expect([el('today-home-board').hidden, el('today-home-calendar').hidden]).toEqual([false, true]);
    getHomefeedToday.mockResolvedValueOnce({ success: false, message: '글감을 받지 못했습니다' } as never);
    el('today-home-reload').click();
    await settle();
    expect(getHomefeedToday).toHaveBeenLastCalledWith(true);
    expect(el('today-home-list').querySelectorAll('.today-home-card')).toHaveLength(1);
    expect(el('today-home-when').textContent).toMatch(/^글감을 받지 못했습니다\. 아래는 12월 28일 \d+시 \d+분 글감입니다\.$/);
  });
});

describe('오늘의 홈판 — 연결', () => {
  const read = (file: string) => readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  it('모듈이 모두 묶이고, 창구가 양쪽에 등록되고, 달력과 메모는 그대로 남아 있다', () => {
    const copy = read('scripts/copy-static.mjs'), html = read('public/index.html');
    for (const name of ['Data', 'View', 'BlogCategories', 'Apply', 'SheetView', 'Sheet', 'Board']) expect(copy).toContain(`'todayHome${name}.js'`);
    expect(read('src/preload.ts')).toContain("ipcRenderer.invoke('homefeed:today'");
    expect(read('src/main.ts')).toContain('registerHomefeedTodayHandlers();');
    expect(read('src/renderer/renderer.ts')).toContain('initTodayHomeBoard();');
    expect(html).toContain('data-tab="main">🏠 오늘의 홈판</button>');
    for (const id of ['current-time', 'current-date', 'calendar-widget']) expect(html).toContain(`id="${id}"`);
    expect(html.indexOf('id="today-home-calendar" hidden')).toBeLessThan(html.indexOf('id="calendar-widget"'));
  });
});
