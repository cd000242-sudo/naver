import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTrialFeed, encodeTrialFeed, readTrialFeed } from '../scripts/build-trial-feed.mjs';

const at = '2027-01-01T11:30:00.000Z';
const now = Date.parse(at);
const row = { keyword: '듀오링고 요금제', topic: '어학', searchVolume: 8700, documentCount: 4000, measuredAt: at };
const stale = '2026-12-01T00:00:00Z';
function fixture() {
  const topics = Array.from({ length: 32 }, (_, i) => ({
    topic: '분야' + i,
    rows: Array.from({ length: 13 }, (_, j) => ({ ...row, keyword: '분야 ' + i + ' 검색어 ' + j, token: 'PRIVATE' })),
  }));
  return {
    picks: { topics }, board: { rows: [row] },
    seats: { schemaVersion: 1, seats: { [row.keyword]: { seat: 'open', at, week: 2 } } },
  };
}

test('use spare bytes to extend the personal pool beyond 240 while keeping all categories',()=>{
 const input=fixture();
 const result=buildTrialFeed(input,now);
 assert.ok(result.golden.length>400);
 assert.equal(new Set(result.golden.map(x=>x.category)).size,33);
 assert.ok(Buffer.byteLength(encodeTrialFeed(result))<1000000);
});
test('recent archive helps thin categories only, retaining measurement clocks and honoring later disqualifications',()=>{
  const old=new Date(now-86400000).toISOString();
  const rows=(...keywords)=>keywords.map(keyword=>({...row,keyword,measuredAt:old,private:'REDACT'}));
  const archive=(builtAt,rows)=>({builtAt,topics:[{topic:'비즈니스·경제',rows}]});
  const history=[
    archive('2026-12-31T12:42:00Z',[{...rows('금리 역전')[0],documentCount:20000}]),
    archive(old,rows('예금 금리','금리 역전','고정금리','대출 이자','부동산 공시가격','2026년 지원금','새해 축제','수능 선물','캠핑 텐트')),
    archive(stale,rows('만료된 예금')),
    archive(new Date(now+1000).toISOString(),rows('미래 시점 예금')),
  ];
  const input=fixture();
  input.board.rows.push({...row,keyword:'고정 금리',manyPosts:true},{...row,keyword:'대출 이자',revalidation:{status:'rejected'}});
  input.picks.topics[0].rows.push({...row,keyword:'부동산 공시가격',documentCount:9800});
  const feed=buildTrialFeed({...input,history},now);
  const past=feed.golden.filter(r=>r.category==='비즈니스·경제');
  assert.deepEqual(past.map(x=>x.keyword),['예금 금리']);
  assert.equal(past[0].measuredAt,old);
  assert.ok(!JSON.stringify(feed).includes('REDACT'));
  assert.ok(!feed.naver.some(x=>x.keyword==='예금 금리'));
});
test('expired seasonal queries cannot leak via the general or Naver trial board',()=>{
  const input=fixture();
  for (const keyword of ['고속도로 통행료 추석 무료','케이크 예약 크리스마스','추석 톨비 무료','유성온천 크리스마스 축제']) {
    input.picks.topics[0].rows.unshift({...row,keyword});
  }
  const d=buildTrialFeed(input,now);
  assert.equal(d.naver.length,416);
  assert.ok(!d.naver.concat(d.golden).some(x=>/추석|크리스마스/.test(x.keyword)));
});

