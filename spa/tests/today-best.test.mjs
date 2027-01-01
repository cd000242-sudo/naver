import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import { createRequire } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { bestTopic, countBest, MONEY_TOPIC, moneyFirst, parseBest, volumeText } from '../src/lib/todayBest.mjs';

const require = createRequire(import.meta.url);
const NOW = Date.parse('2027-01-02T05:00:00+09:00');
const row = (keyword, more = {}) => ({ keyword, want: `${keyword} 언제 어떻게 하나`, kind: 'season', why: '작년에는 이 무렵부터 2주 동안 검색이 3.4배로 늘었습니다', volume: 1000, docs: null, weeks: [1, 2, 3], also: ['같이 쓸 말'], day: 1, ...more });
const file = { schemaVersion: 1, builtAt: '2027-01-01T19:20:00Z', topics: [
  { topic: MONEY_TOPIC, rows: [row('연말정산 기간'), row('자동차세 연납신청', { about: true, volume: 18_330 }), row('부가세 신고기간'), row('막힌 말'), row('국민연금 인상률', { day: 2 })], still: [row('청년문화패스', { day: 3 })] },
  { topic: '국내여행', rows: [row('27년 설 기차표 예매', { kind: 'rising' })], still: [] },
] };
const seat = (kind, small = null) => ({ seat: kind, week: 2, wrote: 5, newest: 1, small, at: '2027-01-01T18:00:00Z' });
const seats = new Map([['막힌 말', seat('shut')], ['부가세 신고기간', seat('open', { age: 1, visitors: 120 })]]);

test('the list of another day is not shown as today, and a broken row is left out', () => {
  assert.equal(parseBest(file, NOW).topics.length, 2);
  assert.equal(parseBest(file, NOW + 48 * 3_600_000), null);
  assert.equal(parseBest(null, NOW), null);
  assert.equal(parseBest({ ...file, topics: [{ topic: '경제', rows: [{ keyword: '이유 없음' }] }] }, NOW), null);
});

test('a first page that new posts cannot enter is left out, and one a small blog entered moves up a few places only', () => {
  const { rows } = bestTopic(parseBest(file, NOW), MONEY_TOPIC, seats);
  assert.deepEqual(rows.map(({ keyword }) => keyword), ['부가세 신고기간', '연말정산 기간', '자동차세 연납신청', '국민연금 인상률']);
  const long = { ...file, topics: [{ topic: MONEY_TOPIC, rows: ['연말정산', '민생지원금', '자동차세 연납', '부가세', '실업급여', '톤틴연금'].map((word) => row(word)), still: [] }] };
  const moved = bestTopic(parseBest(long, NOW), MONEY_TOPIC, new Map([['톤틴연금', seat('open', { age: 3, visitors: 163 })]])).rows.map(({ keyword }) => keyword);
  assert.deepEqual(moved, ['연말정산', '민생지원금', '자동차세 연납', '톤틴연금', '부가세', '실업급여']);
});

test('money leads the topics, a topic without a list counts zero, and a size from the trend says 약', () => {
  assert.deepEqual(moneyFirst([{ topic: '영화' }, { topic: MONEY_TOPIC }, { topic: '음악' }]).map(({ topic }) => topic), [MONEY_TOPIC, '영화', '음악']);
  assert.equal(countBest(parseBest(file, NOW), '음악'), 0);
  assert.equal(countBest(null, '음악'), 0);
  assert.equal(volumeText({ volume: 18_330, about: true }), '약 18,000');
  assert.equal(volumeText({ volume: 102_000 }), '102,000');
  assert.equal(volumeText({ volume: null }), '—');
});

const translated = new Map();
function load(path, hooks, unlocked) {
  const url = new URL(path, import.meta.url);
  if (!translated.has(url.href)) translated.set(url.href, ts.transpileModule(fs.readFileSync(url, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020 } }).outputText);
  const output = { exports: {} };
  new Function('require', 'module', 'exports', translated.get(url.href))((id) => {
    if (id === 'react' && hooks) return hooks;
    if (id.endsWith('.css')) return {};
    if (id === './LicenseGate') return { default: () => React.createElement('aside', null, 'LICENSE_REQUIRED'), isUnlocked: () => unlocked };
    if (id.startsWith('.')) for (const ext of ['', '.tsx', '.ts']) { const found = new URL(`${id}${ext}`, url); if (fs.existsSync(found) && fs.statSync(found).isFile()) return load(found, undefined, unlocked); }
    return require(id);
  }, output, output.exports);
  return output.exports;
}
const list = (unlocked, topic = MONEY_TOPIC) => renderToStaticMarkup(React.createElement(load('../src/components/leword/seat/TodayBest.tsx', undefined, unlocked).default, { board: parseBest(file, NOW), topic, seats, unlocked }));

