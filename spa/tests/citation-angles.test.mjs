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

// One intent per taxonomy label. Use frozen examples, not a network-dependent daily fixture.
const rotation = [
    ['문학·책','맨큐의 경제학',/판본|개정판/,/출판사/],
    ['영화','오디세이 상영일정',/시간표|예매/,/영화관|극장/],
    ['미술·디자인','아크릴 키링 주문제작',/인쇄|재단/,/제작|작업/],
    ['공연·전시','대전 콘서트 예매',/좌석|입장/,/주최|예매처/],
    ['음악','가을길 리코더 악보',/조성|음역|악기/,/출판|권리/],
    ['드라마','재혼황후 몇부작',/회차|공개/,/방송사|제작사/],
    ['스타·연예인','리센느 앨범 사전예약',/특전|초동|버전/,/유통사|소속사/],
    ['만화·애니','전생슬 5기',/시즌|원작/,/배급|출판|제작/],
    ['방송','천만기인쇼 시청률',/수도권|전국/,/조사|시청률/],
    ['일상·생각','방문택배 예약',/집하|수거/,/택배|운송/],
    ['육아·결혼','산후조리원 가격',/입실|퇴실|보호자/,/조리원/],
    ['반려동물','삽살개 분양',/입양|보호소/,/보호|동물/],
    ['좋은글·이미지','부고문자 답장',/조문|위로/,/문자|원문/],
    ['패션·미용','기모 청바지',/실측|치수/,/브랜드|제조/],
    ['인테리어·DIY','주방 싱크대 교체',/철거|실측/,/시공|도면/],
    ['요리·레시피','갈비 핏물 빼는 방법',/손질|조리/,/조리|식약|농촌/],
    ['상품리뷰','가습기 추천',/세척|물통/,/제조|설명서/],
    ['원예·재배','호접란 물주기',/화분|흙|배지/,/농촌|농업/],
    ['게임','xp hero 쿠폰 코드',/서버|우편함/,/게임|운영/],
    ['스포츠','아시안게임 국가별 순위',/메달|집계/,/조직위|연맹/],
    ['사진','AI사진판독기',/오탐|원본/,/제작|개발|서비스/],
    ['자동차','고속도로 미납요금 조회',/미납|하이패스/,/도로공사/],
    ['취미','오천항 쭈꾸미배 예약',/출항|승선/,/선사|선박/],
    ['국내여행','군포 초막골 캠핑장 예약',/입실|차량|사이트/,/운영|시설/],
    ['세계여행','괌 eta 신청',/여권|탑승/,/입국|이민|국경/],
    ['맛집','호텔 뷔페 예약',/식사|입장/,/매장|식당|호텔/],
    ['IT·컴퓨터','ChatGPT 아스트라 가격',/요금|구독|결제/,/공식|제공사/],
    ['사회·정치','동백전 에너지바우처 신청',/가구|대상/,/기관|지자체/],
    ['건강·의학','감기약 가격',/포장|성분/,/식약처|의약품/],
    ['비즈니스·경제','알바 근로계약서 양식',/서명|서식/,/고용노동부/],
    ['어학·외국어','영어 회화 앱 무료',/체험|회화/,/제공|운영|공식/],
    ['교육·학문','모의고사 성적표 조회',/성적|응시/,/시행|평가원|교육청/],
];
test('32 rotating categories have a distinct question, primary check, example and reason to return',()=>{
    assert.equal(new Set(rotation.map(([topic])=>topic)).size,32);
    const titles=new Set();
    for(const [topic,word,feature,authority] of rotation){
        const p=citationAngle(word,topic);
        assert.match(p.verify,authority,word);
        assert.match(p.question+p.title+p.extra,feature,word);
        assert.ok(p.title.includes(word)&&p.title.length<=60,word);
        assert.match(p.question,/\?$/,word);
        assert.ok(p.extra.length>=24&&p.verify.length>=25,word);
        assert.match(p.next,/기록하세요\.$/);
        assert.match(p.watch,/확인하세요\.$/);
        assert.doesNotMatch(JSON.stringify(p),/내 경우에 맞는지|내 상황에 적용|해당 주제|보장|https?:/);
        assert.ok(p.focus.length>=2&&new Set(p.focus).size===p.focus.length);
        p.focus.forEach(term=>assert.match(term,/^[가-힣]{2,8}$/));
        titles.add(p.title);
    }
    assert.equal(titles.size,32);
});

