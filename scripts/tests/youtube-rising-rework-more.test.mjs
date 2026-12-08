// [2026-11-29] Wider filter of the "떡상 영상 보드" (owner: "최대한 다 거르게 해 주세요"): more title words, channel-name words, news and
// gossip shapes. A channel of the original-channel table is still never judged, so the net can be wide for everything else.
// Titles are samples of the real boards of 2026-11-28; an original (web drama, web entertainment, sketch, episode of a show) must stay "".
// Loaded by youtube-rising-rework.test.mjs (-> channels -> genres -> more -> floor -> youtube-rising.test.mjs, the file the deploy runs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRisingBoard, boardItems } from '../lib/youtube-rising-core.mjs';
import { CHANNELS } from '../lib/youtube-rising-channels.mjs';
import { reworkKind } from '../lib/youtube-rising-rework.mjs';

const kindOf = (title, extra = {}) => reworkKind({ title, categoryId: '24', channel: '채널', ...extra });

test('rework title words: review / impression / intro / ranking / reaction / "all episodes" shapes', () => {
  const rework = [
    '한국 영화 《폭설》 후기 | 약간 스포 있음', '슬픈열대 후기 약간 스포일러', '재혼 황후 소비에슈 원작 결말｜딸도 기억도 잃은 후회 황제', '소설 원작 결말 | 그 사람의 최후',
    '[결말] 마지막 장면의 의미', '시즌 2 예측 + 예고 해석', '엔딩 해석과 떡밥', '메인 예고편 나노 분석 3탄', '이번 달 영화 소개', '넷플릭스 드라마 추천 소개',
    '박진영·김민주 첫사랑까지 다 털린 레전드 TOP13 #예능 #코미디', 'TOP 5 웃긴 장면', '베스트 10 명대사', '올해의 순위 발표', '웃긴 레전드 장면 모음', '예능 명장면 BEST',
    '웃긴 영상 모아보기', '1화부터 12화까지 몰아서 봄', '드라마 4화부터 마지막화까지', '시즌 1 전편', '시즌1 전체 보기', '대만 반응 폭발', '외국인 리액션 모음', '[반응] 한국 노래 처음 듣고',
    '하필 일본 최강 킬러의 가족을 죽여버린 조직의 최후 [Full Movie]', '【시즌1】【한국어】 천재 의사의 비밀', '무료영화 마녀 Part2', '고아 출신 판사를 모욕한 예비 장모의 최후 #사연라디오',
    '[사연] 영문도 모른 채 살해당할 뻔한 썰', '시댁썰 사이다썰 카톡썰',
    // Movie / drama recap hooks seen on the real boards: paired fire emoji, ≪ ≫ around a film, "떴다", "실화", "명작", "흥행", "최후", "영화로 만드네".
    '🔥오직 싸이코패스만 뽑는🔥 최정예 특수부대가 전선에 투입되면', '≪신세계≫ ≪마녀≫ 그리고 킬러들이 복수에 나서', '와.. 장나라 연기 미쳤다.. [굿파트너] 시즌2 떴다..!',
    '개무시 당하던 여직원 하나가 회사를 휘청이게 만든 레전드 실화', '사이버펑크의 근간을 만든 SF 명작을 드라마로 만들어버렸다', '진짜 너무 재밌어서 흥행 1위 달성', '인간 쓰레기들의 최후',
    '《아덴만》 이걸 영화로 만드네ㄷㄷ',
    // Found on the second pass over the real boards: opinion / rating videos, explainers that end in 정리, a clip channel's programme tag.
    '같은 영화를 보고 정반대 평가? 라이너 vs 거의없다', '영화 평점 별점 총평', '디지털자산기본법 정부안 핵심 정리 (송금 수수료·쟁점) [화이트보드 정리]', '이번 주 핵심 정리', '이슈 정리 | 오늘의 상황',
    // AI-generated dramas (not made by a broadcaster or a person on screen).
    '《OUT OF LINE》 EP.03 SION | BL AI Drama', '[AI드라마] 마왕숙 1화', '청춘 BL 웹드라마 #bl #aibl', 'EP.10 [AI 드라마] 어른아이', '#ai드라마 #드라마숏츠', '다시, 사랑이라면 5화 | AI 로판 드라마',
  ];
  for (const title of rework) assert.equal(kindOf(title), 'rework', title);
});

