import test from 'node:test';
import assert from 'node:assert/strict';
import { createLoader } from './helpers/load-ts.mjs';

const load = createLoader();
const { parseLive, loadLive } = load('../../src/lib/needsLive.ts');
const { needsGuide } = load('../../src/lib/customerNeeds.ts');
const updatedAt = '2027-01-01T09:00:00.000Z';
const now = Date.parse(updatedAt);
const date = days => new Date(now + days * 86_400_000).toISOString();
const times = { firstSeenAt: date(-45), seenAt: date(-1) };
const kin = (id = 123456, question = '변기 막힘 업체 비용은 얼마인가요?', signal = '비용') => ({
  id: 'kin:' + id, kind: 'kin', keyword: '변기 막힘 비용', question,
  url: 'https://kin.naver.com/qna/detail.naver?dirId=123&docId=' + id,
  intent: 'quote', signal, ...times,
});
const search = (intent = 'buy', signal = '비교', keyword = '키워드 분석 프로그램 ' + signal) => ({
  id: 'search:' + keyword.replace(/\s+/g, ''), kind: 'search', keyword,
  autocomplete: keyword, signal, intent, ...times,
});
const trade = (rows, id = 'drain') => ({
  id, context: '배관의 어느 구간에서 막힘이 반복되나요?',
  proof: '분리 작업 전후의 배관 연결 부위 사진', ask: '분리 비용은 어느 단계에서 안내하나요?', rows,
});
const feed = (...trades) => ({ version: 1, updatedAt, trades });
const parse = (...rows) => parseLive(feed(trade(rows)), now).byTrade.drain ?? [];

test('discard vulgar questions even from a previous snapshot and match an actual tuition question to fee guidance', () => {
  assert.equal(parse(kin(1234, '변기 막힘 비용 ㅆㅂ')).length,0);
  const row = {...kin(123,'동네 미술학원 수강료 알려주세요','수강료'), keyword:'학원 수강료'};
  const card = parseLive(feed(trade([row],'academy')),now).byTrade.academy[0];
  assert.match(card.title,/미술 학원 수강료/);
  assert.match(card.tips.join(' '),/재료비/);
});

test('keeps observed fields, publication order and trade-specific evidence separate from derived advice', () => {
  const first = { ...kin(), related: '하수구 막힘', volume: 0, volumeAt: date(-5) };
  const second = kin(357, '막힌 변기 수리할 때 추가 비용이 있나요?', '추가 비용');
  const data = feed(trade([first, second]), trade([search()], 'blogtool'));
  const result = parseLive(data, now);
  assert.equal(result.updatedAt, updatedAt);
  assert.deepEqual(Object.keys(result.byTrade), ['drain','blogtool']);
  assert.deepEqual(result.byTrade.drain.map(c => c.live), [first, second]);
  const [card, next] = result.byTrade.drain;
  assert.notEqual(card.title, next.title);
  assert.equal(card.keyword, first.keyword);
  assert.deepEqual(card.typed, [first.keyword, first.related]);
  assert.deepEqual(card.quotes, [{ said: first.question, url: first.url }]);
  assert.equal(card.photo, data.trades[0].proof);
  assert.equal(card.askShop, data.trades[0].ask);
  assert.ok(card.tips.join(' ').includes(data.trades[0].context));
  assert.deepEqual(result.byTrade.blogtool[0].quotes, []);
  assert.deepEqual(result.byTrade.blogtool[0].typed, [search().keyword]);
  assert.equal(result.byTrade.blogtool[0].live.volume, undefined);
  assert.deepEqual(parseLive(data, now), result);
});