test('only public fields, ten suggestions plus three reserves for each of 32 categories', () => {
  const input = fixture();
  const feed = buildTrialFeed(input, now);
  assert.deepEqual(Object.keys(feed), ['generatedAt','golden','issue','gaps','tomorrow','briefs','adsense','affiliate','naver']);
  assert.equal(feed.generatedAt, at);
  assert.equal(feed.naver.length, 416);
  for (const t of input.picks.topics) {
    const rows = feed.naver.filter(r => r.category === t.topic);
    assert.equal(new Set(rows.map(r => r.keyword)).size, 13);
    assert.ok(rows.every(r => r.measuredAt === at));
  }
  assert.ok(feed.golden.length >= 20);
  assert.ok(feed.golden.every(r => r.searchVolume > r.documentCount && r.documentCount > 0));
  const text = encodeTrialFeed(feed);
  assert.doesNotMatch(text, /PRIVATE/);
  assert.deepEqual(JSON.parse(text), feed);
  assert.throws(() => encodeTrialFeed({ ...feed, golden: ['x'.repeat(1_000_000)] }), /size/i);
});

test('missing data, duplicate topics and short supply warn without blocking other boards', async () => {
  const data = fixture();
  const topics = data.picks.topics;
  const warnings = [];
  const warn = message => warnings.push(message);
  topics[0].rows = Array(12).fill(row);
  topics[1].rows.unshift({ ...row, keyword: '듀오링고요금제' });
  const { naver } = buildTrialFeed({ picks: { topics: [...topics.slice(0, 31), topics[0]] } }, now, warn);
  assert.equal(naver.length, 30 * 13 + 1);
  assert.equal(naver.filter(r => r.keyword.startsWith('듀오링고')).length, 1);
  assert.ok(warnings.some(message => message.includes('32')) && warnings.some(message => message.includes('10')));
  const missing = await readTrialFeed('absent-directory', now, warn);
  assert.deepEqual(missing.naver, []);
  assert.ok(warnings.some(message => message.includes('today-picks')));
});

test('golden requires measured counts and fresh evidence, gaps require a recent open seat', () => {
  const data = fixture();
  data.board.rows = [row, ...[
    { measuredAt: stale }, { measuredAt: '2027-02-30T00:00:00Z' }, { measuredAt: '2027-01-02T00:00:00Z' },
    { searchVolume: '100000' }, { searchVolumeLt10: true }, { documentCount: 0 }, { documentCount: null },
    { documentCountMeasured: false }, { searchVolume: 4000 }, { revalidation: { status: 'rejected' } },
  ].map((part, i) => ({ ...row, keyword: '거절' + i, ...part }))];
  const feed = buildTrialFeed(data, now);
  assert.ok(!feed.golden.some(r => r.keyword.startsWith('거절')));
  assert.equal(feed.gaps.length, 1);
  assert.match(feed.gaps[0].reason, /2/);
  assert.ok(feed.gaps[0].title && feed.gaps[0].outline.length && feed.gaps[0].request);
  data.seats.seats[row.keyword].at = stale;
  assert.equal(buildTrialFeed(data, now).gaps.length, 0);
});

test('a KST weekday pattern yields a dated tomorrow idea, never a guaranteed opening', () => {
  const data = fixture();
  const series = Array.from({ length: 14 }, (_, i) => ({
    period: new Date(Date.parse('2026-12-18') + i * 86400000).toISOString().slice(0, 10),
    ratio: i % 7 === 1 ? 20 : 10,
  }));
  data.board.rows = [{ ...row, subKeywords: [{ keyword: '듀오링고 환불', searchVolume: 1520 }],
    shortTermTrend: { series, ratio: 1, status: 'steady', measuredAt: at, windowEnd: '2026-12-31' } }];
  const feed = buildTrialFeed(data, now);
  assert.equal(feed.tomorrow[0].keyword, row.keyword);
  assert.match(feed.tomorrow[0].reason, /1월 2일/);
  assert.ok(feed.tomorrow[0].request && feed.tomorrow[0].outline.length);
  assert.equal(buildTrialFeed(data, now + 4 * 86400000).tomorrow.length, 0);
});

