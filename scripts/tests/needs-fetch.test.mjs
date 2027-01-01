import test from 'node:test';
import assert from 'node:assert/strict';
import { queryKin, queryAutocomplete, queryVolume } from '../lib/needs-fetch.mjs';

const search = ['NAVER_CLIENT_ID', 'NAVER_CLIENT_SECRET'];
const ads = ['NAVER_SEARCHAD_ACCESS_LICENSE', 'NAVER_SEARCHAD_SECRET_KEY', 'NAVER_SEARCHAD_CUSTOMER_ID'];
const base = 'https://kin.naver.com/qna/detail.naver?';
function setup(t, keys, response) {
  for (const key of [...search, ...ads]) {
    const original = process.env[key];
    t.after(() => {
      if (original === undefined) delete process.env[key];
      else process.env[key] = original;
    });
    if (keys.includes(key)) process.env[key] = 'fixture';
    else delete process.env[key];
  }
  return t.mock.method(globalThis, 'fetch', response);
}

test('official KiN search keeps only safe, canonical, deduplicated questions without snippets', async t => {
  const link = base + 'dirId=101&amp;docId=42&answerNo=2';
  const unsafe = ['연락 010-0000-0000', 'example@example.test', '카톡 문의', '무료 상담 https://example.org', '무료체험 &#48;10 0000 0000', '광고 원고료 지급',
    '오픈톡 아이디 : 테스트', '견적 연락처 ０１０-００００-００００', '쇼핑몰 주문번호 AB1234CD', '앱 구매 인증코드: ABC123', '광고 문의 t.me/example', '카페 단체주문 http&#58;//example.org'];
  const call = setup(t, search, async () => Response.json({ items: [
    { link, title: '<b>앱</b> 제작 &amp; 견적은?', description: 'private' },
    { link: base + 'docId=42', title: '중복' },
    { link: base + 'docId=4x', title: '잘못된 번호' },
    { link: 'broken', title: '잘못된 주소' },
    { link: 'https://kin.naver.com.evil.test/qna/detail.naver?docId=1', title: '외부' },
    ...unsafe.map((title, i) => ({ link: base + 'docId=' + (100 + i), title })),
  ] }));
  assert.deepEqual(await queryKin('앱 개발'), [{ title: '앱 제작 & 견적은?', url: base + 'dirId=101&docId=42' }]);
  const [url, opts] = call.mock.calls[0].arguments;
  assert.equal(new URL(url).searchParams.get('sort'), 'sim');
  assert.equal(new URL(url).hostname, 'openapi.naver.com');
  assert.ok(opts.signal && opts.headers['X-Naver-Client-Id']);
  assert.equal(opts.redirect, 'error');
});

test('collection joins relevant and newest KiN questions, deduplicates by docId and keeps good results on partial failure', async t => {
  const older = {title:'청소 견적 얼마인가요?',link:base+'docId=1'};
  const recent = {title:'원룸 청소 견적 얼마일까요?',link:base+'docId=2'};
  const call = setup(t, search, async url => Response.json({items:new URL(url).searchParams.get('sort')==='date'?[recent,older]:[older]}));
  const merged = await queryKin('청소 견적',{includeLatest:true});
  assert.deepEqual(merged.map(x=>x.title),[older.title,recent.title]);
  assert.deepEqual(call.mock.calls.map(c=>new URL(c.arguments[0]).searchParams.get('sort')),['sim','date']);
  call.mock.mockImplementation(async url=>new URL(url).searchParams.get('sort')==='date'?new Response('',{status:502}):Response.json({items:[older]}));
  assert.deepEqual((await queryKin('청소 견적',{includeLatest:true})).map(x=>x.title),[older.title]);
});

test('a half-configured official key never falls back or transmits a partial credential', async t => {
  const call = setup(t, [search[0]], async () => new Response(''));
  assert.equal(await queryKin('업무 자동화'), null);
  assert.equal(call.mock.callCount(), 0);
});

test('public list is read only when no search credentials exist', async t => {
  const html = '<ul class="basic1"><li data-nlog="x"><a href="' + base + 'docId=123&qb=p" class="abc _searchListTitleAnchor"><b>청소</b> 견적?</a></li></ul>';
  const call = setup(t, [], async () => new Response(html));
  assert.deepEqual(await queryKin('청소 비용'), [{ title: '청소 견적?', url: base + 'docId=123' }]);
  assert.equal(new URL(call.mock.calls[0].arguments[0]).hostname, 'kin.naver.com');
  call.mock.mockImplementation(async () => new Response('<html>challenge</html>'));
  assert.equal(await queryKin('청소 비용'), null);
});

test('autocomplete returns only clean phrases and treats network failure as missing data', async t => {
  const call = setup(t, [], async () => Response.json({ items: [[['업무 자동화'], ['업무 자동화'], ['카톡 문의'], ['  ']]] }));
  assert.deepEqual(await queryAutocomplete('업무 자동화'), ['업무 자동화']);
  assert.equal(await queryAutocomplete('010 0000 0000'), null);
  assert.equal(await queryVolume(['가전 수리']), null);
  assert.equal(call.mock.callCount(), 1);
  call.mock.mockImplementation(async () => { throw new Error('network'); });
  assert.equal(await queryAutocomplete('청소'), null);
});

test('monthly volume requires both exact numbers and omits related terms', async t => {
  const row = (relKeyword, monthlyPcQcCnt, monthlyMobileQcCnt) => ({ relKeyword, monthlyPcQcCnt, monthlyMobileQcCnt });
  const call = setup(t, ads, async () => Response.json({ keywordList: [
    row('홈페이지제작', 50, '120'), row('앱개발', '< 10', 45), row('기타', 5, 10),
    row('제작업체', null, '100'), row('청소', '10', ''), row('이사', '0', 0),
  ] }));
  assert.deepEqual(await queryVolume(['홈페이지 제작', '앱개발', '제작업체', '청소', '이사']), { 홈페이지제작: 170, 이사: 0 });
  assert.equal(call.mock.callCount(), 1);
  assert.ok(call.mock.calls[0].arguments[1].headers['X-Signature']);
  assert.equal(new URL(call.mock.calls[0].arguments[0]).hostname, 'api.searchad.naver.com');
});

test('a blocked endpoint is not retried or switched to a public search', async t => {
  const call = setup(t, search, async () => new Response('', { status: 429 }));
  assert.equal(await queryKin('디자인',{includeLatest:true}), null);
  assert.equal(await queryKin('개발'), null);
  assert.equal(call.mock.callCount(), 1);
});