test('rework channel names: review / reaction / movie / theatre / story / tale channels (outside the table) are re-edit channels', () => {
  const names = ['영화천국', '조은영화', '무비띵크_Movie Think', 'movie trip', '씨네코드', '시네마버튼', '노루네극장', '드라마 Net', '드라마퀸 (Drama Queen)', '명작맛집', '영화 한입',
    '머빈의 콘텐츠리뷰', '리뷰 봐야지', '요약왕', '결말포함TV', '맛있는 썰사연', '청년의 사연라디오', '스토리온AI', '옛썰tv', '필름 클립', '넷플리뷰 극장', '그래픽션', '히스토픽Hystopic', '인생 극작소', '픽잇 :Pick it'];
  for (const channel of names) assert.equal(kindOf('평범한 제목', { channel }), 'rework', channel);
  for (const channel of ['ai재생중', '따미 ai 스튜디오', 'AI판사', '김시선', '드림텔러 DREAMTELLER', '영반', '어바웃타임 (About Time)', '엘플릭스 [LPLIX]', '고몽', '엔스Ens', '무추']) {
    assert.equal(kindOf('평범한 제목', { channel }), 'rework', channel);
  }
  assert.equal(kindOf('평범한 제목', { channel: 'MAIN 스튜디오' }), '', '"ai" inside another word is not AI');
});

test('news: news words in the title, news / broadcaster-news channel names, gossip shapes', () => {
  const news = ['[속보] 오늘 오후 발표', '[단독] 한밤중 직원들 집합시킨 회장', '박민영의 뉴스브리핑 2026.11.27', '뉴스엔 안 나오는 미국 현상황', '기자 회견 전체', '앵커 멘트', '[LIVE] 오늘의 시황',
    '인피쉰 생방송 다시보기', '라이브 방송 중 사고', '【충격】 생방 중 대놓고 외도?!', '[논란] 사과문 올린 배우', '근황 공개된 전 아이돌', '🔥충격!! 이혼 발표한 스타', '열애설 터진 배우 결별설까지',
    '너무 일찍 하늘의 별이 된 여배우 TOP8 #연예계이슈 #연예인', '배우 사망 소식에 애도', '(경악) 폭로 이어져', '[이혼] 소송 시작',
    // True-crime and "사건 사고" stories, obituaries.
    '[사건사고] 불륜논란으로 결혼한지 한달만에 초고속 이혼', '이은해 가평 계곡 살인, 무기징역으로 뒤집힌 이유', '19년째 잡히지 않은 범인 | 교토 미제사건', '수색 37일 동안 범인이 한 일 | 도쿄 맨션 실종 사건',
    '오랜 투병 끝에 세상을 떠난 한국 드라마 배우 7명', '대한민국 대량 총기 사건, 우순경',
    // Legal / crime / politics commentary and "이슈" talk.
    '"현행범으로 즉시 체포" 면전에서 법정 모욕하자 재판관 대폭발', '총 손질하다 사고라던 신고자의 정체', 'AI안경 커닝 이슈인데 또 여자 몰카 걱정?', '일본 총리를 무시한 중국 때문에 난리가 난 상황',
    '식당 안까지 돌진한 차량.. 운전자는 어디로 #모닝와이드', '징역 12년 판결 다시 따져 보니'];
  for (const title of news) assert.equal(kindOf(title), 'news', title);
  for (const channel of ['크라임월드 TVKR', '범죄 연구소', '달리 [SBS DALI] - SBS 공식']) assert.equal(kindOf('평범한 제목', { channel }), 'news', channel);
  for (const channel of ['연예뒤집기', '셀럽인생', '인간잔상', '포커스돌', '영원한 별', '한사람을기억하다', '뼈속까지리마인']) assert.equal(kindOf('평범한 제목', { channel }), 'news', channel);
  for (const channel of ['TV조선', '채널A 뉴스', 'MBN', 'YTN', '연합뉴스TV', 'KBS News', 'JTBC News', '시사저널', '장르만 여의도 시사']) assert.equal(kindOf('평범한 제목', { channel }), 'news', channel);
});

