import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recommendForBlog, trialMetrics } from '../src/lib/trialRecommendations.mjs';

const now = Date.parse('2027-01-02T09:00:00+09:00');
const row = (keyword, category = '스타·연예인', fields = {}) =>
    ({ keyword, category, searchVolume: 1200, documentCount: 400, ...fields });
const posts = [{ title: '아이유 콘서트 첫날 후기', views: 500 }, { title: '아이유 응원봉 연결 방법' }];
const run = (items, overrides) => recommendForBlog({ now, posts, items, ...overrides });

test('real title links outrank broad category matches and unrelated high volume is excluded', () => {
    const best = Object.freeze(row('아이유 팬클럽 선예매', '스타·연예인', { id: 2 }));
    const items = Object.freeze([
        row('전기차 출고 일정', '자동차', { searchVolume: 900000 }),
        row('신인 아이돌 컴백 일정', '스타·연예인', { searchVolume: 40000 }),
        best,
    ]);
    const picks = run(items, { category: '스타/연예인' });
    assert.deepEqual(picks.map(p => p.keyword), [best.keyword, items[1].keyword]);
    assert.equal(picks[0].id, 2);
    assert.ok(posts.some(p => p.title === picks[0].matchedTitle));
    assert.match(picks[0].reason, /아이유/);
    assert.match(picks[0].reason, /1,200/);
    assert.match(picks[0].reason, /400/);
    assert.ok(picks[0].suggestedTitle.includes(best.keyword));
    assert.equal(new Set(picks[0].outline).size, 3);
    assert.match(picks[0].outline.join(' '), /예매|팬클럽/);
    assert.deepEqual(run(items, { category: '스타/연예인' }), picks);
    assert.ok(!('reason' in best));
});

test('topic mismatch cannot pass on common words, bad board labels or a misleading supplied title', () => {
    const items = [
        row('전기차 가격 비교', '자동차', { title: '아이유 콘서트' }),
        row('전기차 충전 요금'),
        row('전기차 가격', '기타'),
        row('추천 방법', '기타'),
    ];
    assert.deepEqual(run(items, { posts: [{ title: '배우 팬미팅 가격 비교 및 추천 방법' }], category: '연예' }), []);
    assert.deepEqual(run(items, { posts: [{ title: '정말 좋은 가격 비교 및 추천 방법' }] }), []);
    assert.deepEqual(run(items, { posts: [] }), []);
});

test('honors the declared topic when no usable posts exist, without pretending there was a match', () => {
    const [pick] = run([row('팬미팅 응모 방법')], { posts: [], category: '스타·연예인' });
    assert.equal(pick.matchedTitle, null);
    assert.match(pick.reason, /스타·연예인/);
    assert.doesNotMatch(pick.reason, /내 글|조회수|확률|보장/);
});

test('infers Naver subjects from posts without forcing a single category across blogs', () => {
    const cases = [
        ['고양이와 강아지 간식', '반려동물', '반려견 사료 급여량'],
        ['신생아 분유 기록', '육아·결혼', '아기 이유식 준비물'],
        ['콘서트 응원봉 후기', '스타·연예인', '아이돌 팬미팅 일정'],
        ['전기차 충전 리뷰', '자동차', '신차 출고 기간'],
        ['제주도 국내여행 코스', '국내여행', '경주 여행 숙소'],
        ['도쿄 해외여행 준비', '세계여행', '출국 수하물 규정'],
        ['카페 웨이팅 기록', '맛집', '서울 브런치 식당'],
        ['김치찌개 조리법', '요리·레시피', '간장 양념 레시피'],
        ['아이폰 설정 방법', 'IT·컴퓨터', '갤럭시 백업 방법'],
        ['전세 대출 이자', '비즈니스·경제', '예금 금리 비교'],
        ['립스틱 발색 기록', '패션·미용', '여름 코디 추천'],
        ['화분 분갈이', '원예·재배', '다육이 물주기'],
        ['독서모임 서평 쓰기', '문학·책', '소설 추천'],
        ['기초 영어 회화', '어학·외국어', '일본어 단어 공부'],
    ];
    for (const [title, category, keyword] of cases) {
        const [pick] = run([row(keyword, category)], { posts: [{ title }] });
        assert.equal(pick?.matchedTitle, title, category);
        assert.ok(pick.outline.every(step => step.length > 5));
    }
    const [direct] = run([row('보드마카 리필', '기타')], { posts: [{ title: '보드마카 지우기' }] });
    assert.match(direct.reason, /보드마카/);
});