test('explicit tasks override mislabeled topics, and incompatible intents do not share an outline',()=>{
    assert.match(citationAngle('아시안게임 메달 집계','게임').verify,/조직위|연맹/);
    assert.match(citationAngle('숙소 에어컨 설치 비용','국내여행').extra,/설치|시공/);
    assert.match(citationAngle('산후조리원 지원금 신청','육아·결혼').verify,/기관|지자체/);
    assert.notDeepEqual(citationAngle('오디세이 상영일정','영화').focus,citationAngle('오디세이 VOD','영화').focus);
    assert.notDeepEqual(citationAngle('방문택배 예약','일상·생각').focus,citationAngle('택배 송장 조회','좋은글·이미지').focus);
    assert.deepEqual(citationAngle('CGV 재고조회','게임'),citationAngle('cgv 재고 조회'));
    const p=citationAngle('방문택배 예약','일상·생각');
    p.focus.push('변경');
    assert.ok(!citationAngle('방문택배 예약','일상·생각').focus.includes('변경'));
});

test('similar words produce a decision at the right stage, not an unrelated aid',()=>{
    for(const [kw,topic,signal] of [
        ['포토카드바인더','스타·연예인',/고리|속지/],
        ['상토 배양토 차이','원예·재배',/파종|모종/],
        ['음방 요일','방송',/생방송|녹화/],
        ['모의고사 성적표 조회','교육·학문',/발급|조회|수령/],
        ['정수기설치비용','일상·생각',/타공|이전설치/],
        ['플스5렌탈','게임',/컨트롤러/],
        ['응원플랜카드','스타·연예인',/반입/],
        ['다이소아크릴거울','미술·디자인',/반사|왜곡/],
        ['피규어케이스','미술·디자인',/받침대/],
        ['단편소설추천','문학·책',/한 편|분량/],
        ['옵세션 VOD','영화',/재생|대여/],
        ['캐리어바퀴교체','취미',/축|바퀴/],
        ['메디홈 실비청구','건강·의학',/청구|전송/],
    ]){
        const p=citationAngle(kw,topic);
        assert.match(p.extra,signal,kw);
    }
});

test('cited queries use the actual decision rather than a generic category scenario',()=>{
    for(const [topic,q,authority,aid] of [
        ['드라마','선재 업고 튀어 수원 촬영지',/제작|방송/,/장면|회차/],
        ['만화·애니','명탐정 코난 극장판 순서',/제작|배급/,/공개|개봉/],
        ['스타·연예인','임영웅 팬카페 등업 방법',/운영|소속/,/등업/],
        ['스타·연예인','아이브 응원봉 연결 방법',/앱|제조/,/연동|연결/],
        ['스타·연예인','위버스 멤버십 가입 방법',/팬클럽|소속/,/가입/],
        ['취미','배스 낚시 채비',/낚시|지자체/,/채비/],
        ['스포츠','야구 인필드플라이 규칙',/연맹|협회|규칙/,/판정/],
        ['방송','개그콘서트 방청 신청',/방송사/,/입장/],
        ['패션·미용','미국 신발 사이즈표',/브랜드/,/발길이.*남성/],
        ['패션·미용','퍼스널컬러 봄웜 가을웜 차이',/색채/,/명도|채도/],
        ['게임','스팀 게임 환불 조건',/Steam|스팀/,/플레이/],
        ['육아·결혼','첫돌 돌잡이 물건 의미',/민속/,/상징/],
        ['요리·레시피','백설기 전자렌지 데우기',/제조사/,/출력/],
        ['요리·레시피','밥 한공기 쌀 몇그램',/계량/,/생쌀/],
        ['요리·레시피','수육 삶을때 된장 이유',/조리/,/향/],
        ['요리·레시피','칼국수 면 전분 제거',/제품/,/전분/],
        ['반려동물','강아지 기차 탑승 규정',/코레일|철도/,/이동장/],
        ['영화','용산 아이맥스 명당',/영화관|극장/,/시야/],
        ['IT·컴퓨터','엑셀 중복값 찾기',/Microsoft/,/중복/],
        ['건강·의학','건강검진 결과 조회 방법',/기관|건강보험/,/검진|결과/],
        ['사회·정치','주민등록등본 초본 차이',/정부24|기관/,/제출/],
        ['미술·디자인','피그마 오토레이아웃 사용법',/도움말|개발사/,/설정/],
        ['육아·결혼','결혼식 축의금 봉투 쓰는법',/예식|양가/,/봉투/],
        ['음악','유튜브뮤직 오프라인 저장 방법',/도움말|공식/,/저장/],
        ['사진','RAW JPG 차이',/카메라|제조사/,/원본/],
        ['일상·생각','보조배터리 버리는법',/지자체|환경/,/배출/],
        ['비즈니스·경제','사업자등록증명원 발급 방법',/국세청|기관/,/발급/],
    ]){
        const p=citationAngle(q,topic);
        assert.match(p.verify,authority,q);assert.match(p.extra,aid,q);
        assert.ok(p.title.includes(q)&&p.title.length<=60,q);
        assert.ok(p.extra.length>=24&&p.verify.length>=25,q);
        assert.match(p.question,/\?$/,q); assert.equal(new Set(p.focus).size,p.focus.length);
        assert.match(p.next,/기록하세요\.$/);assert.match(p.watch,/확인하세요\.$/);
    }
});

