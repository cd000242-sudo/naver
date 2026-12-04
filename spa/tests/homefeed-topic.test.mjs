import test from 'node:test';
import assert from 'node:assert/strict';
import { benchmarkTopic } from '../src/lib/homefeedTopic.mjs';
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