test('filters already written phrases, duplicates, unverified counts and crowded results before limiting', () => {
    const items = [
        row('아이유콘서트'), row('아이유 응원봉-연결'), row('아이유 티켓 가격', undefined, { documentCount: 900000 }),
        row('아이유 팬카페', undefined, { searchVolume: NaN }), row('아이유 신곡', undefined, { documentCount: null }),
        row('아이유 팬클럽', undefined, { manyPosts: true }), row('아이유 앨범 예약'), row('아이유앨범 예약'),
        row('아이유 멤버십 일정'), row('아이유 팬미팅 티켓'), row('아이유 포토카드 구매'),
    ];
    const result = run(items, { limit: 10 });
    assert.equal(result.length, 4);
    assert.equal(new Set(result.map(r => r.keyword.replace(/\s+/g, ''))).size, 4);
    assert.equal(run(items).length, 3);
    assert.deepEqual(run(items, { limit: 1 }), result.slice(0, 1));
    assert.deepEqual(run(items, { limit: 0 }), []);
});

test('rejects stale, future, expired and invalid measurements even if the board was just fetched', () => {
    const bad = [
        { measuredAt: '2026-12-01' }, { measuredAt: '2027-02-01' }, { measuredAt: 'recent' },
        { measuredAt: new Date(now).toISOString(), searchVolumeMeasuredAt: '2026-12-01' },
        { expiresAt: '2027-01-01' }, { stale: true }, { seasonPeakMonth: 8 },
    ];
    const fresh = row('아이유 팬클럽 인증', undefined, { measuredAt: '2027-01-01', seasonPeakMonth: 2 });
    const items = [row('2024 아이유 콘서트 일정'), ...bad.map((fields, i) => row('아이유 예매 ' + i, undefined, fields)), fresh];
    assert.deepEqual(run(items).map(p => p.keyword), [fresh.keyword]);
});

test('malformed input and markup are not promoted to writing prompts', () => {
    assert.deepEqual(recommendForBlog(null), []);
    assert.deepEqual(run([null, {}, row(''), row('아이유 <img src=x>'), row('아이유 https://example.com')]), []);
    assert.deepEqual(run([row('아이유 앨범')], { posts: [null, { title: 42 }] }), []);
    const [pick] = run([row('아이유 앨범', undefined, { title: '무조건 1위 보장' })]);
    assert.doesNotMatch(pick.suggestedTitle, /보장/);
});

test('rank improvements use previous minus current, missing measurements stay unknown', () => {
    const tracked = Object.freeze([
        { keyword: '아이유', previousRank: 14, rank: 8 }, { keyword: '팬클럽', previousRank: 5, rank: 15 },
        { keyword: '예매', previousRank: 10, rank: 10 }, { keyword: '신곡', rank: 1 },
        { keyword: '컴백', previousRank: 3, rank: null }, { keyword: '미측정' }, { keyword: '오류', rank: 0 },
    ]);
    const stats = trialMetrics({ posts, tracked, visitors: 0, previousVisitors: 16 });
    assert.equal(stats.trackedCount, 7);
    assert.equal(stats.rankedCount, 4);
    assert.equal(stats.top10Count, 3);
    assert.equal(stats.risingCount, 1);
    assert.equal(stats.fallingCount, 1);
    assert.deepEqual(stats.rows.map(r => r.delta), [6, -10, 0, null, null, null, null]);
    assert.deepEqual(stats.rows.map(r => r.status), ['up', 'down', 'same', 'first', 'unranked', 'unknown', 'unknown']);
    assert.equal(stats.visitors, 0);
    assert.equal(stats.visitorDelta, -16);
    assert.equal(stats.postCount, 2);
    assert.equal(stats.measuredPosts, 1);
    assert.equal(stats.totalViews, 500);
});

