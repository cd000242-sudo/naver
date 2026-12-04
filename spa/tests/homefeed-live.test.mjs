/**
 * 홈판 벤치마크 실시간 판(2026-10-01) — spa/src/lib/homefeedLive.mjs.
 *
 * 규칙은 leword-app scripts/homefeed-benchmarks-core.cjs 와 같아야 한다. 아래 '묶기 · 추천' 사례는 그쪽
 * scripts/homefeed-benchmarks.test.cjs 와 **같은 사례**다 — 한쪽만 바꾸면 여기서 드러난다.
 * (2026-10-01 실원문 18곳으로 대조: 게시물 18/18 원천 완전 일치, 카드 81/81 내용 일치.)
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as live from '../src/lib/homefeedLive.mjs';

const now = '2026-09-28T14:00:00.000Z';
const post = (extra = {}) => ({ sourceId: 'sample', platform: 'naver-blog', name: '표본', title: '서울 장기전세 만기 확인', url: 'https://blog.naver.com/sample/123', summary: '서울 장기전세 20년 만기를 앞두고 확인할 내용입니다.', publishedAt: now, capturedAt: now, eventAt: null, metrics: { views: null, likes: null, comments: null }, ...extra });
const other = (id, title, extra = {}) => post({ sourceId: id, url: `https://blog.naver.com/${id}/9${id.length}1`, title, summary: `${title} 요약입니다.`, ...extra });
const build = (posts) => live.buildLiveCandidates(posts, now);

test('같은 원문을 퍼 나른 것은 한 소재지만 독립 근거가 아니다', () => {
  const result = build([post(), post({ sourceId: 'other', url: 'https://blog.naver.com/other/456' })]);
  assert.equal(result.length, 1);
  assert.equal(result[0].recommended, false);
  assert.ok(result[0].flags.includes('possible-syndication'));
});
test('조사·붙여쓰기가 달라도 같은 소재는 한 묶음이고, 채널 두 곳이면 추천이다', () => {
  const result = build([other('a', '디올과 원영의 만남 🎀'), other('bb', '🎀 디올원영 어떤데?')]);
  assert.equal(result.length, 1);
  assert.equal(result[0].recommended, true);
  assert.equal(result[0].status, 'review-now');
});
test('공통어 · 한 낱말 · 나라 이름 · 질문 틀 · 숫자 든 말만 겹치면 다른 소재다', () => {
  const pairs = [
    ['260930 에스파 카리나 (katarinabluu) 인스타그램', '260930 아이브 레이 (reinyourheart) 인스타그램'],
    ['디올과 원영의 만남', '기다렸던 디올 현진 등장'],
    ['“일본도 다낭도 아니었다” 추석 해외여행 1위, 중국 한국인들 몰린 곳', '[한국 v 중국] 배준호 역전골 ㄷㄷㄷㄷㄷ'],
    ['죽은 구교환 "72시간 뒤 다시 부활" 예매 1위 영화 부활남 원작과 뭐가 다를까', '최민식X한소희 ‘인턴’, 원작과 뭐가 다를까 한국판'],
    ['🚨윤남노가 2년 동안 서먹했던', '소녀시대 탈퇴 후 12년 만에 마린룩으로 냉면 무대 제시카 그동안 무슨 일이 있었나'],
  ];
  for (const [a, b] of pairs) assert.equal(build([other('a', a), other('bb', b)]).length, 2, `${a} / ${b}`);
});
test('채널 한 곳뿐이면 추천이 아니고, 많은 채널이 다룬 소재가 앞에 선다', () => {
  assert.equal(build([other('a', '디올과 원영의 만남 🎀')])[0].status, 'verify');
  const result = build([other('a', '안세영 금메달 포상금 얼마'), other('bb', '안세영 금메달 포상금 공개'), other('ccc', '디올과 원영의 만남'), other('dddd', '디올원영 어떤데'), other('eeeee', '원영 디올 행사 사진')]);
  assert.equal(new Set(result[0].sources.map((s) => s.id)).size, 3);
});
test('30장 상한 없음 · 48시간이 지난 소재는 싣지 않는다 · 협찬은 추천 불가', () => {
  assert.equal(build(Array.from({ length: 45 }, (_, i) => other(`s${i}`, `가나${i}다 라마${i}바 사아${i}자`))).length, 45);
  assert.equal(build([post({ publishedAt: '2026-09-25T10:00:00Z' })]).length, 0);
  const sponsored = build([post({ summary: '업체로부터 제품을 무상 제공받았습니다.' })])[0];
  assert.equal(sponsored.recommended, false);
  assert.ok(sponsored.flags.includes('sponsored'));
});

test('RSS — 작품명 꺾쇠는 글자로 남기고, CDATA · 태그 · 엔티티를 수집기와 같게 푼다', () => {
  const xml = '<rss><channel><title>표본 블로그</title><item><title><![CDATA[죽은 구교환 영화 <부활남: 더 레드> 원작과 뭐가 다를까?]]></title><link>https://blog.naver.com/sample/123?fromRss=true</link><description><![CDATA[<b>본문</b> &amp; 설명<script>bad()</script>]]></description><pubDate>Mon, 28 Sep 2026 10:00:00 +0900</pubDate></item><item><title>위험</title><link>https://evil.test/a</link></item></channel></rss>';
  const { name, posts } = live.parseRss(xml, { id: 'sample', platform: 'naver-blog' }, now);
  assert.equal(name, '표본 블로그');
  assert.equal(posts.length, 1);
  assert.equal(posts[0].title, '죽은 구교환 영화 <부활남: 더 레드> 원작과 뭐가 다를까?');
  assert.equal(posts[0].url, 'https://blog.naver.com/sample/123');
  assert.equal(posts[0].summary, '본문 & 설명');
});
test('영문 꺾쇠(태그로 읽힘)는 빈칸 없이 벗긴다 — 수집기 cheerio 와 같다(실원문 mira841213)', () => {
  assert.equal(live.plainText('솔로곡인<Dream>으로 베스트 팝'), '솔로곡인으로 베스트 팝');
  assert.equal(live.plainText('영화 <부활남: 더 레드> 원작'), '영화 <부활남: 더 레드> 원작');
});
test('네이트 · 이슈링크 — 제목 · 공감 · 댓글 · 시각을 뽑는다', () => {
  const nate = '<a href="//news.nate.com/view/20260930n32410?mid=n1009" class="lt1"><span class="tb"><h2 class="tit">허진호 감독, 역사 논란</h2><span class="desc"> 허진호 감독이 입을 열었다. </span></span><span class="rnk-emotion"><span class="img">공감수</span><span class="emcnt"><em>358</em></span></span></a>';
  const n = live.parseNate(nate, { id: 'nate-ent', platform: 'news-ranking', url: 'https://news.nate.com/rank/emoticon?cate=ent' }, now).posts[0];
  assert.equal(n.url, 'https://news.nate.com/view/20260930n32410');
  assert.equal(n.title, '허진호 감독, 역사 논란');
  assert.equal(n.reactionCount, 358);
  const il = "<tr><td class='h5'>1</br> <small>펨코</small></td><td><div class='first_title'><span class='title'><a href='https://www.issuelink.co.kr/community/go/fmkorea/10396146863'>이동진: 말씀드립니다 <small>[2066]</small></a></span></div><div class=\"second_date\"> <span>2026-09-28 20:30:00</span></div></td></tr>";
  const c = live.parseCommunity(il, { id: 'issuelink', platform: 'community-ranking', url: 'https://www.issuelink.co.kr/community/listview/all/24/comment/_blank' }, now).posts[0];
  assert.equal(c.title, '이동진: 말씀드립니다');
  assert.equal(c.metrics.comments, 2066);
  assert.equal(c.name, '이슈링크 · 펨코');
  assert.equal(c.publishedAt, '2026-09-28T11:30:00.000Z');
});

test('합치기 — 인스타는 CI 판에서 되살려 함께 묶고, 홈판 제목은 같은 원문 주소의 CI 카드에서 가져온다', () => {
  const rss = (id, title, logNo) => ({ id, platform: 'naver-blog', name: id, status: 'ok', text: `<rss><channel><title>${id}</title><item><title>${title}</title><link>https://blog.naver.com/${id}/${logNo}</link><description>${title} 요약</description><pubDate>Mon, 28 Sep 2026 20:00:00 +0900</pubDate></item></channel></rss>` });
  const board = {
    schemaVersion: 1, generatedAt: '2026-09-28T10:00:00Z', status: 'partial',
    sources: [{ id: 'a', platform: 'naver-blog', url: 'https://blog.naver.com/a', status: 'ok' }, { id: 'ig', platform: 'instagram', url: 'https://www.instagram.com/ig/', status: 'ok', postCount: 1 }],
    candidates: [
      { id: 'x', title: '디올과 원영의 만남', homeTitles: ['제목 하나'], capturedAt: now, sources: [{ id: 'a', platform: 'naver-blog', url: 'https://blog.naver.com/a/111', title: '디올과 원영의 만남' }] },
      { id: 'y', title: '원영 디올 행사', capturedAt: now, sources: [{ id: 'ig', platform: 'instagram', url: 'https://www.instagram.com/p/ABC123/', title: '원영 디올 행사 🎀', summary: '원영 디올 행사 사진', publishedAt: '2026-09-28T09:00:00Z', metrics: { views: null, likes: 900, comments: 20 } }] },
    ],
  };
  const merged = live.mergeLiveBoard(board, [rss('a', '디올과 원영의 만남', 111), { id: 'b', platform: 'naver-blog', name: 'b', status: 'failed' }], now);
  assert.equal(merged.live, true);
  assert.equal(merged.generatedAt, now);
  const card = merged.candidates.find((c) => c.sources.some((s) => s.url === 'https://blog.naver.com/a/111'));
  assert.deepEqual(card.homeTitles, ['제목 하나']);
  assert.ok(card.sources.some((s) => s.platform === 'instagram'), '인스타 게시물이 같은 소재로 묶였다');
  assert.equal(card.recommended, true);
  assert.equal(merged.sources.find((s) => s.id === 'b').status, 'failed');
  assert.equal(merged.sources.find((s) => s.id === 'ig').status, 'ok');
  assert.equal(merged.sources.find((s) => s.id === 'a').capturedAt, now);
});

test('실시간에서 실패한 출처는 CI 판이 그 출처로 잡은 글을 되살린다 — 유튜브 RSS 404 처럼 들쭉날쭉한 원천(2026-10-01)', () => {
  const board = {
    schemaVersion: 1, generatedAt: '2026-09-28T10:00:00Z', status: 'partial',
    sources: [{ id: 'yt', platform: 'youtube', url: 'https://www.youtube.com/@yt', status: 'ok', postCount: 1, capturedAt: '2026-09-28T10:00:00Z' }, { id: 'dead', platform: 'naver-blog', url: 'https://blog.naver.com/dead', status: 'failed' }],
    candidates: [{ id: 'v', title: '디올과 원영의 만남', capturedAt: now, sources: [{ id: 'yt', platform: 'youtube', name: 'yt', url: 'https://www.youtube.com/watch?v=abcdefghijk', title: '디올과 원영의 만남 영상', summary: '디올 원영 행사', publishedAt: '2026-09-28T09:00:00Z', metrics: { views: 1200, likes: null, comments: null } }] }],
  };
  const feeds = [{ id: 'yt', platform: 'youtube', name: 'yt', status: 'failed', reason: 'HTTP 404' }, { id: 'dead', platform: 'naver-blog', name: 'dead', status: 'ok', text: '<rss><channel></channel></rss>' }];
  const merged = live.mergeLiveBoard(board, feeds, now);
  const yt = merged.sources.find((s) => s.id === 'yt');
  assert.equal(yt.status, 'ok', '되살린 출처는 확인 필요로 세지 않는다');
  assert.equal(yt.capturedAt, '2026-09-28T10:00:00Z', '되살린 출처는 CI 수집 시각을 그대로 단다');
  assert.ok(merged.candidates.some((c) => c.sources.some((s) => s.url === 'https://www.youtube.com/watch?v=abcdefghijk')));
  assert.equal(merged.sources.find((s) => s.id === 'dead').status, 'failed', 'CI 도 실패한 출처는 그대로 실패');
});
test('실시간 원문은 키 없는 액션 하나로만 받고 AI 를 부르지 않는다', () => {
  const src = readFileSync(fileURLToPath(new URL('../src/lib/homefeedLiveFetch.ts', import.meta.url)), 'utf8');
  assert.match(src, /callWorkerRaw\('homefeed-benchmark-feeds', \{ batch: String\(batch\) \}\)/);
  assert.doesNotMatch(src, /loadUserKeys|licenseCode|api\.openai\.com|api\.anthropic\.com|generativelanguage/);
  assert.doesNotMatch(readFileSync(fileURLToPath(new URL('../src/lib/homefeedLive.mjs', import.meta.url)), 'utf8'), /\bfetch\(|Math\.random\(/);
});
test('일반어로만 · 구체어 하나로만 겹치면 다른 소재, 구체어 둘이면 같은 소재(수집기와 같은 사례)', () => {
  const apart = [
    ['그랜저 계약 취소각? 정신 차리고 바뀐 디자인 BMW 알피나.', '"드디어 정신차렷나" 실물 공개에 그랜저 취소합니다'],
    ['공룡 얼굴 복원도 근황.jpg', '요즘 2030 여자들이 목숨건다는 동안 얼굴 포인트'],
    ['한채영 미모는 회춘했는데... 아쉬운 패션 스타일 근황', '순간 ‘지디인 줄’.. 살 붙고 확 달라진 연예인 공항패션'],
    // 2026-12-04 customer report: a card about one actress's short cut showed 20 titles about another singer.
    // The two posts shared only "머리" (inside "앞머리") and "어울리" — a body part and an opinion verb, not a subject.
    ['"의외로 너무 잘 어울리는데?"..긴 머리보다 숏컷이 잘 어울린 30대 여배우', '카리나는 앞머리 없는게 잘 어울리는 이유'],
  ];
  for (const [a, b] of apart) assert.equal(build([other('a', a), other('bb', b)]).length, 2, `${a} / ${b}`);
  assert.equal(build([other('a', '전지현 생로랑 파리 패션쇼 착장 공개'), other('bb', '쌩얼로 등장... 전지현 생로랑 공항 패션')]).length, 1);
  assert.equal(build([other('a', 'SNS 난리 난 산타걸 카리나, 앞머리 하나로 이렇게 달라진다고?'), other('bb', '카리나는 앞머리 없는게 잘 어울리는 이유')]).length, 1);
});
test('분야 — 자동차·IT · 건강, 제목 단서 없으면 출처 주제(수집기와 같은 사례)', () => {
  assert.equal(live.category('그랜저 하이브리드 연비 실제로 타보니'), '자동차·IT');
  assert.equal(live.category('아이폰 18 프로 출시일과 가격 정리'), '자동차·IT');
  assert.equal(live.category('이제 과태료에 벌점까지 깜빡이 키셨나요'), '자동차·IT');
  assert.equal(live.category('위고비 끊고 26일 만에 10kg 뺀 식단'), '건강');
  assert.equal(live.category('요즘 다들 이렇게 한다는 그것', ['IT/차테크', 'IT/차테크', '스포츠']), '자동차·IT');
  assert.equal(live.category('요즘 다들 이렇게 한다는 그것', ['건강 상식']), '건강');
  assert.equal(live.category('요즘 다들 이렇게 한다는 그것'), '사회·이슈');
  assert.equal(live.category('손흥민 결승골 터진 순간 아시안게임', ['IT/차테크']), '스포츠·게임');
  assert.equal(live.category('41홈런으로 홈런왕 굳히나 기아타이거즈 김도영'), '스포츠·게임');
});
// 2026-10-08: 카드는 늘 요약이 있어서 블로그 주제가 아니라 제목 · 요약 단서로 분야가 정해진다(블로그 주제는 요약 없는 글만)
test('실시간 판도 CI 판 카드 분야 — 제목에 단서가 없으면 요약 단서로', () => {
  const board = { schemaVersion: 1, generatedAt: now, status: 'partial', sources: [{ id: 'car1', platform: 'naver-blog', url: 'https://blog.naver.com/car1', status: 'ok', topic: 'IT/차테크' }], candidates: [] };
  const feeds = [{ id: 'car1', platform: 'naver-blog', name: 'car1', status: 'ok', text: '<rss><channel><title>car1</title><item><title>요즘 다들 이렇게 한다는 그것</title><link>https://blog.naver.com/car1/111</link><description>신형 그랜저를 한 달 타 보니 연비가 이렇게 나왔습니다</description><pubDate>Mon, 28 Sep 2026 20:00:00 +0900</pubDate></item></channel></rss>' }];
  const merged = live.mergeLiveBoard(board, feeds, now);
  assert.equal(merged.candidates[0].category, '자동차·IT');
});

// 2026-10-08 사장님 "카테고리 제대로 — 차범근 · 부캉이 · 마케팅 글이 자동차·IT" — 출처 블로그 주제(IT/차테크)만 보고 넣었다.
// 제목 → 요약 순으로 단서를 찾고, 블로그 주제는 요약이 아예 없는 글에만 쓴다(요약이 있는데 단서가 없으면 사회·이슈).
test('분야 — 요약까지 보고, 요약이 있으면 블로그 주제를 믿지 않는다(차범근 · 부캉이 · 마케팅 실사고)', () => {
  const IT = ['IT/차테크', 'IT/차테크', 'IT/차테크'];
  assert.equal(live.category("[에나가]손흥민, 전설 차범근 넘었다... A매치 최다 59호골 '새 역사'", IT, '우즈베크전서 프리킥 선제골 A매치 4연전 마지막 경기'), '스포츠·게임');
  assert.equal(live.category('부산 상어 부캉이 정체는? 이름부터 특별한 흑상어 이야기', IT, '"부산에 상어가 나타났다"는 소식에 한동안 관심이 뜨거웠죠. 바로 부캉이예요. 약 3m 크기의 암컷 흑상어였어요'), '사회·이슈');
  assert.equal(live.category('10월 7일 마케팅 뉴스', IT, '1. 유튜브 MAU 5074만명, 넷플릭스의 3배 넘어 9월 국내 유튜브 앱 월간 이용자, 쿠팡은 3565만명'), '사회·이슈');
  assert.equal(live.category('요즘 다들 이렇게 한다는 그것', IT, '신형 그랜저를 한 달 타 보니 연비가 이렇게 나왔습니다'), '자동차·IT');
  assert.equal(live.category('요즘 다들 이렇게 한다는 그것', IT, ''), '자동차·IT', '요약이 없으면 예전처럼 블로그 주제');
});

// 2026-10-10 사장님 "이렇게 쓰세요 · 반드시 · 넣지 말 것이 하드코딩 — '한겨울에 눈 내립니다' 같은 뻔한 소리".
// 실시간 판은 안내를 짓지 않는다(빈칸) — CI 가 구독 AI 로 지은 안내만 같은 원문 주소로 이어 붙인다.
test('작성 안내 — 실시간 판은 뻔한 문장을 찍지 않고, CI 카드의 AI 안내를 같은 원문 주소로 이어 받는다', () => {
  const rss = (id, title, logNo) => ({ id, platform: 'naver-blog', name: id, status: 'ok', text: `<rss><channel><title>${id}</title><item><title>${title}</title><link>https://blog.naver.com/${id}/${logNo}</link><description>${title} 요약</description><pubDate>Mon, 28 Sep 2026 20:00:00 +0900</pubDate></item></channel></rss>` });
  const guide = { writingDirection: '동구동락 축제 라인업 검색 수요를 노린다.', searchTargets: ['동구동락 축제 라인업'], mustInclude: ['리센느 무대 시간', '날짜별 라인업 표'], mustAvoid: ['멤버 개인사 추측'], verificationNeeded: ['대전 동구청 공지의 최종 일정'] };
  const board = {
    schemaVersion: 1, generatedAt: '2026-09-28T10:00:00Z', status: 'partial',
    sources: [{ id: 'a', platform: 'naver-blog', url: 'https://blog.naver.com/a', status: 'ok' }, { id: 'b', platform: 'naver-blog', url: 'https://blog.naver.com/b', status: 'ok' }],
    candidates: [{ id: 'x', title: '대전 동구동락 축제 리센느 무대', capturedAt: now, ...guide, sources: [{ id: 'a', platform: 'naver-blog', url: 'https://blog.naver.com/a/111', title: '대전 동구동락 축제 리센느 무대' }] }],
  };
  const merged = live.mergeLiveBoard(board, [rss('a', '대전 동구동락 축제 리센느 무대', 111), rss('b', '그랜저 하이브리드 연비 실제로 타보니', 222)], now);
  const withGuide = merged.candidates.find((c) => c.sources.some((s) => s.url === 'https://blog.naver.com/a/111'));
  for (const [k, v] of Object.entries(guide)) assert.deepEqual(withGuide[k], v, k);
  const bare = merged.candidates.find((c) => c.sources.some((s) => s.url === 'https://blog.naver.com/b/222'));
  assert.equal(bare.writingDirection, '');
  assert.deepEqual(bare.mustInclude, []);
  assert.deepEqual(bare.mustAvoid, []);
  assert.deepEqual(bare.searchTargets, []);
  assert.deepEqual(bare.verificationNeeded, [], '어느 카드에나 붙던 "사건 날짜 · 사진 원작자" 확인은 뺐다');
  const src = readFileSync(fileURLToPath(new URL('../src/lib/homefeedLive.mjs', import.meta.url)), 'utf8');
  assert.doesNotMatch(src, /독자의 질문에 답하는 해설|원문 링크와 발행일|사진 원작자와 재사용 조건/);
});

/*
 * 2026-10-27 실측 추천 규칙 — 수집기(scripts/homefeed-benchmarks-core.cjs)와 같다. 화면의 실시간 판이 예전 규칙으로
 * 추천을 다시 매기면 CI 규칙이 덮인다. CI 판이 싣는 홈판 상위 이력(homefeedTopBlogs)을 받아 같은 규칙을 쓴다.
 */
