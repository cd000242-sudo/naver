import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const filename = fileURLToPath(new URL('../scripts/trial-server/TrialBlog.js', import.meta.url));
const code = readFileSync(filename, 'utf8');
const plain = obj => JSON.parse(JSON.stringify(obj));
const publicPost = {
  title: '여행 &amp; 사진', link: 'https://blog.naver.com/demo_1/123?fromRss=true',
  pubDate: 'Fri, 01 Jan 2027 16:01:00 +0000',
};
const profile = (count, id = 'demo_1') => {
  const state = { blogHome: { blogHomeInfo: { demo_1: { data: { blogId: id, dayVisitorCount: count } } } } };
  return '<script>\n window.__INITIAL_STATE__ = ' + JSON.stringify(state) + ';\n</script>';
};

// Simulate the Apps Script XML service. The application must only read channel/item fields.
function xmlService(rows, calls) {
  return {
    parse(xml) {
      calls.push(xml);
      if (xml === 'invalid') throw new Error('invalid feed, internal details');
      const channel = {
        getChildren(name) {
          if (name !== 'item') return [];
          return rows.map(row => ({ getChildText: key => row[key] ?? null }));
        },
      };
      return { getRootElement: () => ({
        getName: () => xml === 'html' ? 'html' : 'rss',
        getChild: name => name === 'channel' && xml !== 'missing' ? channel : null,
      }) };
    },
  };
}

function setup({ rows = [publicPost], rss = '<rss/>', page = profile(127), items = [],
  ads = [], documentData = { total: 10 }, daily = { calls: 0, fetches: 0 }, override = {} } = {}) {
  const requests = [], counters = [], parsed = [], searches = [], hints = [], credentialParams = [];
  class Now extends Date { static now() { return Date.parse('2027-01-02T15:00:00Z'); } }
  const context = vm.createContext({
    Date: Now,
    KEYWORD_API_LIMITS: { dailyCalls: 100, urlFetchDaily: 200 },
    keywordApiDailyCounter_(calls, fetches) { counters.push([calls, fetches]); return daily; },
    keywordApiCredentials_(params) { credentialParams.push(params); return { mock: true }; },
    keywordApiMissingCredentials_: () => [],
    keywordApiSearchAd_(query, credentials, counter) {
      counter.fetches++;
      hints.push(query);
      return { ok: credentials.mock, list: ads };
    },
    keywordApiNaverOpen_(path, params, credentials, counter) {
      counter.fetches++;
      searches.push([path, params]);
      return { ok: credentials.mock, data: params.display === 1 ? documentData : { items } };
    },
    XmlService: xmlService(rows, parsed),
    UrlFetchApp: {
      fetch(url, options) {
        requests.push([url, options]);
        const result = url.startsWith('https://rss.') ? rss : page;
        if (result instanceof Error) throw result;
        return { getResponseCode: () => typeof result === 'number' ? result : 200, getContentText: () => result };
      },
    },
    ...override,
  });
  vm.runInContext(code, context, { filename });
  return { api: context, requests, parsed, counters, searches, hints, credentialParams };
}

test('아이디 또는 네이버 블로그 주소만 허용하며 입력 주소에 직접 요청하지 않는다', () => {
  const { api, counters, requests, searches } = setup();
  for (const id of [' DEMO_1 ', 'blog.naver.com/demo_1/', 'https://m.blog.naver.com/demo_1/123?fromRss=true',
    'http://blog.naver.com/PostView.nhn?logNo=123&blogId=DEMO_1', 'https://blog.naver.com/PostList.naver?blogId=demo_1']) {
    assert.equal(api.trialBlogId_(id), 'demo_1');
  }
  for (const id of [null, 123, {}, '', 'A'.repeat(51), 'ab cd', 'demo_1/123', 'ftp://blog.naver.com/demo_1',
    'https://blog.naver.com.evil.test/demo_1', 'https://blog.naver.com@evil.test/demo_1',
    'https://blog.naver.com/../admin', 'https://blog.naver.com/demo_1%2f123', 'http://127.0.0.1/admin',
    'https://blog.naver.com/PostView.naver?blogId=abc&blogId=demo_1&logNo=123', 'https://blog.naver.com/abc/not-a-post']) {
    assert.equal(api.trialBlogId_(id), '');
    assert.equal(api.trialReadBlog_(id).postsAvailable, false);
    assert.equal(api.trialReadRank_(id, '사진').available, false);
  }
  assert.deepEqual([requests, counters, searches], [[], [], []]);
});