test('missing traffic is not a zero, malformed rows and duplicate records do not inflate totals', () => {
    const empty = trialMetrics(null);
    assert.equal(empty.totalViews, null);
    assert.equal(empty.visitors, null);
    assert.equal(empty.visitorDelta, null);
    const stats = trialMetrics({
        posts: [{ title: '첫 글', views: 0, url: 'a' }, { title: '첫 글', views: 0, url: 'a' }, { title: '두 번째 글', views: -1 }, null],
        tracked: [null, { keyword: '' }, { keyword: 'A BC', rank: 21 }, { keyword: 'abc', rank: 21 }],
        visitors: 5, previousVisitors: null,
    });
    assert.equal(stats.totalViews, 0);
    assert.equal(stats.measuredPosts, 1);
    assert.equal(stats.postCount, 2);
    assert.equal(stats.trackedCount, 1);
    assert.equal(stats.visitorDelta, null);
});

test('rejects wrong labels even without an explicit profile category and allows mixed-topic phrases', () => {
    const rows = [row('전기차 출고 기간'), row('아이유 콘서트 일정')];
    assert.deepEqual(run(rows).map(item => item.keyword), ['아이유 콘서트 일정']);
    const [look] = run([row('아이유 공항 패션')], { category: '연예인' });
    assert.match(look.reason, /아이유/);
});

const petBlog = { posts: [{ title: '강아지 산책 일지' }], category: '반려동물' };
test('a few exceptional ratios do not crowd out every other relevant personal match',()=>{
    const pool=Array.from({length:15},(_,i)=>row('반려견 용품 '+i,'반려동물',{searchVolume:i<3?12000:550}));
    const sets=new Set();
    for(let i=0;i<200;i++)sets.add(run(pool,{...petBlog,seed:'blog'+i}).map(x=>x.keyword).sort().join('|'));
    assert.ok(sets.size>70,String(sets.size));
});
test('do not suggest unrelated family, ceremonial or game searches using a misleading topic tag',()=>{
    const business=['49제 날짜 계산','절 49재 비용','이혼서류 양식 받는곳','톤틴연금 가입나이'].map(x=>row(x,'비즈니스·경제'));
    const rows=run(business,{posts:[{title:'금리 경제 전망'}],seed:'blog2027'});
    assert.deepEqual(rows.map(x=>x.keyword),['톤틴연금 가입나이']);
    const pets=['큐티펫 파티 쿠폰','로얄캐닌센서블4KG','반려견 사료 추천'].map(x=>row(x,'반려동물'));
    assert.deepEqual(run(pets,{...petBlog,seed:'blog2027'}).map(x=>x.keyword),['반려견 사료 추천']);
    const games=[row('포키 게임','게임'),row('닌텐도 e숍','게임')];
    for(const seed of ['a','b','c'])assert.equal(run(games,{posts:[{title:'닌텐도 게임 체험'}],seed})[0].keyword,'닌텐도 e숍');
});
test('January travel and transport suggestions skip seasonal ticket and toll searches but keep evergreen titles',()=>{
    const items = [row('추석 도로비 무료','자동차'),row('추석 톨비 무료','자동차'),
        row('겨울 전기차 충전요금','자동차'),row('유성온천크리스마스축제','국내여행'),row('크리스마스의 악몽 영화','영화')];
    const posts=[{title:'자동차 여행 국내여행 영화'}];
    const picks=at=>recommendForBlog({items,posts,now:Date.parse(at+'T01:00:00+09:00'),seed:'fixture',limit:10}).map(x=>x.keyword);
    assert.deepEqual(picks('2027-01-02').sort(),[items[2].keyword,items[4].keyword].sort());
    assert.ok(picks('2027-09-10').includes(items[0].keyword));
    assert.ok(picks('2027-12-23').includes(items[3].keyword));
});
const petRows = ['반려견 사료 고르기', '고양이 발톱 관리', '반려견 이동장 크기', '고양이 장난감 추천',
    '반려견 간식 보관법', '고양이 급수기 세척', '반려견 목욕 순서', '고양이 털 관리',
    '반려견 하네스 선택', '고양이 모래 비교', '반려견 배변 훈련', '고양이 캣타워 위치']
    .map((word, i) => row(word, petBlog.category, { searchVolume: 2400 - i * 4 }));
