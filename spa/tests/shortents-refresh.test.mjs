import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { watchShortents, snapshotLabel, displayOpen, publicationStamp } from '../src/lib/shortentsRefresh.mjs';

test('비정상 발행 시각이 과거 숏텐츠를 최신으로 되살리지 않는다', () => {
    const builtAt = '2026-12-30T07:33:00Z';
    const publishTime = '2026-12-30T07:30:00Z';
    assert.equal(publicationStamp({builtAt,latest:{publishTime}}),publishTime);
    for (const bad of ['2027-01-01T18:30:00Z',null,'x']) {
        assert.equal(publicationStamp({builtAt,latest:{publishTime:bad}}),builtAt);
    }
});

test('KST 날짜 경계와 누락된 시각, 과거 목록의 펼침 상태는 최신 목록과 구분한다', () => {
    assert.match(snapshotLabel('2026-12-31T15:03:00Z'), /1월 1일 00:03/);
    assert.equal(snapshotLabel(null), '시각 미확인');
    assert.equal(snapshotLabel('broken'), '시각 미확인');
    assert.equal(displayOpen(true, true, false), false);
    assert.equal(displayOpen(true, false, true), true);
    assert.equal(displayOpen(false, false, true), false);
    assert.equal(displayOpen(false, true, false), true);
});

test('숨은 탭은 쉬고 복귀 시 갱신하며 실패·느린 응답·역순 자료로 결과를 지우지 않는다', async () => {
    const doc = new EventTarget();
    let time = 0;
    const received = [];
    const stamp = n => ({ builtAt: new Date(n * 1000).toISOString(), candidates: [] });
    let tick;
    let finish;
    let cancelled = false;
    let calls = 0;
    const snapshots = [stamp(10), { builtAt: null }, stamp(7), stamp(15)];
    const stop = watchShortents({
        doc, now: () => time, every: fn => { tick = fn; return () => { cancelled = true; }; },
        load: async () => snapshots[calls++] || new Promise(resolve => { finish = resolve; }),
        receive: item => received.push(item.builtAt),
    });
    const flush = () => new Promise(resolve => setImmediate(resolve));
    await flush();
    assert.deepEqual(received, [stamp(10).builtAt]);
    doc.hidden = true;
    time += 300000;
    tick();
    assert.equal(calls, 1);
    doc.hidden = false;
    doc.dispatchEvent(new Event('visibilitychange'));
    await flush();
    assert.equal(calls, 2);
    for (let i = 0; i < 3; i++) { time += 300000; tick(); await flush(); }
    assert.deepEqual(received, [stamp(10).builtAt, stamp(15).builtAt]);
    time += 300000;
    tick();
    assert.equal(calls, 5);
    stop();
    finish(stamp(18));
    await flush();
    doc.dispatchEvent(new Event('visibilitychange'));
    assert.equal(calls, 5);
    assert.equal(cancelled, true);
    assert.equal(received.length, 2);
});

test('두 숏텐츠 목록 모두 지연을 표시하고 앱 상태를 추측하지 않는다', () => {
    for (const name of ['Rising','Upcoming']) {
        const src = fs.readFileSync(new URL('../src/components/leword/Shortents' + name + 'Panel.tsx', import.meta.url), 'utf8');
        assert.match(src, /useShortentsSnapshot/);
        assert.match(src, /갱신 지연/);
        assert.doesNotMatch(src, /앱이 꺼져 있어|방금 등장/);
    }
});
