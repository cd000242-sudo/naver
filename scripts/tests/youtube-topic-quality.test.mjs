import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isUsefulYoutubeTopic, isUsefulYoutubeLead, isRelevantYoutubeTopic, isWritableYoutubeTopic, subjectOf, cleanYoutubeSnapshot } from '../../spa/src/lib/youtubeTopicQuality.mjs';

test('인물 조회와 사이트 이동용 검색어는 글감에서 제외한다', () => {
  for (const query of ['리센느 나무위키', '고윤정나무위키', '김승원 프로필', '용혜인 나이', '리니지클래식 인벤', '고윤정 인스타 주소', '박준형 와이프', '장원영 국적', '배우 MBTI', '', null]) {
    assert.equal(isUsefulYoutubeTopic(query), false, String(query));
  }
});
test('사건·제품·사용법과 구매 판단 검색어는 유지한다', () => {
  for (const query of ['갤럭시 폴드8 가격', '나연 혀클리너', '아이폰 프로필 사진 변경', '신병4 사보타주', '청년도약계좌 신청기간', '윈도우 단축키']) {
    assert.equal(isUsefulYoutubeTopic(query), true, query);
  }
});
test('이전 스냅샷과 확장어도 같은 기준으로 정제하며 수집 시각은 바꾸지 않는다', () => {
  const source = { collectedAt: '2026-09-05T19:33:30.243Z', rows: [
    { keyword: '고윤정 나무위키', expansions: [] },
    { keyword: '갤럭시 폴드8 가격', video: { title: '갤럭시 폴드8 사용해 봤습니다' }, expansions: ['갤럭시 폴드8 나무위키', '갤럭시 폴드8 가격 비교'] },
  ] };
  const output = cleanYoutubeSnapshot(source);
  assert.equal(output.collectedAt, source.collectedAt);
  assert.equal(output.rows.length, 1);
  assert.deepEqual(output.rows[0].expansions, ['갤럭시 폴드8 가격 비교']);
  assert.equal(source.rows.length, 2);
  assert.deepEqual(cleanYoutubeSnapshot(null).rows, []);
  assert.deepEqual(cleanYoutubeSnapshot({ rows: [null] }).rows, []);
});

test('연도와 숫자만 있는 제목 조각으로 다른 사건의 자동완성을 수집하지 않는다', () => {
  for (const lead of ['2026', '2026년', '2026년 9월', '9/5', '', null]) assert.equal(isUsefulYoutubeLead(lead), false, String(lead));
  for (const lead of ['갤럭시 폴드8', '나연 혀클리너', '2026 LCK', '신병4']) assert.equal(isUsefulYoutubeLead(lead), true, lead);
});

test('같은 앞 단어라도 영상에 없는 다른 인물·작품·사건으로 확장하지 않는다', () => {
  for (const [keyword, title] of [
    ['2026 고2 9모', 'GEN vs HLE | 2026 Wooribank LCK Playoffs'],
    ['유리 틸레만스', '대화 금지인데 더 시끄러움 #유리 #김규원 #김연경'],
    ['틈만나면 정해인', '현빈도 내기 싫었던 점심값 #틈만나면 #현빈 #우도환'],
    ['신들린 로맨스', '신들린 그녀의 오디션 #스케치코미디'],
    ['갤럭시 폴드8 가격', ''],
  ]) assert.equal(isRelevantYoutubeTopic(keyword, title), false, keyword);
});

test('영상에 확인되는 제품과 사건은 실제 자동완성의 구매·사용법 확장을 유지한다', () => {
  for (const [keyword, title] of [
    ['나연 혀클리너', '나연이 쓰는 혀 클리너 공개'],
    ['갤럭시 폴드8 가격 비교', '갤럭시 폴드8 플립8 직접 써 봤어요'],
    ['구광모 파양 이유', '구광모 회장 파양 소송 왜?'],
    ['신병4 재방송 시간', '#신병4 4회 #쇼츠'],
    ['신병4 몇부작', '#신병4 4회 #쇼츠'],
    ['VCT 퍼시픽 일정', 'GE vs T1 - VCT 퍼시픽 스테이지 2'],
  ]) assert.equal(isRelevantYoutubeTopic(keyword, title), true, keyword);
});