const otherPost = (id, title, extra = {}) => post({ sourceId: id, url: `https://blog.naver.com/${id}/9${id.length}1`, title, summary: `${title} 요약입니다.`, ...extra });
test('실시간 판도 홈판 상위 이력 · 공감 10+ 규칙을 쓴다(이력이 없으면 예전 규칙)', () => {
  const pair = (likes) => [otherPost('a', '디올과 원영의 만남 🎀', { metrics: { views: null, likes, comments: null } }), otherPost('b', '🎀 디올원영 어떤데?')];
  assert.equal(live.buildLiveCandidates(pair(null), now)[0].recommended, true);
  assert.equal(live.buildLiveCandidates(pair(null), now, new Map(), new Map([['zzz', 3]]))[0].recommended, false);
  const hist = live.buildLiveCandidates(pair(null), now, new Map(), new Map([['b', 3]]))[0];
  assert.equal(hist.recommended, true);
  assert.equal(hist.sources.find((s) => s.url.includes('/b/')).homefeedTops, 3);
  assert.equal(live.buildLiveCandidates(pair(12), now, new Map(), new Map([['zzz', 3]]))[0].recommended, true);
});
// 비평 5번(2026-10-27) — 수집기 scripts/homefeed-benchmarks.test.cjs 와 같은 사례.
test('실시간 판도 일반인 출연자 논란 · 일반인 사건은 추천하지 않는다 — 데이트 공개 · 비유("살인 태클")는 그대로', () => {
  const card = (a, b) => { const r = build([other('a', a), other('b', b)]); assert.equal(r.length, 1, `${a} / ${b}`); return r[0]; };
  const feud = card('나는솔로 31기 상철 불화설 다시 나온 이유', '31기 상철 불화설 진짜일까 나는솔로');
  assert.equal(feud.recommended, false);
  assert.ok(feud.flags.includes('private-person'));
  assert.equal(card('강서구 동거녀 살인 사건 전말', '강서구 동거녀 살인 사건 실체').recommended, false);
  assert.equal(card('나는솔로 32기 옥순 광수 낙엽길 데이트 공개', '32기 옥순 광수 낙엽길 데이트 나는솔로').recommended, true);
  assert.equal(card('황문기 김진수 살인 태클 시즌아웃', '김진수 살인 태클 황문기 시즌아웃 수술').recommended, true);
});
test('실시간 판도 같은 소재 추천은 3장까지 — 넷째부터 추천에서 빠지고 판에는 남는다', () => {
  const words = [['사과', '포도', '수박', '참외'], ['기차', '버스', '택시', '지하철'], ['연필', '지우개', '공책', '가위'], ['바다', '하늘', '구름', '바람']];
  const result = build(words.flatMap((w, i) => [other(`p${i}`, `100일의 거짓말 ${w.join(' ')}`), other(`q${i}`, `${w.join(' ')} 100일의 거짓말 이야기`)]));
  assert.equal(result.length, 4);
  assert.equal(result.filter((c) => c.recommended).length, 3);
  assert.match(result.at(-1).why.join(' '), /같은 소재 추천이 이미 3장/);
  assert.equal(result.at(-1).recommended, false);
});
