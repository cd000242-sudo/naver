import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { compileFunction } from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const filename = fileURLToPath(new URL('../src/components/trial/TrialCards.tsx', import.meta.url));
const src = fs.readFileSync(filename, 'utf8');
const code = ts.transpileModule(src, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020,
} }).outputText;
const load = compileFunction(code, ['require', 'module', 'exports', 'navigator'], { filename });
const item = {
  keyword: '제주 숙소', category: '국내여행', suggestedTitle: '제주 숙소, 예약 전에 확인할 조건',
  reason: '내 글과 같은 국내여행 주제예요. 월 검색량 1,234회 · 문서 150건',
  searchVolume: 1234, documentCount: 150, outline: ['위치와 이동 경로', '취소 조건'],
};

// Capture the handlers on the real rendered buttons, without a browser or external clipboard.
function render(items, extra = {}) {
  const buttons = [], copied = [], tracked = [];
  const jsx = require('react/jsx-runtime');
  const intercept = fn => (type, props, key) => {
    if (type === 'button') buttons.push(props);
    return fn(type, props, key);
  };
  const output = { exports: {} };
  const local = id => id === 'react/jsx-runtime'
    ? { ...jsx, jsx: intercept(jsx.jsx), jsxs: intercept(jsx.jsxs) } : require(id);
  load(local, output, output.exports, { clipboard: { writeText: async value => copied.push(value) } });
  const html = renderToStaticMarkup(React.createElement(output.exports.default,
    { items, busy: false, onTrack: value => tracked.push(value), tracked: [], ...extra }));
  const action = text => buttons.find(button => button['aria-label']?.includes(text));
  return { html, copied, tracked, action };
}

test('개인화 제목과 추천 근거를 먼저 표시하고, 지표는 한 번만 표시한다', () => {
  const { html } = render([item], { compact: true });
  assert.ok(html.includes(item.suggestedTitle));
  assert.ok(html.indexOf(item.suggestedTitle) < html.indexOf('내 글과 같은'));
  assert.ok(html.indexOf('내 글과 같은') < html.indexOf('월 검색량'));
  assert.equal(html.match(/1,234/g)?.length, 1);
  for (const label of ['국내여행', '150건', '<details', '<summary', '위치와 이동 경로', '자동화 추가 요청사항']) {
    assert.ok(html.includes(label), label);
  }
  assert.doesNotMatch(html, /달성|보장|예상 순위|undefined|NaN/);
});

test('키워드와 제안 제목과 실제 추가 요청사항을 따로 복사하고 키워드만 추적한다', async () => {
  const request = '숙소별로 예약 조건을 정리해 주세요.\n근거를 함께 남겨 주세요.';
  const { copied, action, tracked } = render([{ ...item, request, matchedTitle: '다른 글' }]);
  for (const label of ['키워드 복사', '제목 복사', '자동화 추가 요청사항 복사']) await action(label).onClick();
  assert.deepEqual(copied, [item.keyword, item.suggestedTitle, request]);
  action('순위 추적').onClick();
  assert.deepEqual(tracked, [item.keyword]);
  assert.equal(render([item], { busy: true }).action('순위 추적').disabled, true);
  assert.equal(render([item], { tracked: ['제주  숙소'] }).action('추적 중').disabled, true);
  assert.equal(render([item], { tracked: ['제주·숙소'] }).action('추적 중').disabled, true);
});

test('발행한 제목을 다시 제안하지 않고, 목차에 근거한 글쓰기 요청을 만든다', async () => {
  const same = { ...item, matchedTitle: item.suggestedTitle, title: item.suggestedTitle };
  const { action, copied } = render([same]);
  await action('제목 복사').onClick();
  await action('자동화 추가 요청사항 복사').onClick();
  assert.notEqual(copied[0], same.matchedTitle);
  assert.ok(copied[0].includes(item.keyword));
  for (const label of [item.keyword, ...item.outline, '출처']) assert.ok(copied[1].includes(label), label);
  assert.doesNotMatch(copied[1], /1,234|150건|보장|undefined|NaN/);
});

test('실측 0과 미확인·집계 상한을 구분하며 안전한 HTTPS 링크만 제공한다', () => {
  const safe = { ...item, reason: '', searchVolume: 0, documentCount: null, sourceUrl: 'https://blog.naver.com/demo/123' };
  const { html } = render([safe]);
  assert.ok(html.includes('0회'));
  assert.ok(html.includes('미확인'));
  assert.ok(html.includes('href="https://blog.naver.com/demo/123"'));
  assert.match(html, /target="_blank" rel="noopener noreferrer"/);
  assert.ok(render([{ ...safe, manyPosts: true }]).html.includes('200건 이상'));
  for (const sourceUrl of ['javascript:alert(1)', 'https://user:pass@example.org', 'http://example.com',
    'https://127.0.0.1/', 'https://localhost/', '//blog.naver.com', 'data:text/html,test']) {
    const bad = render([{ ...safe, sourceUrl, reason: '<script>bad()</script>' }]);
    assert.doesNotMatch(bad.html, /href=|<script>/);
  }
});

test('참고 기사 제목은 복사하지 않고 글쓰기용 제목과 주제별 구성을 우선한다', async () => {
  const sourceUrl = 'https://news.example.org/story?id=13';
  const source = { keyword: '전시 예약', category: '전시', title: '다른 매체 제목', sourceUrl, measuredAt: '2027-01-01T17:00:00Z' };
  const { html, copied, action } = render([source]);
  assert.match(html, /2027\.01\.02 측정/);
  assert.doesNotMatch(html, /다른 매체 제목/);
  await action('제목 복사').onClick();
  assert.ok(copied[0].includes('전시 예약'));
  const guide = render([{ ...source, title: '전시 예약, 언제 시작할까?', request: '공식 일정만 다뤄 주세요.' }]);
  await guide.action('제목 복사').onClick();
  assert.equal(guide.copied[0], '전시 예약, 언제 시작할까?');
  const plain = ['신청 등록', '비용 비교', '스마트폰 설정', '산책'].map(keyword => ({ keyword, category: '생활' }));
  const full = render(plain);
  for (const text of ['접수 기간', '구성에 따른 금액', '기기와 버전', '처음 알아볼 때']) assert.ok(full.html.includes(text));
  assert.equal(render(plain, { compact: true }).html.match(/<article/g)?.length, 3);
});

test('tracking is unavailable until blog registration, or if the feed label cannot be a search query', () => {
  assert.match(render([item], { blogConnected: false }).html, /블로그 연결 후 추적/);
  assert.match(render([{ ...item, keyword: '긴'.repeat(41) }]).html, /검색어를 줄여 직접 등록/);
  assert.match(render([{ ...item, keyword: '요리, 레시피' }]).html, /검색어를 줄여 직접 등록/);
});