test('what must stay: web drama, web entertainment, sketch, an episode of a show, a "소개팅", "단독주택" are not hidden', () => {
  const keep = [
    '[웹드라마] 첫사랑이 돌아왔다 | EP.1', '너 나랑 안 사겨봤잖아', '??? : 야, 신병 너네 누나 예쁘냐?', '기수열외 아저씨..', '술 취한 여사친과 러브젠가를 하면 벌어지는 일',
    '전남친의 현여친이 나와 너무 닮았다ㅣ영업중EP.89 [EN]', '황금기수 KBS 22기 개그맨 세 명이 모이면? | 개 세 모 2 | EP.07', '소개팅남이 재미없는 개그를 쉴세없이 한다면??', '[짠한형 EP.172] 완강 후 바로 찾아온 일타강사',
    '[다시보기] 사극 시트콤 오포졸 16화 풀영상', '12화 하이라이트 | 박정연의 도움을 받아', '탁재훈 형사 콩트', '정리정돈 꿀팁 5가지', '결말을 바꿨다 | 웹예능 EP.3', '결말이 바뀐 웹드라마 EP.2',
    '우리집 단독주택 한 바퀴 | 집 소개', '직장인 콩트 - 회식 편', '내 반려견 소개합니다', '멸망전 EP.09 | 시즌3',
  ];
  for (const title of keep) assert.equal(kindOf(title, { channel: '웹채널' }), '', title);
});

test('a channel of the table is never judged, even when its name or title says review, news or reaction', () => {
  const [first] = CHANNELS;
  assert.equal(reworkKind({ title: '영화 리뷰 | 결말 | 속보', categoryId: '25', channel: `${first.name} 뉴스 리뷰`, channelId: first.id }), '', 'a table channel found by the chart or the search');
  assert.equal(reworkKind({ title: '영화 리뷰', categoryId: '24', channel: '리뷰 채널', channelId: 'UCzzzzzzzzzzzzzzzzzzzzzz' }), 'rework', 'another channel number is judged');
});

const raw = (id, over = {}) => ({ videoId: id, title: `제목 ${id}`, categoryId: '24', channel: '채널', viewCount: 1000, publishedAt: '2026-11-29T00:00:00.000Z', genre: '', source: 'chart', ...over });

test('board: an item of a table channel that came from the chart is tagged original (and never judged); the others are not', () => {
  const [first] = CHANNELS;
  const built = boardItems(buildRisingBoard([
    raw('a0000000001', { channelId: first.id, title: '영화 리뷰 모음', channel: '리뷰 채널' }),
    raw('a0000000002', { channelId: 'UCzzzzzzzzzzzzzzzzzzzzzz', title: '영화 리뷰 모음' }),
  ], null, Date.parse('2026-11-29T09:00:00Z')));
  const byId = Object.fromEntries(built.map((item) => [item.videoId, item]));
  assert.deepEqual([byId.a0000000001.kind, byId.a0000000001.original], ['', true]);
  assert.deepEqual([byId.a0000000002.kind, byId.a0000000002.original], ['rework', false]);
});

// [2026-11-29, later] Owner: "최대한 다 거르게" — what is not a drama / entertainment / comedy / web content by its YouTube category is
// `kind: 'other'` (game, music, science & tech, sports, cars, animals, travel, how-to & style, education, nonprofit). It goes behind everything
// else and is the first to be cut like news and re-edits, but a table channel and the house genre (another screen reads it) stay untouched.
test("other: a video of a game / music / tech / sports / car / pet / travel / how-to / education / nonprofit category is 'other'", () => {
  for (const categoryId of ['20', '10', '28', '17', '2', '15', '19', '26', '27', '29']) assert.equal(kindOf('평범한 제목', { categoryId }), 'other', `category ${categoryId}`);
  for (const categoryId of ['24', '23', '22', '1', '', undefined]) assert.equal(kindOf('평범한 제목', { categoryId }), '', `category ${categoryId} stays`);
});

