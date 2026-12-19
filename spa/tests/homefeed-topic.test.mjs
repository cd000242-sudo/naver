import test from 'node:test';
import assert from 'node:assert/strict';
import { benchmarkTopic } from '../src/lib/homefeedTopic.mjs';
import * as topics from '../src/lib/homefeedTopic.mjs';
import { normalizeBenchmarkBoard, benchmarkView, filterBenchmarks } from '../src/lib/homefeedBenchmarkModel.mjs';
import { mergeLiveBoard } from '../src/lib/homefeedLive.mjs';

const now = '2026-12-04T00:00:00Z';
const examples = [
  ['fashion', '패션·뷰티', '늘 청순했는데... 로마에서 속 비치는 샤넬 드레스 입고 나타난 고윤정 패션', '패션'],
  ['beauty', '패션·뷰티', "'제니의 워너비..' 50대 전도연 연말 파티메이크업", '뷰티'],
  ['moisturizer', '여행·생활', '겨울철 속건조 수분크림 추천, 에스테틱 물광 보습 홈케어', '뷰티'],
  ['phone', '자동차·IT', '갤럭시 S27 울트라 출시일 스펙 가격 프로 모델 나온다고?', 'IT'],
  ['car', '자동차·IT', '“카니발 계약 취소좀요” 압도적인 크기에 900km 달리는 7인승 미니밴 등장', '자동차'],
  ['football', '스포츠·게임', '모레노 감독 정식 선임, 60년 넘은 아시안컵 한 풀어줄까', '스포츠'],
  ['game', '스포츠·게임', '포켓몬 신작 게임 출시일과 닌텐도 스위치 버전 비교', '게임'],
];
const snapshot = { schemaVersion: 1, generatedAt: now, sources: [], candidates: examples.map(([id, category, title]) => ({ id, category, title, capturedAt: now })) };

test('기사 소재로 패션·뷰티, 자동차·IT, 스포츠·게임의 각 주제를 구분한다', () => {
  for (const [, category, title, expected] of examples) {
    assert.equal(benchmarkTopic({ category, title }), expected, title);
  }
});

test('저장된 판에서도 각 카드는 자기 주제 필터에 한 번만 표시되고 전체 개수는 유지된다', () => {
  const items = benchmarkView(normalizeBenchmarkBoard(snapshot), Date.parse(now)).candidates;
  const ids = (category, query = '') => filterBenchmarks(items, { category, query }).map(row => row.id).sort();
  assert.deepEqual(ids('패션'), ['fashion']);
  assert.deepEqual(ids('뷰티'), ['beauty', 'moisturizer']);
  assert.deepEqual(ids('뷰티', '전도연'), ['beauty']);
  assert.deepEqual(ids('패션', '전도연'), []);
  const topics = [...new Set(examples.map(example => example[3]))];
  assert.deepEqual(topics.flatMap(topic => ids(topic)).sort(), ids('전체'));
  assert.equal(ids('전체').length, snapshot.candidates.length);
});

test('나는 솔로 본편은 프로그램명과 기수·출연자명을 인식하고 외전과 무관한 글은 제외한다', () => {
  for (const title of ['나는 솔로 35기 정숙 원피스 패션','나는SOLO 35기','나솔35기 첫인상 선택','35기 영호의 첫인상','영식의 선택, 솔로나라 35번지','나는솔로 35기 정숙의 여행']) {
    assert.equal(benchmarkTopic({title,category:'연예'}),'나는 솔로',title);
  }
  assert.equal(benchmarkTopic({title:'첫 만남의 엇갈린 표',keyword:'나는 솔로 35기'}),'나는 솔로');
  for (const title of ['나솔사계 18기 영식','나는 SOLO, 그 후 사랑은 계속된다 35기 영호','나는솔로 사계 10기 정숙','나는 솔로 18기 영식 사계민박','계약결혼 32기 영수','나솔로몬','나는 솔로몬의 지혜','영수증과 35기 신입 교육','35기 영수증 정리','방송에서 나는 솔로곡을 불렀다']) {
    assert.notEqual(benchmarkTopic({title}),'나는 솔로',title);
  }
  assert.notEqual(benchmarkTopic({title:'나솔사계 35기 영수',category:'나는 솔로'}),'나는 솔로');
  assert.equal(benchmarkTopic({title:'첫인상 선택',category:'나는 솔로'}),'나는 솔로');
  assert.notEqual(benchmarkTopic({title:'신작 드라마',sources:[{topic:'나는 솔로'}]}),'나는 솔로');
});

