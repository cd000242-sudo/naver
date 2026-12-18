import test from 'node:test';
import assert from 'node:assert/strict';
import { createLoader } from './helpers/load-ts.mjs';

const { citationAngle } = createLoader()('../../src/lib/citationAngles.ts');

// The live feed rotates. Keep these editorial cases even after a new batch arrives.
const seeds = [
    '기차 지연 보상 기준', '석박지 깍두기 차이', '폐가전 무상수거 서비스 예약', '여권사진 규격 변환', '에버랜드 발렛파킹 예약',
    '양조간장 501 701 차이', '유튜브 스튜디오 pc버전', '롯데리아 쿠폰 사용 불가', '증명사진 사이즈 변환', '초롱무 알타리 차이',
    '책 pdf 스캔 가격', '다이소 증명사진 출력 매장', '대전 시티투어버스 예약', '카니발 풀체인지 시기', '티빙 cgv 쿠폰 사용법',
    '금영노래방 노래검색', '대한항공 출도착 조회', '하이록스 크로스핏 차이', 'cgv 재고 조회', '토장 된장 차이',
    '소니코리아 정품등록', 'skt 확정기변 방법', 'sk 로밍 요금제', 'iptime 설치도우미', '티켓베이 우천취소',
    '광명 지역화폐 사용처', '롯데시네마 재고 조회', '볼트업 충전요금', '나트랑 공항 혼잡도 조회', '숲나들이e',
    '프리젠테이션 폰트', 'localsend', '빼빼로 지함 차이', '스코어센터 설치', '챗지피티 go plus 차이',
    '포켓몬고 체육관 신청', '부가세 예정고지 분납 신청', '최마태 사진전 예약', '메키 쿠폰 등록', '강일테니스장 예약',
];

test('every seed has an original reader decision, verification, practical aid, action and update trigger', () => {
    const plans = seeds.map(citationAngle);
    for (const field of ['question', 'title', 'verify', 'extra', 'next', 'watch']) {
        assert.equal(new Set(plans.map(p => p[field])).size, seeds.length, field);
    }
    for (const [index, p] of plans.entries()) {
        const keyword = seeds[index];
        assert.match(p.question, /\?$/, keyword);
        assert.ok(p.title.length >= 12 && p.title.length <= 60, keyword);
        assert.ok(p.verify.length >= 25 && p.extra.length >= 24, keyword);
        assert.match(p.next, /저장|클릭|복사|열기|연 횟수|계산|완료|출력|재방문|다운로드|이동|선택|조회|사용|실행|공유|비교/, keyword);
        assert.match(p.next, /기록하세요\.$/, keyword);
        assert.match(p.watch, /확인하세요\.$/, keyword);
        assert.ok(p.focus.length >= 2 && p.focus.length <= 4, keyword);
        assert.equal(new Set(p.focus).size, p.focus.length);
        for (const term of p.focus) assert.match(term, /^[가-힣]{2,8}$/, keyword);
        assert.doesNotMatch(JSON.stringify(p), /https?:|인용 확률|노출 보장|구매 유도|무조건|해당 주제/, keyword);
    }
});

test('time-sensitive and ambiguous requests preserve the limits of official evidence', () => {
    assert.match(citationAngle('카니발 풀체인지 시기').verify, /기아/);
    assert.match(citationAngle('나트랑 공항 혼잡도 조회').verify, /대기/);
    assert.match(citationAngle('부가세 예정고지 분납 신청').verify, /국세청/);
    assert.match(citationAngle('포켓몬고 체육관 신청').verify, /체육관/);
    assert.match(citationAngle('여권사진 규격 변환').verify, /외교부/);
    assert.match(citationAngle('챗지피티 go plus 차이').verify, /OpenAI/);
    assert.notDeepEqual(citationAngle('CGV 재고 조회').focus, citationAngle('롯데시네마 재고 조회').focus);
});

test('normalized lookup returns independent results with editable focus terms', () => {
    const first = citationAngle('  CGV  재고조회 ');
    assert.deepEqual(first, citationAngle('cgv 재고 조회'));
    first.focus.push('변경');
    first.title = '';
    assert.deepEqual(citationAngle('숲나들e'), citationAngle('숲나들이e'));
    assert.ok(!citationAngle('cgv 재고 조회').focus.includes('변경'));
    assert.ok(citationAngle('cgv 재고 조회').title);
});

test('unseen keywords retain context and cannot masquerade as verified facts', () => {
    const p = citationAngle('  별빛  축제\n예약  ');
    assert.match(p.title, /별빛 축제 예약/);
    assert.match(p.question, /별빛 축제 예약/);
    assert.match(p.verify, /공식/);
    assert.match(p.extra, /마감/);
    assert.match(citationAngle('작업실 대관 가격').extra, /추가 비용/);
    assert.match(citationAngle('노트북 모델 차이').extra, /같은 조건/);
    assert.match(citationAngle('달의 위상').extra, /비교표/);
    for (const word of ['', undefined, null, '__proto__', '<script>\u202e', '가'.repeat(1000)]) {
        const fallback = citationAngle(word);
        assert.ok(fallback.title.length > 0 && fallback.title.length < 100);
        assert.doesNotMatch(JSON.stringify(fallback), /[<>\u202e]/);
    }
});
