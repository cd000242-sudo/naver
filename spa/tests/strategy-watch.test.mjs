import test from 'node:test';
import assert from 'node:assert/strict';
import { strategyWatch } from '../scripts/strategy-watch.mjs';

const now = Date.parse('2027-01-02T13:00:00+09:00');
const at = hours => new Date(now - hours * 3600000).toISOString();
const term = '건강검진 대상자';
const source = (domain, hours = 2, title = '2027년 건강검진 대상자 조회') => ({
  url: 'https://' + domain + '/21', title, name: '공개 글', publishedAt: at(hours), summary: 'PRIVATE',
});
const row = (extras = {}) => ({
  keyword: term, category: '생활', capturedAt: at(1), recommended: true, publishedAt: at(0),
  metrics: { query: '건강검진대상자', searchVolume: 12000, documentCount: 1000, bid: 1820, measuredAt: at(8) },
  sources: [source('a.com', 1.5), source('b.com', 12)], ...extras,
});
const data = (...candidates) => ({ candidates, generatedAt: at(.5), windowDays: 7 });
const watch = (...rows) => strategyWatch(data(...rows), null, now);

test('require two different publishers confirming the same query, not just the benchmark label', () => {
  const wrong = source('wrong.com', 1, '2027년 산재보험 기준');
  const keyword = '국민연금 군복무 크레딧';
  const first = source('one.tistory.com', 5, keyword + ' 전면 확대');
  const sources = [wrong, first, source('other.com', 3, '국민연금 추납 신청')];
  assert.deepEqual(watch(row({ keyword, sources })), []);
  const [r] = watch(row({ keyword, sources: [...sources, source('two.tistory.com', 44, '국민연금 군복무크레딧 비용')] }));
  assert.equal(r.overlap, 2);
  assert.equal(r.signalAt, Date.parse(first.publishedAt));
  assert.equal(r.sourceUrl, first.url);
  assert.equal(r.searchVolume, null);
  assert.equal(r.documentCount, null);
  assert.equal(r.bid, undefined);
  assert.ok(r.sources.every(s => s.title.replace(/\s/g, '').includes('국민연금군복무크레딧')));
  assert.doesNotMatch(JSON.stringify(r), /PRIVATE|wrong\.com|산재보험/);
});

test('use a measured phrase only if the displayed words and source titles actually match', () => {
  const [r] = watch(row({ keyword: term + ' 조회 방법 총정리' }));
  assert.equal(r.channel, '애드센스');
  assert.equal(r.keyword, term);
  assert.equal(r.searchVolume, 12000);
  assert.equal(r.documentCount, 1000);
  assert.equal(r.bid, 1820);
  assert.equal(r.measuredAt, at(8));
  assert.match(r.reason, /24시간.*2곳/);
  assert.match(r.reason, /6일.*0곳/);
  const [stale] = watch(row({ metrics: { ...row().metrics, measuredAt: at(169) } }));
  assert.equal(stale.searchVolume, null);
  assert.equal(stale.measuredAt, undefined);
  const [bad] = watch(row({ metrics: { ...row().metrics, searchVolume: -1, documentCount: 0, bid: '5000' } }));
  assert.equal(bad.searchVolume, null);
  assert.equal(bad.documentCount, null);
  assert.equal(bad.bid, undefined);
});

test('fold domains, retain separate hosted blogs, keep latest evidence, count the two windows separately', () => {
  const sources = ['m.brand.co.kr', 'www.brand.co.kr', 'a.tistory.com', 'b.tistory.com', 'c.tistory.com']
    .map((domain, i) => source(domain, [36, 3, 5, 42, 61][i]));
  const [r] = watch(row({ sources }), row({ sources: [source('d.net', 2), ...sources] }));
  assert.equal(r.overlap, 5);
  assert.equal(r.sources.length, 3);
  assert.deepEqual(r.sources.map(s => s.url), ['https://d.net/21', 'https://www.brand.co.kr/21', 'https://a.tistory.com/21']);
  assert.match(r.reason, /24시간.*3곳/);
  assert.match(r.reason, /6일.*3곳/);
  assert.deepEqual(watch(row({ sources: sources.slice(0, 2) })), []);
});

