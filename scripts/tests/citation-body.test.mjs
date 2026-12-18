import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectBody } from '../lib/citation-body.mjs';

const url = 'https://blog.naver.com/sample_1/12345';
const keyword = '기차 지연 보상';
const p = text => '<p class="se-text-paragraph">' + text + '</p>';
const block = (type, html) => '<div class="se-component se-' + type + '">' + html + '</div>';
const page = (body, identity = url) =>
  '<meta property="og:url" content="' + identity + '">' +
  '<main class="se-main-container">' + body + '</main>';
const words = '기차 지연 보상을 신청할 때 승차권과 실제 도착 시각을 먼저 확인하면 어느 열차를 이용했는지 알 수 있습니다.';
const body = block('text', p(words) + p(words));
const response = (html, status = 200, headers = {}) =>
  new Response(html, {status, headers: {'content-type': 'text/html; charset=utf-8', ...headers}});

test('only article text is measured, no originals, credentials or extra requests', async t => {
  const a = '기차지연보상 신청 1단계. 2026년 12월 8일 공식 홈페이지에서 예시를 확인하세요.';
  const b = '2단계. 두 방법의 차이를 비교하고 1,200원을 확인합니다. 다만 일부는 제외됩니다.';
  const fake = '<span hidden>개인정보</span><script>text()</script><i style="display: none">숨김</i>';
  const html = page(
    block('documentTitle', p('비밀 제목')) +
    block('text', p(a + fake) + p('\u200b') + p(b)) +
    block('sectionTitle', p('자주 묻는 질문')) +
    block('table', '<table><tr><td>' + p('표') + '</td></tr></table>') +
    block('imageStrip', '<img class="se-image-resource"><img data-lazy-src="excluded"><img>') +
    block('image', '<img class="se-image-resource" hidden>')
  ) + '<aside>' + body + '</aside>';
  const mock = t.mock.method(globalThis, 'fetch', async () => response(html));
  assert.deepEqual(await inspectBody(url, keyword), {
    paragraphs: 2, chars: a.length + b.length, images: 2, headings: 1, tables: 1,
    introMatch: true, signals: ['steps', 'comparison', 'exception', 'official', 'date', 'example', 'cost', 'faq'],
  });
  assert.equal(mock.mock.callCount(), 1);
  const [target, init] = mock.mock.calls[0].arguments;
  assert.equal(target, 'https://blog.naver.com/PostView.naver?blogId=sample_1&logNo=12345');
  assert.equal(init.credentials, 'omit');
  assert.equal(init.redirect, 'manual');
  assert.ok(init.signal instanceof AbortSignal);
  assert.ok(!init.headers?.cookie);
});

test('late keyword, title, comment, hidden text and link preview cannot add evidence', async t => {
  const fake = p(keyword + ' 10,000원 비교 예시 2026-12-01 예외 공식 홈페이지 FAQ 1단계 2단계');
  const html = page(
    block('documentTitle', fake) + block('oglink', fake) + block('text', '<span hidden>' + fake + '</span>') +
    block('text', p('오늘 열차 운행 시간입니다. '.repeat(24)) + p(keyword))
  ) + block('text', fake);
  t.mock.method(globalThis, 'fetch', async () => response(html));
  const result = await inspectBody(url, keyword);
  assert.equal(result.introMatch, false);
  assert.equal(result.paragraphs, 2);
  assert.deepEqual(result.signals, []);
});

test('rejects unsafe or noncanonical citation URLs before contacting any server', async t => {
  const mock = t.mock.method(globalThis, 'fetch', async () => response(page(body)));
  for (const target of [undefined, {}, 'https://127.0.0.1/', url + '?token=x', url + '#x',
    url.replace('blog.', 'blog.naver.com@'), url.replace('sample_1', '01012345678'),
    url.replace('sample_1', '..'), url.replace('https', 'http'), url.replace('blog.', 'cafe.')]) {
    assert.equal(await inspectBody(target, keyword), null);
  }
  for (const key of [null, ' ', {}, '키'.repeat(300)]) assert.equal(await inspectBody(url, key), null);
  assert.equal(mock.mock.callCount(), 0);
});

test('no evidence for ambiguous, unrelated, partial, oversize or unavailable articles', async t => {
  const attempts = [
    response('이웃 공개'), response(page('')), response(page(body, url + '6')),
    response(page(body) + page(body)), response(page(block('text', p('짧음')))),
    response(page(body), 302), response(page(body), 404),
    response(page(body), 200, {'content-type': 'application/json'}),
    response(page(body), 200, {'content-length': '9000000'}),
    response(page(body) + ' '.repeat(3_000_000)),
  ];
  t.mock.method(globalThis, 'fetch', async () => attempts.shift());
  while (attempts.length) assert.equal(await inspectBody(url, keyword), null);
});

test('surface access blocking to collector, no retry, swallow no raw errors', async t => {
  const mock = t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('sensitive network message');
  });
  assert.equal(await inspectBody(url, keyword), null);
  for (const status of [403, 429]) {
    mock.mock.mockImplementation(async () => response('private', status));
    await assert.rejects(inspectBody(url, keyword), {code: 'BLOCKED'});
  }
  assert.equal(mock.mock.callCount(), 3);
});

test('caps all public counts even on very long documents', async t => {
  const long = page(block('text', p(words.repeat(3)).repeat(510)) +
    block('sectionTitle', '소제목').repeat(110) +
    block('image', '<img class="se-image-resource">').repeat(215) +
    block('table', '<table></table>').repeat(60));
  t.mock.method(globalThis, 'fetch', async () => response(long));
  assert.deepEqual(await inspectBody(url, keyword), {
    paragraphs: 500, chars: 50_000, images: 200, headings: 100, tables: 50,
    introMatch: true, signals: [],
  });
});