test('본인 RSS 글만 추리고 한국 날짜와 공개된 당일 방문자만 남긴다', () => {
  const { api, requests, counters } = setup({ rows: [
    publicPost, { ...publicPost, link: 'https://m.blog.naver.com/demo_1/123' },
    { ...publicPost, link: 'https://blog.naver.com/demo_12/111' },
    { ...publicPost, link: 'https://evil.test/demo_1/333' },
    { ...publicPost, link: 'https://blog.naver.com/demo_1/444', pubDate: 'invalid' },
    { ...publicPost, link: 'https://blog.naver.com/demo_1/555', title: null },
    { ...publicPost, link: 'https://blog.naver.com/demo_1/666', title: '<script>danger()</script>' },
    { title: '두 번째 글', link: 'https://blog.naver.com/PostView.naver?blogId=demo_1&logNo=222',
      pubDate: 'Sun, 03 Jan 2027 00:00:00 +0900' },
  ] });
  const data = api.trialReadBlog_('https://blog.naver.com/demo_1/?tracking=discard');
  assert.equal(data.id, 'demo_1');
  assert.equal(data.postsAvailable, true);
  assert.equal(data.visitorsAvailable, true);
  assert.deepEqual(plain(data.posts), [
    { title: '두 번째 글', url: 'https://blog.naver.com/demo_1/222', date: '2027-01-03' },
    { title: '여행 & 사진', url: 'https://blog.naver.com/demo_1/123', date: '2027-01-02' },
  ]);
  assert.deepEqual(plain(data.visitors), [{ date: '2027-01-03', count: 127 }]);
  assert.deepEqual(requests.map(([url]) => url).sort(), [
    'https://m.blog.naver.com/demo_1', 'https://rss.blog.naver.com/demo_1.xml',
  ]);
  for (const [, options] of requests) {
    assert.equal(options.followRedirects, false);
    assert.equal(options.muteHttpExceptions, true);
    assert.doesNotMatch(JSON.stringify(options), /cookie|authorization/i);
  }
  assert.deepEqual(counters, [[0, 0], [1, 2]]);
});

test('방문자 수 0은 보존하고, 비공개·다른 블로그·형식 오류는 결측으로 둔다', () => {
  const zero = setup({ rows: [], page: profile(0) }).api.trialReadBlog_('demo_1');
  assert.equal(zero.postsAvailable, true);
  assert.deepEqual(plain(zero.posts), []);
  assert.deepEqual(plain(zero.visitors), [{ date: '2027-01-03', count: 0 }]);
  for (const page of [profile(null), profile(-1), profile('5'), profile(0.5), profile(4, 'someone_else'),
    '<script>window.__INITIAL_STATE__ = {invalid};</script>', '{"dayVisitorCount":999}', 301, new Error('private')]) {
    const { api, counters } = setup({ page });
    const data = api.trialReadBlog_('demo_1');
    assert.equal(data.posts.length, 1);
    assert.equal(data.visitorsAvailable, false);
    assert.deepEqual(plain(data.visitors), []);
    assert.deepEqual(counters.at(-1), [1, 2]);
  }
});

test('모바일 홈 React Query에서 조회한 블로그의 당일 방문자 수만 읽는다', () => {
  const page = id => '<script>\nwindow.__JOTAI_HYDRATION_STATE__ = {};\nwindow.__REACT_QUERY_STATE__ = ' +
    JSON.stringify({ queries: [
      { state: { data: { dayVisitorCount: 881, blogId: 'other' } } },
      { state: { data: { todayVisitor: 55, blogId: 'demo_1' } } },
      { state: { data: { dayVisitorCount: 17, blogId: id } } },
    ] }) + ';</script><script>window.anotherSetting = {};</script>';
  const data = setup({ page: page('demo_1') }).api.trialReadBlog_('demo_1');
  assert.deepEqual(plain(data.visitors), [{ date: '2027-01-03', count: 17 }]);
  assert.equal(setup({ page: page('other') }).api.trialReadBlog_('demo_1').visitorsAvailable, false);
});