test("other: K-pop / music acts, trailers, vlogs, food shows and ASMR are 'other' even in the entertainment category", () => {
  const titles = ['[#2026MAMA] LE SSERAFIM - Saki', '[KPOP IN PUBLIC | TIMES SQUARE] 라이트', '[여기서요?] A2O LITE - NEON | 커버댄스 Dance Cover', '[어벤져스: 둠스데이] 메인 예고편', '천천히 강렬하게 | 공식 예고편 | 넷플릭스',
    '출산 전 마지막 브이로그', '불닭 낙지 해산물 FLEX! 매운 볶음짬뽕 먹방', '[SUB] 장원영 ASMR 샤베트 소리', 'Day in my life vlog'];
  for (const title of titles) assert.equal(kindOf(title), 'other', title);
  for (const channel of ['Mnet K-POP', 'EPIK HIGH', 'RESCENE', 'CORTIS', 'A2O LITE', 'ENHYPEN', 'MY:RAKL (미라클)', 'BIGBANG']) assert.equal(kindOf('평범한 제목', { channel }), 'other', channel);
  assert.equal(kindOf('먹방 콩트 EP.1', { channelId: CHANNELS[0].id }), '', 'a table channel stays');
});

test('other: news and re-edit win over other; a table channel and the house genres are never judged', () => {
  assert.equal(kindOf('평범한 제목', { categoryId: '25' }), 'news');
  assert.equal(kindOf('[속보] 오늘 발표', { categoryId: '20' }), 'news', 'a news word beats a game category');
  assert.equal(kindOf('영화 리뷰 결말포함', { categoryId: '20' }), 'rework', 'a re-edit word beats a game category');
  assert.equal(kindOf('평범한 제목', { categoryId: '20', channelId: CHANNELS[0].id }), '', 'a table channel');
  assert.equal(kindOf('평범한 제목', { categoryId: '20', original: true }), '');
  assert.equal(kindOf('집 인테리어 팁', { categoryId: '26', genre: 'house' }), '', 'the house genre is left as it was');
  assert.equal(kindOf('[속보] 집 인테리어', { categoryId: '25', genre: 'house' }), '');
  assert.equal(kindOf('Tiny house tour vlog', { categoryId: '26', genre: 'house-world' }), '', 'the world house row too (2026-12-08): a how-to category or the word vlog does not cut it');
  assert.equal(kindOf('Tiny house tour vlog', { categoryId: '26', genre: 'variety' }), 'other', 'the same video under another genre is judged as before');
});

test('board: "other" items sit behind the clean ones and are cut first when the reserved items do not fit', () => {
  const NOW = Date.parse('2026-11-29T09:00:00Z');
  const at = (n, extra) => ({ videoId: `o${String(n).padStart(10, '0')}`, title: `제목 ${n}`, categoryId: '24', channel: '채널', publishedAt: '2026-11-29T00:00:00.000Z', genre: '', source: 'chart', ...extra });
  const clean = Array.from({ length: 30 }, (_, n) => at(n, { viewCount: 1000 + n }));
  const games = Array.from({ length: 10 }, (_, n) => at(100 + n, { viewCount: 9_000_000 - n, categoryId: '20' }));
  const built = boardItems(buildRisingBoard([...games, ...clean], null, NOW));
  assert.deepEqual(built.map((item) => item.kind), [...Array(30).fill(''), ...Array(10).fill('other')]);
  const full = Array.from({ length: 1000 }, (_, n) => at(1000 + n, { viewCount: 100 + n, genre: `g${n % 20}`, source: 'search', categoryId: n % 2 ? '20' : '24' }));
  const cut = boardItems(buildRisingBoard(full, null, NOW, { maxItems: 600, genreCap: 50, genreFloor: 50 }));
  assert.equal(cut.length, 600);
  assert.ok(cut.filter((item) => item.kind === '').length >= cut.filter((item) => item.kind === 'other').length, 'the clean ones are kept first');
  assert.equal(cut.filter((item) => item.kind === '').length, 500, 'all 500 clean items stay; the 100 slots left go to "other"');
});
