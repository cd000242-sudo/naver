import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { findEpisodes } from '../../spa/src/lib/classroom.mjs';
import { classroomModule } from '../prepare-classroom-gas.mjs';

const read = file => readFileSync(new URL('../../admin/' + file, import.meta.url), 'utf8');
const html = read('index.html');
const wrapper = html.slice(html.indexOf('const legacyPanelFetch ='), html.indexOf('let allCodes ='));
const lessons = findEpisodes('', '').map(({ lesson, course, number }) => ({
    id: lesson.id, title: lesson.title, course: course.title, number, seconds: lesson.seconds,
    impressions: 0, plays: 0, active: 0, completed: 0, dropouts: 0, exits: [],
}));
const empty = {
    ok: true, success: true, from: '2026-12-01', to: '2026-12-07', days: 7,
    generatedAt: '2026-12-06T15:01:00.000Z', startedAt: null, lessons,
};
const populated = {
    ...empty, startedAt: '2026-12-01T09:02:03.000Z',
    lessons: [
        { ...lessons[0], impressions: 18, plays: 11, completed: 4, active: 1, dropouts: 6,
            exits: [{ second: 61, count: 3 }, { second: 0, count: 1 }, { second: 59, count: 2 }] },
        { ...lessons[1], impressions: 2, plays: 1, completed: 1 },
        ...lessons.slice(2),
    ],
};

function setup(response, session = { token: 'test-only' }) {
    const events = {};
    const element = (id, dataset = {}) => ({
        id, dataset, textContent: '', innerHTML: '', hidden: true,
        addEventListener: (name, fn) => { events[id + name] = fn; },
        setAttribute(key, value) { this[key] = value; },
        getAttribute(key) { return this[key]; },
    });
    const periods = [1, 7, 30].map(days => element(String(days), { classroomDays: String(days) }));
    const nodes = new Map();
    const node = id => {
        if (!nodes.has(id)) nodes.set(id, element(id));
        return nodes.get(id);
    };
    const requests = [];
    const window = {
        document: { getElementById: node, querySelectorAll: () => periods },
        readAdminSession: () => session, GAS_URL: 'test-endpoint',
        fetch: async (url, init) => {
            const body = JSON.parse(init.body);
            requests.push({ url, method: init.method, body });
            const data = typeof response === 'function' ? await response(body.days) : response;
            return { ok: true, text: async () => JSON.stringify(data) };
        },
    };
    const context = vm.createContext({ ...window });
    context.window = context;
    vm.runInContext(read('shell-tools.js'), context, { filename: 'admin/shell-tools.js' });
    vm.runInContext(wrapper, context);
    vm.runInContext(read('classroom.js'), context, { filename: new URL('../../admin/classroom.js', import.meta.url).href });
    return {
        load: context.AdminClassroom.load, node, periods, requests,
        click: id => events[id + 'click'](),
        results: () => node('classroom-results').innerHTML,
        status: () => node('classroom-status').textContent,
        expand: index => {
            const button = element('toggle', { classroomLesson: String(index) });
            events['classroom-resultsclick']({ target: { closest: () => button } });
            return button;
        },
    };
}

test('강의 분석은 더 보기 밖에 있으며 관리자 메뉴에서만 불러온다', () => {
    assert.match(html.split('id="nav-more"')[0].split('id="dashboard"').pop(), /class="nav-item" data-tab="classroom" onclick="switchTab\('classroom'\)"><svg.*<span>강의 분석<\/span>/);
    assert.ok(html.indexOf('data-tab="classroom"') < html.indexOf('id="nav-more"'));
    assert.match(html, /id="tab-classroom"/);
    assert.match(html, /href="\/admin\/classroom.css"/);
    assert.match(html, /src="\/admin\/classroom.js"/);
    assert.match(read('shell.js'), /tabId === 'classroom'.*AdminClassroom.load\(\)/);
    assert.doesNotMatch(read('classroom.js'), /Storage|console\.|adminToken|ADMIN_TOKEN/);
    assert.deepEqual([...html.matchAll(/data-classroom-days="(\d+)"/g)].map(m => +m[1]), [1, 7, 30]);
    const screen = html.split('id="tab-classroom"')[1].split('id="tab-analytics"')[0];
    assert.match(screen, /완강률.*90%/);
    assert.match(screen, /5분/);
    assert.match(read('classroom.css'), /@container/);
});

test('기존 인증 래퍼가 관리자 POST 본문에만 토큰을 넣고 빈 강의도 모두 표시한다', async () => {
    const ui = setup(empty);
    assert.equal(ui.requests.length, 0);
    await ui.load();
    assert.deepEqual(ui.requests, [{ url: 'test-endpoint', method: 'POST',
        body: { action: 'classroom-dashboard', days: 7, adminToken: 'test-only' } }]);
    assert.equal(ui.results().match(/data-classroom-lesson=/g).length, 14);
    assert.match(ui.results(), /아직 .*기록이 없습니다/);
    assert.match(ui.results(), /—/);
    assert.doesNotMatch(ui.results(), /0%|NaN|Infinity|test-only/);
    assert.match(ui.status(), /2026-12-01.*2026-12-07/);
    assert.match(ui.status(), /00:01/);
    assert.equal(ui.node('classroom-refresh').disabled, false);
});