const seeds = Array.from({ length: 100 }, (_, i) => 'server-fixture-' + i);
const petPicks = (items, seed) => run(items, { ...petBlog, seed });

test('server seeds vary comparable picks while each account gets a stable, relevant and unique set', () => {
    const items = [...petRows, petRows[0], row('전기차 충전소', '자동차', { searchVolume: 90000 })];
    const first = new Set(), triples = new Set();
    for (const seed of seeds) {
        const picks = petPicks(items, seed);
        assert.deepEqual(petPicks(items, seed), picks);
        assert.deepEqual(petPicks([...items].reverse(),seed),picks);
        assert.ok(picks.every(p=>p.keyword.startsWith('반려견')));
        const words = picks.map(p => p.keyword);
        assert.equal(words.length, 3);
        assert.equal(new Set(words).size, 3);
        assert.ok(words.every(word => petRows.some(r => r.keyword === word)));
        first.add(words[0]);
        triples.add(words.sort().join('|'));
    }
    assert.ok(first.size >= 5 && triples.size > 10, 'first picks ' + first.size + ', unordered triples ' + triples.size);
});

test('strongest direct match stays first across seeds while its suggested title varies', () => {
    const direct = row('강아지 산책 준비물', petBlog.category);
    const titles = new Set();
    for (const seed of seeds) {
        const [top] = petPicks([...petRows, direct], seed);
        assert.equal(top.keyword, direct.keyword);
        assert.equal(top.matchedTitle, petBlog.posts[0].title);
        assert.ok(top.suggestedTitle.includes(direct.keyword));
        titles.add(top.suggestedTitle);
    }
    assert.ok(titles.size >= 2, 'title variants ' + titles.size);
});

test('title and outline address the query, independent of the allocated phrasing', () => {
    for (const [keyword,category,goal,avoid] of [
        ['제주 숙소 예약','국내여행', /숙박|체크인/, /예매|공연/],
        ['전기차 충전소','자동차', /충전기|커넥터/, /차량 구매|제원|연식/],
        ['스마트폰 무선 충전기','IT·컴퓨터', /기기|설정/, /주차|빈 충전기|내 차/],
        ['초동 대처 방법','기타', /확인/, /앨범|차트|발매일/],
        ['새 앨범 초동 판매량','스타·연예인', /집계/, /콘서트|예매/],
        ['보드마카 리필','기타', /확인/, /\?부터|\? 한눈/],
    ])for(const seed of seeds.slice(0,20)){
        const [p]=run([row(keyword,category)],{posts:[{title:keyword.split(' ').find(word=>word.length>1)+' 이야기'}],seed});
        assert.ok(p,keyword);
        const full=p.suggestedTitle+' '+p.outline.join(' ');
        assert.match(full,goal);assert.doesNotMatch(full,avoid);
    }
});
test('unseeded calls keep the original ratio ordering, evidence, headline and outline', () => {
    const expected = petRows.slice(0, 3).map(item => ({
        ...item, matchedTitle: petBlog.posts[0].title,
        reason: '내 글 ‘강아지 산책 일지’과 같은 반려동물 주제예요. 월 검색량 ' + item.searchVolume.toLocaleString('ko-KR') + '회 · 문서 400건',
        suggestedTitle: item.keyword + ', 준비할 때 확인할 점',
        outline: ['대상과 사용 시기', '준비물과 사용 순서', '주의사항과 전문가에게 확인할 부분'],
    }));
    assert.deepEqual(run([...petRows].reverse(), petBlog), expected);
});