test('do not let stale or future component timestamps or rejected rows reappear as fresh', () => {
  const data = fixture();
  const invalid = [
    { searchVolumeMeasuredAt: '2027-01-02T00:00:00Z' },
    { documentCountMeasuredAt: stale }, { stale: true }, { revalidation: { status: 'rejected' } },
  ].map((part, i) => ({ ...row, ...part, keyword: '제외할 검색어' + i }));
  data.picks.topics[0].rows.unshift(...invalid);
  const result = buildTrialFeed(data, now);
  for (const name of ['golden', 'naver', 'gaps']) {
    assert.ok(!result[name].some(r => r.keyword.startsWith('제외할 검색어')));
  }
});

test('a malformed optional source does not break other trial boards or include sensitive links', () => {
  const data = fixture();
  const result = buildTrialFeed({ ...data, issues: { issues: [null], rows: [null] },
    briefs: { briefs: [{ ...row, field: row.topic, coreKeyword: row.keyword, editorial: { status: 'supported' },
      searchVolumeEvidence: { keyword: '다른 검색어', measuredAt: at },
      title: 'https://example.com/?access_token=PRIVATE', writingGuide: { mustInclude: ['원문 확인'] } }] },
  }, now);
  assert.deepEqual(result.issue, []);
  assert.equal(result.briefs[0].searchVolume, null);
  assert.equal(result.naver.length, 416);
  assert.doesNotMatch(encodeTrialFeed(result), /PRIVATE/);
});

test('issue observations keep missing measures, provenance and a warning, never a false recommendation', () => {
  const issue = { ...row, issue: '듀오링고', hasLiveDemand: false, recommendationStatus: 'observe',
    searchVolumeLt10: true, documentCountMeasured: false, exclusionReason: 'demand-unverified' };
  const feed = buildTrialFeed({ ...fixture(), issues: { observations: [issue,
    { ...issue, keyword: '연관 없는 말' }, { ...issue, keyword: '듀오링고 비용', measuredAt: stale }] } }, now);
  assert.equal(feed.issue.length, 1);
  assert.equal(feed.issue[0].searchVolume, null);
  assert.equal(feed.issue[0].documentCount, null);
  assert.match(feed.issue[0].reason, /관찰/);
});

test('only supported briefs, measured affiliate offers and recommended benchmarks with exact-query metrics', () => {
  const brief = { ...row, coreKeyword: '환불 방법', field: '소비', title: '환불 기준', editorial: { status: 'supported' },
    documentCountMeasuredAt: at, writingGuide: { mustInclude: ['확인할 것', '기준일'] },
    facts: [{ link: 'https://news.example.com/a?token=PRIVATE' }] };
  const ad = { keyword: '신고 기간', category: '세금', recommended: true, capturedAt: at, titles: ['언제 신고할까?'],
    metrics: { ...row, query: '신고기간' }, sources: [{ url: 'https://news.example.com/article' }] };
  const feed = buildTrialFeed({ ...fixture(),
    briefs: { briefs: [brief, { ...brief, coreKeyword: '확인필요', editorial: { status: 'needs_research' } }] },
    adsense: { candidates: [ad, { ...ad, keyword: '종합소득세' }, { ...ad, keyword: '보류', recommended: false }] },
    affiliate: { categories: { 식품: { keywords: [
      { keyword: '사과', volume: 500, docs: 3, measuredAt: at }, { keyword: '귤', volume: 500, docs: 0, measuredAt: at },
    ] } } },
  }, now);
  assert.equal(feed.briefs.length, 1);
  assert.deepEqual(feed.briefs[0].outline, ['확인할 것', '기준일']);
  assert.equal(feed.adsense.length, 2);
  assert.equal(feed.adsense[0].searchVolume, 8700);
  assert.equal(feed.adsense[0].sourceUrl, 'https://news.example.com/article');
  assert.equal(feed.adsense[1].searchVolume, null);
  assert.equal(feed.adsense[1].documentCount, null);
  assert.deepEqual(feed.affiliate.map(r => r.keyword), ['사과']);
  assert.doesNotMatch(encodeTrialFeed(feed), /PRIVATE/);
});