test('전체 비율은 합계로 계산하고 분 단위 분포와 정확한 초별 이탈을 함께 보여 준다', async () => {
    const ui = setup(populated);
    await ui.load();
    assert.match(ui.results(), /60%/); // 12 / 20
    assert.match(ui.results(), /41\.7%/); // 5 / 12
    assert.match(ui.results(), /61\.1%/); // 11 / 18
    assert.match(ui.results(), /36\.4%/); // 4 / 11
    assert.match(ui.results(), /01:01[^]*?3건/);
    assert.match(ui.status(), /첫 기록/);
    const toggle = ui.expand(0);
    assert.equal(toggle['aria-expanded'], 'true');
    const detail = ui.node('classroom-detail-0');
    assert.equal(detail.hidden, false);
    assert.match(detail.innerHTML, /00:00[^\d]+00:59[^\d]+3건/);
    assert.match(detail.innerHTML, /01:00[^\d]+01:59[^\d]+3건/);
    assert.match(detail.innerHTML, /00:00[^\d]+1건/);
    assert.match(detail.innerHTML, /00:59[^\d]+2건/);
    assert.match(detail.innerHTML, /01:01[^\d]+3건/);
    ui.expand(0);
    assert.equal(detail.hidden, true);
    ui.expand(1);
    assert.match(ui.node('classroom-detail-1').innerHTML, /이탈.*없습니다/);
});

test('실제 집계 결과로 강의별 노출·재생·완강·진행·이탈을 구분한다', async () => {
    const gas = {};
    vm.runInNewContext(classroomModule(), gas);
    const now = Date.parse(empty.generatedAt);
    const event = { id: lessons[0].id, played: true, closed: false, watched: 12, position: 74 };
    const rows = [
        { ...event, played: false, watched: 0, position: 0 },
        event,
        { ...event, watched: lessons[0].seconds },
        { ...event, closed: true },
    ].map((e, i) => [now, String(i), 1, JSON.stringify([e])]);
    const ui = setup(gas.classroomAggregate_(rows, 7, now));
    await ui.load();
    assert.match(ui.results(), /재생률<\/span><b>75%/);
    assert.match(ui.results(), /완강률<\/span><b>33\.3%/);
    assert.match(ui.results(), /진행 중 1건 제외/);
    ui.expand(0);
    assert.match(ui.node('classroom-detail-0').innerHTML, /01:14[^\d]+1건/);
});

test('마지막 초와 동률을 포함하고 서버에서 받은 제목을 안전하게 처리한다', async () => {
    const lesson = { ...lessons[1], title: '<img onerror="bad">', course: '<script>', impressions: 2,
        plays: 2, dropouts: 2, exits: [{ second: 960, count: 1 }, { second: 60, count: 1 }] };
    const ui = setup({ ...populated, lessons: [lesson] });
    await ui.load();
    assert.doesNotMatch(ui.results(), /<img|<script>/);
    assert.match(ui.results(), /&lt;img/);
    assert.match(ui.results(), /01:00.*외 1/);
    ui.expand(0);
    assert.match(ui.node('classroom-detail-0').innerHTML, /15:00[^\d]+16:00[^\d]+1건/);
});

test('기간을 빨리 바꿔도 최신 응답만 반영하고 새로고침은 선택 기간을 유지한다', async () => {
    let complete;
    const first = new Promise(resolve => { complete = resolve; });
    const ui = setup(days => days === 7 ? first : { ...populated, days });
    const delayed = ui.load();
    await ui.click('30');
    await ui.click('classroom-refresh');
    complete(empty);
    await delayed;
    assert.match(ui.results(), /41\.7%/);
    assert.equal(ui.periods[2]['aria-pressed'], 'true');
    assert.deepEqual(ui.requests.map(r => r.body.days), [7, 30, 30]);
    await ui.click('1');
    assert.equal(ui.periods[0]['aria-pressed'], 'true');
});

test('인증 실패와 잘못된 응답을 0건으로 오인하거나 원문에 담긴 정보를 노출하지 않는다', async () => {
    const missing = setup(empty, null);
    await missing.load();
    assert.equal(missing.requests.length, 0);
    assert.match(missing.status(), /로그인/);
    for (const response of [
        { error: 'Unauthorized' }, { error: '관리자 인증이 필요합니다.' },
        { ok: false, error: 'test-only' }, { ...empty, lessons: [] },
        { ...empty, lessons: [{ ...lessons[0], impressions: -1 }] },
        { ...empty, lessons: [{ ...populated.lessons[0], exits: [] }] },
        { ...empty, lessons: [{ ...lessons[0], exits: [{ second: 9999, count: 1 }] }] },
        () => { throw Error('test-only'); },
    ]) {
        const ui = setup(response);
        await ui.load();
        assert.match(ui.status(), /로그인|다시 시도/);
        assert.doesNotMatch(ui.status() + ui.results(), /test-only|재생률|NaN/);
        assert.equal(ui.node('classroom-refresh').disabled, false);
    }
});
