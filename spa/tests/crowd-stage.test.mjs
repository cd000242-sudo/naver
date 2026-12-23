import test from 'node:test';
import assert from 'node:assert/strict';
import { CROWD_MAX, crowdSpots, perPost, stageLink, stageRows, stageShareText, wantedKeyword } from '../src/lib/crowdStage.mjs';

const row = (keyword, searchVolume, documentCount) => ({ keyword, searchVolume, documentCount });
const area = { width: 760, height: 560 };
const paper = { x: 380, y: 280, width: 320, height: 210 };

test('stage: the biggest crowd leads, thin keywords stay off, the same word is shown once', () => {
    const rows = [row('ㄱ', 1000, 999), row('ㄴ', 20810, 132), row('ㄷ', 31940, 654), row('ㄹ', 2440, 107), row('ㄴ', 5, 1)];
    assert.deepEqual(stageRows(rows).map((r) => r.keyword), ['ㄴ', 'ㄷ', 'ㄹ']);
});

test('stage: on a thin day the best three are still shown, and nothing is shown without rows', () => {
    const rows = [row('ㄱ', 100, 99), row('ㄴ', 300, 99), row('ㄷ', 200, 99), row('ㄹ', 50, 99)];
    assert.deepEqual(stageRows(rows).map((r) => r.keyword), ['ㄴ', 'ㄷ', 'ㄱ']);
    assert.deepEqual(stageRows([]), []);
});

test('stage: a shared link puts its keyword first; an unknown one changes nothing', () => {
    const rows = [row('ㄱ', 1000, 9), row('ㄴ', 9000, 9), row('ㄷ', 8000, 9), row('ㄹ', 7000, 9)];
    assert.equal(stageRows(rows, 'ㄱ')[0].keyword, 'ㄱ');
    assert.equal(stageRows(rows, 'ㄱ').length, 4);
    assert.equal(stageRows(rows, '없는 말')[0].keyword, 'ㄴ');
});

test('crowd: exactly as many people as the figure, none on the paper, none outside', () => {
    for (const [w, h, p] of [[760, 560, paper], [390, 420, { x: 195, y: 210, width: 250, height: 170 }]]) {
        for (const count of [5, 49, 156, 540, 600]) {
            const { spots, step } = crowdSpots(count, { width: w, height: h }, p);
            assert.equal(spots.length, count, `${count} on ${w}`);
            assert.ok(step >= 8, `room ${step} for ${count} on ${w}`);
            for (const { x, y } of spots) {
                assert.ok(x > 0 && x < w && y > 0 && y < h, 'inside');
                assert.ok(!(Math.abs(x - p.x) < p.width / 2 && Math.abs(y - p.y) < p.height / 2), 'off the paper');
            }
        }
    }
    assert.equal(crowdSpots(5000, area, paper).spots.length, CROWD_MAX);
});

test('crowd: a small crowd stays close to the paper and the picture repeats', () => {
    const far = (n) => Math.max(...crowdSpots(n, area, paper).spots.map((s) => Math.hypot(s.x - paper.x, s.y - paper.y)));
    assert.ok(far(12) < far(156));
    assert.deepEqual(crowdSpots(49, area, paper), crowdSpots(49, area, paper));
});

test('share: the text carries the measured figures and the link opens the same keyword', () => {
    const it = row('황인수 페레이라 제압', 20810, 132);
    assert.match(stageShareText(it), /20,810번.*132개/s);
    assert.match(stageShareText(it), /156번꼴/);
    assert.equal(wantedKeyword(new URL(stageLink(it.keyword)).search), it.keyword);
    assert.equal(wantedKeyword(''), '');
});