test('each word shows the question, the measured reason and the first page; a guest sees three', () => {
  const html = list(true);
  for (const words of ['오늘 쓸 말 <b>4</b>', '연말정산 기간 언제 어떻게 하나?', '3.4배로 늘었습니다.', '하루 120명 오는 블로그가', '약 18,000', '아직 오르는 말 1개', '오늘 새로 올라온 말이 3개입니다']) assert.ok(html.includes(words), words);
  assert.equal((html.match(/is-today/g) ?? []).length, 3);
  assert.doesNotMatch(html, /막힌 말|보장|NaN/);
  const guest = list(false);
  assert.equal((guest.match(/search\.naver\.com/g) ?? []).length, 3);
  assert.match(guest, /로그인하면 1개가 더 보입니다/);
  assert.doesNotMatch(guest, /국민연금 인상률/);
});

test('a topic without a word for today says so', () => assert.match(list(true, '음악'), /새로 쓸 이유가 확인된 말이 없습니다/));

/** The board keeps its states in this order: data first, the short list last. */
function board(unlocked, best) {
  const data = { builtAt: '2027-01-01T19:20:00Z', keep: 100, perTopic: 200, topics: ['음악', MONEY_TOPIC].map((topic) => ({ topic, rows: [1, 2, 3, 4, 5].map((n) => ({ keyword: `${topic} 전체 자료 ${n}`, searchVolume: 2000, documentCount: 1000, ratio: 2, depth: 1, comp: null, source: 'hint' })) })) };
  let index = 0;
  const hooks = { ...React, useState: (initial) => { const at = index; index += 1; return [at === 0 ? data : at === 9 ? best : typeof initial === 'function' ? initial() : initial, () => {}]; }, useEffect: () => {}, useMemo: (make) => make() };
  return renderToStaticMarkup(React.createElement(load('../src/components/leword/TodayPicksBoard.tsx', hooks, unlocked).default, { onTopicChange: () => {}, nowMs: NOW }));
}

test('the short list leads the page and the full board is folded under it; without the file the page is as before', () => {
  const html = board(true, parseBest(file, NOW));
  assert.ok(html.indexOf('오늘 쓸 말 <b>') < html.indexOf('<details class="tb-all">'));
  assert.ok(html.indexOf('<details class="tb-all">') < html.indexOf(`${MONEY_TOPIC} 전체 자료 1`));
  assert.equal((html.match(/aria-label="주제"/g) ?? []).length, 1);
  assert.match(html, /음악<b>0<\/b>/);
  const before = board(true, null);
  assert.doesNotMatch(before, /tb-all|오늘 쓸 말/);
  assert.match(before, /음악<b>5<\/b>/);
});

test('a guest still meets the door outside the folded board', () => {
  const html = board(false, parseBest(file, NOW));
  assert.ok(html.indexOf('LICENSE_REQUIRED') > html.lastIndexOf('</details>'));
});

test('every word carries its own writing instruction: the question first, then the words searched around it', () => {
  const { bestPlan } = load('../src/lib/bestPlan.ts', undefined, true);
  const known = bestPlan(row('자동차세 연납신청', { want: '자동차세 연납은 언제 신청하나', also: ['자동차세 연납 할인율', '위택스 납부'] }), MONEY_TOPIC);
  assert.ok(known.reader && known.revisit);
  for (const words of ['[사람들이 찾는 말]\n자동차세 연납신청', '첫 문단에서 답할 질문: 자동차세 연납은 언제 신청하나?', '1) 자동차세 연납 할인율\n2) 위택스 납부', '본문에 검색 통계를 넣지 않습니다']) assert.ok(known.prompt.includes(words), words);
  const plain = bestPlan(row('톤틴연금보다 낯선 말', { also: [], own: true }), MONEY_TOPIC.slice(0, 2));
  assert.ok(plain.prompt.includes('[내 경험: 무엇을 적을지]'));
  for (const words of ['읽는 사람:', '확인 전에는 결론을']) assert.ok(!bestPlan(row('낯선말'), '취미').prompt.includes(words), words);
  assert.equal((list(true).match(/글 방향<\/button>/g) ?? []).length, 4);
});