test('화면에서도 관계없는 캐시 행과 확장어를 제거하고 수집 시각을 유지한다', () => {
  const source = { collectedAt: '2026-09-05T21:44:31Z', rows: [
    { keyword: '유리 틸레만스', video: { title: '#유리 #김연경' } },
    { keyword: '틈만나면 현빈', video: { title: '#틈만나면 #현빈' }, expansions: ['틈만나면 현빈 다시보기', '틈만나면 정해인'] },
  ] };
  const result = cleanYoutubeSnapshot(source);
  assert.equal(result.collectedAt, source.collectedAt);
  assert.deepEqual(result.rows.map((row) => row.keyword), ['틈만나면 현빈']);
  assert.deepEqual(result.rows[0].expansions, ['틈만나면 현빈 다시보기']);
  assert.equal(source.rows.length, 2);
});

test('글로 쓸 만한 말만 남긴다: 채널 이름, 재방송 시간, 게임 은어, 정치와 범죄는 뺀다', () => {
  const video = (title, channel, categoryId = '24') => ({ title, channel, categoryId });
  for (const [keyword, at] of [
    ['감스트 232', video('감스트 찐텐 안 내기 챌린지 16단계!! 232', '감스트GAMST')],
    ['팡이요', video('20시간 노방종 [팡이요, 메이플스토리]', '팡이요', '20')],
    ['이강태', video('내연견이 아프기 시작했다 #이강태', 'K-아빠 이강태', '15')],
    ['비서진 재방송', video('이서진의 반전 타격 실력 #비서진 #SBS', '판테라쇼츠', '17')],
    ['틈만나면 편성표', video('갑자기 혼미해진 틈주인 #틈만나면', 'JAM뷰JAM')],
    ['증바람', video("증바람 역겨움 1순위 '튕기는벌 이즈'", '웅플', '20')],
    ['여상원', video('여상원 전 윤리위원장 전격 합류', '쓴소리TV', '25')],
    ['funny cat', video('funny cat #funny', 'nothy')],
  ]) assert.equal(isWritableYoutubeTopic(keyword, at), false, keyword);
  for (const [keyword, at] of [
    ['천천히 강렬하게 등장인물', video('첫 무대 앞둔 설현보다 더 바빴던 세 사람 #천천히강렬하게', '멜로컷')],
    ['크카당 레시피', video('크카당 레시피 실시간 제작', '하뉴두뉴', '26')],
    ['지스비 윤활왁스', video('[GISBI] 지스비 산업용 고체형 윤활왁스', '잼툴', '28')],
    ['실버팰리스 출시일', video('실버팰리스 최종 리뷰', '샘웨', '20')],
    ['침착맨 책상', video('침착맨 책상 공개', '침착맨')],
  ]) assert.equal(isWritableYoutubeTopic(keyword, at), true, keyword);
  assert.equal(isWritableYoutubeTopic('여호크', video('여호크 트레이서 후기', '쫀지', '20'), ['여호크 출시일']), true);
});

test('같은 작품에서 갈라진 말은 한 소재로 센다', () => {
  assert.equal(subjectOf('굿파트너2 촬영지'), subjectOf('굿파트너2 등장인물'));
  assert.notEqual(subjectOf('굿파트너2 촬영지'), subjectOf('신의 구슬 촬영지'));
});

test('한 낱말이 두 낱말의 근거가 되지 않는다', () => {
  assert.equal(isRelevantYoutubeTopic('크리스마스 리스', '1부 리니지m : 크리스마스 니까. 린m 해야지'), false);
  assert.equal(isRelevantYoutubeTopic('크리스마스 리스', '솔방울로 만드는 크리스마스 리스'), true);
});