test('RSS가 깨져도 방문자는 유지하고 XML 외부 엔터티·과대 응답은 파싱하지 않는다', () => {
  for (const rss of ['invalid', 'html', 'missing', '<!DOCTYPE rss><rss/>', '<!ENTITY x SYSTEM "file:///x">',
    'x'.repeat(4_000_000), 404, new Error('private')]) {
    const { api, counters, parsed } = setup({ rss });
    const data = api.trialReadBlog_('demo_1');
    assert.equal(data.postsAvailable, false);
    assert.equal(data.visitors.length, 1);
    assert.deepEqual(plain(data.posts), []);
    assert.deepEqual(counters.at(-1), [1, 2]);
    if (!['invalid', 'html', 'missing'].includes(rss)) assert.equal(parsed.length, 0);
  }
});

test('순위는 네이버 블로그 검색 API 한 페이지에서 정확한 소유자의 글로만 판정한다', () => {
  const { api, searches, counters, credentialParams } = setup({ items: [
    { link: 'https://blog.naver.com/demo_11/123', bloggerlink: 'https://blog.naver.com/demo_1' },
    { link: 'https://evil.test/?q=blog.naver.com/demo_1/123' },
    { link: 'https://m.blog.naver.com/DEMO_1/123?t=1' },
  ] });
  const rank = api.trialReadRank_('demo_1', '  여행   사진  ');
  assert.deepEqual(plain(rank), { available: true, rank: 3, checked: 3, url: 'https://blog.naver.com/demo_1/123' });
  assert.deepEqual(plain(searches), [['/v1/search/blog.json', { query: '여행 사진', display: 20, start: 1, sort: 'sim' }]]);
  assert.deepEqual(plain(credentialParams), [{}]);
  assert.deepEqual(counters, [[0, 0], [1, 1]]);
});

test('순위권 밖·검색 0건·API 장애를 구분한다', () => {
  const items = [...Array(20).fill({ link: 'https://blog.naver.com/other/123' }), publicPost];
  assert.deepEqual(plain(setup({ items }).api.trialReadRank_('demo_1', '여행')),
    { rank: null, checked: 20, available: true });
  assert.deepEqual(plain(setup().api.trialReadRank_('demo_1', '여행')),
    { rank: null, checked: 0, available: true });

});

test('실제 상위 10개 중 다른 작성자의 공개 글 제목 특징만 집계하고 내 글 링크와 제목을 검증한다', () => {
  const hit = (n,title,postdate='20270102') => ({ link: 'https://blog.naver.com/other/'+n,title,postdate });
  const items = [
    hit(1,'영업시간과 <b>가격</b> 비교'),hit(1,'중복 글'),hit(3,'제주 가격','20261228'),
    { ...hit(4,'일정'), link:'https://other.invalid/abc/4' },
    hit(5,'가격표와 신청','20991215'),hit(6,'신청 방법','bad'),
    { ...hit(7,'내 <b>여행</b> 글'), link:'https://blog.naver.com/demo_1/123' },
    { ...hit(8,'내 두 번째 가격 글'), link:'https://blog.naver.com/demo_1/456' },
    hit(9,'<script>위험</script>'),hit(10,'       '),hit(11,'가격표')
  ];
  const {api,searches}=setup({items});
  const r=api.trialReadRank_('demo_1','제주 여행');
  assert.equal(r.rank,7);assert.equal(r.checked,11);assert.equal(searches.length,1);
  assert.equal(r.comparison.size,4);assert.equal(r.comparison.dated,2);
  assert.equal(r.comparison.recent,2);assert.equal(r.comparison.counts.price,3);
  assert.equal(r.comparison.ownTitle,'내 여행 글');
  assert.doesNotMatch(JSON.stringify(r),/중복 글|다른 작성자|other|제주 가격|<script>|두 번째/);
  const outside=setup({items:items.filter(i=>!i.link.includes('demo_1'))}).api.trialReadRank_('demo_1','여행');
  assert.equal(outside.rank,null);assert.equal(outside.comparison.size,5);assert.ok(!outside.comparison.ownTitle);
  for (const result of [{ ok: false }, { ok: true, data: {} }, new Error('credential details')]) {
    const { api, counters } = setup({ override: { keywordApiNaverOpen_(_path, _params, _auth, counter) {
      counter.fetches++;
      if (result instanceof Error) throw result;
      return result;
    } } });
    assert.deepEqual(plain(api.trialReadRank_('demo_1', '여행')), { rank: null, checked: 0, available: false });
    assert.deepEqual(counters.at(-1), [1, 1]);
  }
});