test('mobile and desktop Naver articles normalize to the actual blog, not caller IDs or news links', () => {
  const a = source('m.blog.naver.com/one');
  const b = { ...a, url: 'https://blog.naver.com/PostView.naver?blogId=one&logNo=98765', id: 'spoof' };
  const c = source('blog.naver.com/two', 4);
  const news = { ...source('news.nate.com'), platform: 'news-ranking' };
  const call = sources => strategyWatch(null, data(row({ sources, status: 'review-now' })), now);
  assert.deepEqual(call([a, b, news]), []);
  const [r] = call([b, c]);
  assert.equal(r.channel, '홈판');
  assert.equal(r.overlap, 2);
  assert.equal(r.sourceUrl, 'https://blog.naver.com/one/98765');
});

test('reject untrusted links, unsupported time stamps, stale candidates, missing or held evidence', () => {
  const urls = ['http://x.io/path', 'https://x.io/', 'https://x.io/path?key=PRIVATE', 'https://x.io/%ZZ', 'https://x.io/%0A',
    'https://x.io:9898/post', 'https://u:k@x.io/post', 'https://blog.naver.com/news', 'https://b.local/x',
    'javascript:open()', 'https://127.0.0.1/a', 'https://[::1]/x', 'https://example.org/\\bad', 'https://x.io/a b'];
  const a = source('one.com');
  for (const url of urls) assert.deepEqual(watch(row({ sources:[a, { ...source('two.com'), url }] })), [], url);
  for (const publishedAt of [null, at(168), at(-1), '2027-02-30T10:00:00Z', '2027-01-02']) {
    assert.deepEqual(watch(row({ sources: [a, { ...source('two.com'), publishedAt }] })), []);
  }
  for (const partial of [{ capturedAt: at(169) }, { recommended:false }, { sources:{} }, { status:'stale' },
    { category: '<script>' }, { keyword: '2027년 1월' }, { keyword: '건강검진 대상자', sources: [a, null] }]) {
    assert.deepEqual(watch(row(partial)), []);
  }
  assert.deepEqual(strategyWatch(null, {}, now), []);
});

test('rank first by fresh cross-publisher signals, do not duplicate normalized keywords or confuse model numbers', () => {
  const other = row({ keyword:'모델 12', sources: [source('a.com', 1, '모델 12 분석'), source('b.com', 3, '모델 120 분석')] });
  assert.deepEqual(watch(other), []);
  const older = row({ keyword:'겨울 여행', sources: [source('a.com', 44, '겨울 여행 계획'), source('b.com', 66, '겨울 여행 준비')] });
  const ranked = watch(older, row(), row({ keyword:'건강검진대상자' }));
  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].keyword, term);
  const make = (_, i) => {
    const keyword = '테스트제품 ' + (i + 2000);
    return row({ keyword, sources: [source('a.com', 2, keyword), source('b.com', 4, keyword)] });
  };
  assert.equal(watch(...Array.from({length:75}, make)).length, 60);
});

test('do not group generic dates, truncated predicates, or commentary with an unrelated model launch', () => {
  const make = (keyword, a, b) => row({ keyword, metrics: null, sources: [source('a.com', 4, a), source('b.com', 12, b)] });
  for (const r of [
    make('2027년 1월', '2027년 1월 후기', '2027년 1월 뉴스'),
    make('트로트 배운 적도 없는데 1등', '트로트 배운 적도 없는데 1등', '트로트 배운 지 3일'),
    make('갤럭시탭 S13 출시일 스펙 디자인', '갤럭시탭 S13 출시일', '아이폰 출시일 스펙 디자인'),
    make('청년 AI 일자리 신청 조건', '청년 AI 성장권 신청', '청년 AI 일자리'),
  ]) assert.deepEqual(watch(r), []);
  const [hit] = watch(make('갤럭시탭 S13 출시일 스펙 디자인', '갤럭시탭 S13 출시일', '갤럭시탭 S13 가격 변동'));
  assert.equal(hit.keyword, '갤럭시탭 S13');
  assert.equal(hit.searchVolume, null);
});

test('keep exact terms across split candidates, drop private fields, do not claim an unobserved earlier window', () => {
  const keyword = '전기차 완속 충전 할인';
  const split = (domain, title) => row({ keyword, sources:[source(domain, 3, title)], metrics:null });
  const hits = [split('1.com', keyword+' 요금 확인'), split('2.com', keyword+' 주차장')];
  const [group] = strategyWatch({ candidates:hits }, null, now);
  assert.equal(group.keyword, keyword);
  assert.doesNotMatch(group.reason, /직전 6일|최초|폭발/);
  assert.deepEqual(watch(row({category:'＜script＞'})), []);
  assert.deepEqual(strategyWatch({ ...data(row()), generatedAt:at(170) }, null, now), []);
  assert.deepEqual(strategyWatch(data(row()), null, NaN), []);
});