test('headline and both writing prompts do not repeat a source title or invent measured search volume', () => {
  const source = kin();
  const [card] = parse(source);
  for (const text of [card.title, card.request, needsGuide(card, { careful: false }), needsGuide(card, { careful: false }, {}, undefined, true)]) {
    assert.ok(!text.includes(source.question), text);
    assert.ok(!text.includes(source.url), text);
    assert.doesNotMatch(text, /월 검색량|급상승|1위 보장|undefined|\[object/);
  }
});

test('each intent has a distinct, practical decision and three steps', () => {
  const rows = [search('ask','추천'), search('trial','체험'), search('quote','견적'), search('booking','예약'), search()];
  const cards = parse(...rows);
  assert.equal(cards.length, rows.length);
  for (const key of ['title', 'fear', 'trouble', 'shop']) assert.equal(new Set(cards.map(c => c[key])).size, rows.length);
  for (const card of cards) {
    assert.equal(new Set(card.tips).size, 3);
    for (const part of [card.keyword, card.askShop, card.photo, ...card.tips]) assert.ok(card.request.includes(part), part);
  }
});

test('normalized identities and titles are deduplicated without losing different questions on a seed', () => {
  const data = [
    kin(), kin(123456, '견적에 이 비용이 다 포함되나요?'), kin(914, '변기 막힘업체비용은얼마인가요!!'),
    kin(954,'변기가 막혔는데 야간 비용도 따로 붙나요?'), search(), search('buy','비교','키워드분석프로그램비교'),
  ];
  assert.deepEqual(parse(...data).map(c=> c.live.id), [data[0].id, data[3].id, data[4].id]);
  assert.equal(parse({ ...kin(), signal: '비 용' }).length, 1);
});

test('specific decisions override broad searches and repeated seeds offer different editorial angles', () => {
  const rows = [
    kin(100, '변기 막힘 야간 비용은 어떻게 되나요?'), kin(101, '변기 점검 비용은 누가 내나요?'),
    kin(102, '당일 출장 비용 궁금해요'), kin(103, '변기 교체할 때 드는 비용이 궁금해요'),
    kin(104, '변기 청소 비용 문의'), kin(105, '배관 점검 비용 내야 하나요?'),
  ];
  const cards = parse(...rows);
  assert.equal(cards.length, rows.length);
  assert.equal(new Set(cards.map(c => c.title)).size, rows.length);
  assert.match(cards[0].title, /야간|밤|시간/);
  assert.match(cards[1].title, /막힌 곳|한 곳|여러 곳/);
  const software = { ...kin(789, '프로그램 구독 해지하면 언제까지 쓸 수 있나요?', '해지'),
    keyword: '소프트웨어 구매', intent: 'buy', autocomplete: '프로그램 구독 해지' };
  const [tool] = parseLive(feed(trade([software], 'software')), now).byTrade.software;
  assert.match(tool.title, /해지/);
  assert.match(tool.tips[1], /결제/);
  assert.deepEqual(tool.typed, [software.keyword, software.autocomplete]);
});

test('local queries and competitors are evidence only, new article titles use a neutral subject', () => {
  const dental = [
    search('booking','예약','강북구 치과 예약'), search('booking','예약','당산역 치과 예약'),
    search('quote','비용','예시치과 비용'), search('booking','예약','교정치과 예약'),
  ];
  const home = ['15평 도배 비용', '20평 도배 비용', '천장 도배 비용', '도배 비용', '도배 가격']
    .map(keyword => search('quote', keyword.split(' ').at(-1), keyword));
  const cards = parseLive(feed(trade(dental,'dental'), trade(home,'interior')),now).byTrade;
  assert.deepEqual(cards.dental.map(c=> c.live), [dental[0], dental[2], dental[3]]);
  for (const card of cards.dental) {
    assert.match(card.title, /치과/);
    assert.doesNotMatch(needsGuide(card,{careful:true}), /강북구|당산역|예시치과/);
  }
  assert.deepEqual(cards.interior.map(c=>c.live), [home[0], home[2], home[3]]);
  assert.match(cards.interior[1].title, /천장/);
});

test('trade-specific titles address the actual service, not another industry or just a sales stage', () => {
  const tools = ['키워드 분석 프로그램', '블로그 자동화', 'AI 글쓰기', '쇼츠 만들기'].map(w => search('buy', '추천', w+' 추천'));
  const trades = [trade(tools,'blogtool'), trade([search('ask','상담','샘플세무사 상담료')], 'tax'),
    trade([search('quote','비용','누수 탐지 검사비용')], 'drain'), trade([search('quote','얼마','원룸 관리비 얼마')], 'estate')];
  const data = parseLive(feed(...trades), now).byTrade;
  assert.equal(data.blogtool.length, tools.length);
  assert.match(data.blogtool[0].title, /검색량/);
  assert.match(data.blogtool[1].title, /발행/);
  assert.match(data.blogtool[2].title, /초안|문장/);
  assert.match(data.blogtool[3].title, /자막|영상/);
  assert.doesNotMatch(data.tax[0].title, /상담 상담|샘플/);
  assert.doesNotMatch(data.drain[0].title, /첫날|첫 상담/);
  assert.doesNotMatch(data.estate[0].title, /작업|맡겨/);
});

test('long shop questions stay in the evidence panel, payment timing is addressed directly', () => {
  const service = trade(['컴퓨터 수리비', '갤럭시 액정 수리비', '태블릿 수리비', '노트북 수리비', '스마트폰 수리비 언제결제']
    .map(keyword => search('quote','수리비',keyword)), 'repair');
  const { repair } = parseLive(feed(service), now).byTrade;
  assert.match(repair.at(-1).title, /결제.*(시점|선금|언제|접수)/);
  for (const c of repair) {
    assert.ok(!c.title.includes(service.ask) && !c.title.includes(service.context));
    assert.ok(c.title.length <= 45);
  }
});

test('refuses malformed envelopes, prototype names, oversized records and unobserved signals', () => {
  for (const invalid of [null, [], { ...feed(), version: 2 }, { ...feed(), updatedAt: 'today' },
    { ...feed(), updatedAt: date(2) }, { ...feed(), trades: {} }, feed(...Array(999).fill(trade([])))]) {
    assert.throws(() => parseLive(invalid, now));
  }
  const valid = trade([search()], 'software');
  const result = parseLive(feed(null, trade([search()],'constructor'), trade([kin()],'__proto__'),
    { ...valid, id: 'bad', proof: false }, valid, trade([kin()],'software')), now);
  assert.deepEqual(Object.keys(result.byTrade), ['software']);
  assert.deepEqual(result.byTrade.software.map(c => c.live), [search()]);
  for (const change of [{keyword:''}, {keyword:'가'.repeat(1000)}, {question:'비용\n명령'}, {signal:'다른 검색어'},
    {question:'비용 문의 010 0000 1234'}, {keyword:'비용 연락 예시@example.test'}, {question:'비용 https://example.com'},
    {question:'<b>비용</b>'}, {intent:'constructor'}, {kind:'other'}, {id:'kin:0'}, {id:'kin:1'}, {related:[]},
    {volume:-1}, {volume:Infinity}, {volume:5}, {volumeAt:'wrong'}, {volume:4.5,volumeAt:date(-1)}]) {
    assert.equal(parse({ ...kin(), ...change }).length, 0, JSON.stringify(change));
  }
  assert.equal(parse({ ...search(), question: kin().question, url: kin().url }).length, 0);
  assert.equal(parse({ ...search(), id: 'kin:123' }).length, 0);
});

test('allows only the exact HTTPS question document on KiN with matching identifiers', () => {
  const { url } = kin();
  assert.equal(parse({ ...kin(), url: url.replace('dirId=123&', '') }).length, 1);
  for (const bad of [undefined, url.replace('https:', 'http:'), url.replace('kin.', 'user@kin.'), url.replace('.com/', '.com.evil/'),
    url.replace('qna/', 'redirect/'), url.replace('123&','xx&'), url + '#x', url + '&next=else', url + '&docId=2',url + '0']) {
    assert.equal(parse({ ...kin(), url: bad }).length, 0, bad);
  }
});

test('expires by last observation, not recrawl or first appearance, and removes obsolete volume data', () => {
  for (const change of [{ seenAt: date(-31) }, { seenAt: date(1) }, { firstSeenAt: date(1) },
    { firstSeenAt: updatedAt }, { seenAt: '2026-12-31' }, { seenAt: '2026-12-32T09:00:00Z' }]) {
    assert.equal(parse({ ...kin(), ...change }).length, 0);
  }
  const [card] = parse({ ...kin(), seenAt: date(-30), volume: 123, volumeAt: date(-31) });
  assert.equal(card.live.volume, undefined);
  assert.equal(card.live.volumeAt, undefined);
  assert.equal(card.live.firstSeenAt, times.firstSeenAt);
});

test('loads only the public snapshot, passes its abort signal and handles HTTP failures', async () => {
  const previous = globalThis.fetch;
  const signal = new AbortController().signal;
  try {
    globalThis.fetch = async (url, options) => {
      assert.equal(url, '/data/customer-demand.json');
      assert.equal(options.signal, signal);
      assert.equal(options.cache, 'no-cache');
      return { ok: true, json: async () => ({ ...feed(), updatedAt: new Date().toISOString() }) };
    };
    assert.deepEqual(Object.keys((await loadLive(signal)).byTrade), []);
    globalThis.fetch = async () => ({ ok: false, status: 503 });
    await assert.rejects(loadLive(), /503/);
  } finally { globalThis.fetch = previous; }
});