test('검색량과 문서수만 두 번 조회하고 정확한 키워드의 측정값을 반환한다', () => {
  const { api, counters, searches, hints } = setup({ ads: [
    { relKeyword: '제주도숙소', monthlyPcQcCnt: 999, monthlyMobileQcCnt: 999 },
    { relKeyword: '제주숙소', monthlyPcQcCnt: 20, monthlyMobileQcCnt: '104' },
  ] });
  assert.deepEqual(plain(api.trialReadKeyword_('  제주   숙소  ')),
    { available: true, keyword: '제주 숙소', searchVolume: 124, documentCount: 10, manyPosts: false, ratio: 12.4 });
  assert.deepEqual(hints, ['제주 숙소']);
  assert.deepEqual(plain(searches), [['/v1/search/blog.json', { query: '제주 숙소', display: 1 }]]);
  assert.deepEqual(counters.at(-1), [1, 2]);
});

test('측정 한도·유사 키워드·부분 실패는 가짜 수치로 바꾸지 않는다', () => {
  const ads = [{ relKeyword: '제주', monthlyPcQcCnt: '< 10', monthlyMobileQcCnt: 123 }];
  const capped = setup({ ads, documentData: { totalCapped: true, total: 200 } });
  assert.deepEqual(plain(capped.api.trialReadKeyword_('제주')),
    { available: true, keyword: '제주', searchVolume: null, documentCount: null, manyPosts: true, ratio: null });
  assert.equal(setup({ ads }).api.trialReadKeyword_('제주여행').searchVolume, null);
  const zero = setup({ documentData: { total: 0 }, override: { keywordApiSearchAd_() { throw new Error('private'); } } });
  assert.equal(zero.api.trialReadKeyword_('제주').documentCount, 0);
  const partial = setup({ ads: [{ relKeyword: '제주', monthlyPcQcCnt: 10, monthlyMobileQcCnt: 100 }],
    override: { keywordApiNaverOpen_() { throw new Error('private'); } } });
  assert.equal(partial.api.trialReadKeyword_('제주').searchVolume, 110);
});

test('비정상 키워드·공용 한도 도달·필수 서버 함수 미설정에서 외부 호출을 차단한다', () => {
  const invalid = setup();
  for (const value of [null, {}, '', ' ', 'x'.repeat(41), '<script>', 'A,B', 'https://evil.test/path']) {
    assert.equal(invalid.api.trialReadKeyword_(value).available, false);
    assert.equal(invalid.api.trialReadRank_('demo_1', value).available, false);
  }
  assert.deepEqual(invalid.counters, []);
  for (const options of [{ daily: { calls: 100, fetches: 0 } }, { daily: { calls: 1, fetches: 200 } },
    { override: { keywordApiDailyCounter_: undefined } }, { override: { KEYWORD_API_LIMITS: undefined } }]) {
    const { api, searches, requests, hints } = setup(options);
    assert.equal(api.trialReadRank_('demo_1', '여행').available, false);
    assert.equal(api.trialReadKeyword_('여행').available, false);
    assert.equal(api.trialReadBlog_('demo_1').postsAvailable, false);
    assert.deepEqual([searches, requests, hints], [[], [], []]);
  }
  for (const override of [{ keywordApiCredentials_: undefined }, { keywordApiNaverOpen_: undefined },
    { keywordApiMissingCredentials_: () => ['setup'] }, { keywordApiMissingCredentials_: undefined }]) {
    const { api, searches, hints } = setup({ override });
    assert.equal(api.trialReadRank_('demo_1', '여행').available, false);
    assert.equal(api.trialReadKeyword_('여행').available, false);
    assert.deepEqual([searches, hints], [[], []]);
  }
});