test('솔로 분류는 0건일 때도 선택 가능하고 48시간 이내 자료에서 기준 기수를 먼저 표시한다',()=>{
  const at=Date.parse(now);
  const choices=topics.benchmarkCategories(new Map(),'전체');
  assert.ok(choices.includes('나는 솔로'));
  assert.equal(choices.filter(c=>c==='나는 솔로').length,1);
  const article=(id,title,hours=1)=>({id,title,category:'나는 솔로',publishedAt:new Date(at-hours*3600000).toISOString()});
  const items=[article('prior','나는 솔로 34기'),article('current','나는 SOLO 35기 촬영지'),article('unknown','나는 솔로'),article('old','35기 정숙',49),article('future','35기 정숙',-1),article('next','나솔 35기 정숙')];
  const fresh=items.filter(c=>topics.recentSoloReference(c,at));
  assert.deepEqual(topics.currentSoloFirst(fresh,35).map(c=>c.id),['current','next','prior','unknown']);
  assert.equal(topics.soloSeasonLabel(items[0],35),'이전 기수 · 34기');
  assert.equal(topics.soloSeasonLabel(items[1],35),'35기');
  assert.equal(topics.soloSeasonLabel(article('pictures','나는 솔로 35기 사진'),35),'35기');
  assert.equal(topics.soloSeasonLabel(items[2],35),'기수 미확인');
  assert.equal(topics.soloSeasonLabel(article('mix','35기와 34기 비교'),35),'여러 기수');
  assert.equal(items[0].id,'prior');
  assert.equal(topics.recentSoloReference({category:'나는 솔로',capturedAt:now},at),false);
});

test('나는 솔로 전용 필터는 기존 검토 상태와 키워드 검색을 유지하고 별칭도 찾는다',()=>{
  const board=normalizeBenchmarkBoard({...snapshot,candidates:[
    {title:'나는 SOLO 35기 정숙 첫인상',category:'문화·연예',status:'verify',capturedAt:now},
    {title:'나솔 34기 정숙',category:'연예',status:'review-now',capturedAt:now},
    {title:'나솔사계 35기 정숙',category:'연예',status:'review-now',capturedAt:now},
  ]});
  const cards=benchmarkView(board,Date.parse(now)).candidates;
  assert.equal(filterBenchmarks(cards,{category:'연예'}).length,1);
  assert.equal(filterBenchmarks(cards,{category:'나는 솔로'}).length,2);
  assert.equal(filterBenchmarks(cards,{category:'나는 솔로',query:'나는솔로',status:'verify'}).length,1);
  assert.equal(filterBenchmarks(cards,{category:'나는 솔로',query:'나솔 35기'}).length,1);
  assert.equal(filterBenchmarks(cards,{category:'나는 솔로',query:'정숙',status:'review-now'}).length,1);
  assert.equal(filterBenchmarks(cards,{category:'나는 솔로',query:'나솔사계'}).length,0);
});

test('알 수 없는 저장 분야도 카드 제목을 읽을 수 있다', () => {
  assert.equal(benchmarkTopic({ category: 'constructor', title: '연말 파티 메이크업' }), '뷰티');
});

test('새로 수집한 RSS를 화면 모델로 읽어도 패션 채널의 메이크업 글은 뷰티에서 보인다', () => {
  const title = '연말 파티 메이크업 립스틱과 아이섀도 컬러 비교';
  const feed = { id: 'fashion', name: '패션 블로그', platform: 'naver-blog', topic: '연예인 패션', status: 'ok',
    text: `<rss><channel><title>패션 블로그</title><item><title>${title}</title><link>https://blog.naver.com/fashion/123</link><description>메이크업 색조 비교</description><pubDate>Fri, 04 Dec 2026 08:00:00 +0900</pubDate></item></channel></rss>` };
  const live = mergeLiveBoard({ ...snapshot, candidates: [] }, [feed], now);
  const cards = normalizeBenchmarkBoard(live).candidates;
  assert.deepEqual(filterBenchmarks(cards, { category: '뷰티' }).map(row => row.title), [title]);
  assert.deepEqual(filterBenchmarks(cards, { category: '패션' }), []);
});