test('new factual requests do not inherit unrelated category defaults',()=>{
    for(const [q,t,avoid] of [
        ['검정고시 합격증명서 발급','교육·학문',/첫 단원/],
        ['일본 이심 유심 차이','세계여행',/숙소|도착일/],
        ['야구장 주차장 요금','스포츠',/경기 기록/],
        ['미술용품 소재 차이','미술·디자인',/완성 크기/],
        ['아이폰 사진 jpg 변환','사진',/인화/],
        ['오사카 교통패스 사용법','세계여행',/숙소|도착일/],
    ]){
        const p=citationAngle(q,t);
        assert.doesNotMatch(JSON.stringify(p),avoid,q);
    }
});

test('나는 솔로 separates the programme, public evidence and the viewer’s actual question',()=>{
    for(const [keyword,source,aid] of [
        ['나는 솔로 방송시간',/편성표/,/본방.*결방/],
        ['나솔사계 재방',/편성표/,/본편.*외전/],
        ['나는 SOLO 다시보기 OTT',/플랫폼/,/회차.*이용권/],
        ['나는 솔로 출연 신청 방법',/제작진/,/신청.*개인정보/],
        ['나는솔로 22기 촬영지',/방송사/,/장면.*사유지/],
        ['나는 솔로 숙소 예약 가격',/숙소/,/숙박.*인원/],
        ['나는솔로 기수별 회차',/방송사/,/첫.*마지막/],
        ['나는 SOLO 최종 선택',/방송사/,/최종 선택.*현재/],
        ['나는 솔로 현커 근황',/당사자/,/공개.*추측/],
        ['나는솔로 자기소개 직업',/방송사/,/자기소개.*개인정보/],
        ['나는솔로 플러팅 유행어 뜻',/공식/,/장면.*맥락/],
        ['나는 솔로 MC',/방송사/,/고정.*게스트/],
        ['나솔사계 출연진',/방송사/,/본편.*외전/],
        ['나는솔로 실시간 보는법',/공식/,/실시간.*본방/],
        ['나는솔로 입소곡',/공식/,/곡명.*가수/],
        ['나는솔로 데이트 선택 방식',/방송사/,/규칙.*선택/],
        ['나는솔로 최종선택 방식',/방송사/,/규칙.*선택/],
        ['나는솔로 자기소개 순서',/방송사/,/순서.*편집/],
        ['나는솔로 촬영 기간',/제작진/,/촬영.*방송/],
        ['나는솔로 결혼 커플 정리',/당사자/,/공개.*추측/],
        ['나는솔로 레전드 기수',/공식/,/추천.*스포일러/],
        ['나는솔로 이름 의미',/제작진/,/가명.*성격/],
        ['나는솔로 라이브 방송 보는 법',/제작진/,/생방송.*다시보기/],
        ['나는솔로 16기 몇화',/방송사/,/첫.*마지막/],
        ['나는 솔로',/방송사/,/기수.*회차/],
    ]){
        const angle=citationAngle(keyword,'나는 솔로');
        assert.match(angle.verify,source,keyword);
        assert.match(angle.extra,aid,keyword);
        assert.ok(angle.title.includes(keyword)&&angle.title.length<=60,keyword);
        assert.match(angle.question,/\?$/,keyword);
        angle.focus.forEach(term=>assert.match(term,/^[가-힣]{2,8}$/,keyword));
    }
    assert.notDeepEqual(citationAngle('나솔사계 재방','나는 솔로'),citationAngle('나솔사계 재방','방송'));
});

test('rotating labels have a first-party check even when a term is too new to carry an intent',()=>{
    const byTopic=rotation.map(([topic])=>citationAngle('신규 후보',topic));
    for(const field of ['title','extra','verify'])assert.equal(new Set(byTopic.map(p=>p[field])).size,32);
    assert.match(citationAngle('승진축하문구','좋은글·이미지').next,/복사/);
    assert.match(citationAngle('엔화환전수수료','세계여행').next,/계산/);
    assert.match(citationAngle('방문택배예약','일상·생각').next,/예약|접수/);
});
