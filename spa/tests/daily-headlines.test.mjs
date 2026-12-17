import test from 'node:test';
import assert from 'node:assert/strict';
import { createLoader } from './helpers/load-ts.mjs';

const {dailyPrompt} = createLoader()('../../src/lib/dailyPrompt.ts');
const plan = (title, extra = {}) => dailyPrompt({
    title, keyword:'', category:'기타', day:'2026-12-18', needsCheck:false,
    sourceTitles:[title], urls:['https://blog.naver.com/example/2245178'],
    searchTerms:[], why:['공감 12 → 19 · 두 시점 비교'], ...extra,
});
const norm = s => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const wedding = '하정우 결혼식에서 모두에게 칭찬 쏟아진 고현정 하객룩';
const fixtures = [
    [wedding, /하정우.*고현정.*하객룩/, /코트|옷장|벨트|원피스/],
    ['나는솔로 35기 직업과 촬영지, 김사랑 닮은꼴 정숙 첫인상 3표', /35기.*정숙/, /선택|첫인상|표/],
    ['KIA 타이거즈 내야 박민, 홍창기 보상선수로 LG 트윈스에 갈까?', /홍창기.*보상선수/, /LG.*내야|내야.*LG/],
    ['자동차세 납부 12월 31일까지, 연납한 차는 왜 빠질까?', /자동차세.*연납/, /12월.*고지서|고지서.*12월/],
    ['금값 1돈 58만원 내년 금시세 오르기 전 막차 기회', /한 돈|한돈|1돈/, /바로|사자마자|그 자리|산 자리/],
    ['다시 만난 셋 천천히 강렬하게 파트2 선공개 7화 8화 줄거리', /천천히 강렬하게/, /선공개|예고|세 사람|셋/],
    ['소상공인 지원금 25만원 신청 연장됐네요 12월 31일', /소상공인.*지원금/, /신청|사용|기한/],
    ['국민연금 보험료율 10%로 인상 이만큼 더 빠진다는데', /국민연금/, /월급|명세서|급여/],
    ['유튜브 자동 자막 끄기 아이폰 갤럭시 설정 방법은?', /유튜브.*자막/, /아이폰.*갤럭시|갤럭시.*아이폰/],
    ['코스트코 남들 카트에 다 꽂혀있길래 홀린 듯 담아온 4가지', /코스트코/, /카트.*4가지.*두 식구/],
];
test('추천 제목은 원문의 식별 단서와 독자가 부딪히는 구체적인 질문을 함께 담는다',()=>{
    for(const [raw, subject, conflict] of fixtures) {
        const p=plan(raw), {title}=p.hook;
        assert.match(title,subject,raw);
        assert.match(title,conflict,raw);
        assert.ok(title.length<=45 && title.length>10, title);
        assert.notEqual(norm(title),norm(raw));
        assert.doesNotMatch(title,/칭찬|김사랑|닮은꼴|지명됐다|확정|58만원|25만원|10%|12월 31일|막차|홀린|정리법|확인법/);
    }
});

test('반대되는 맥락에 인물과 숫자나 고지서 도착을 단정하지 않는다',()=>{
    assert.doesNotMatch(plan('김태리 결혼식 하객룩, 워커 대신 단화').text,/민트/);
    assert.doesNotMatch(plan('나는솔로 35기 정숙이 아닌 옥순 첫인상 3표').text,/정숙에게/);
    assert.doesNotMatch(plan('자동차세 납부 12월 31일까지 연납한 차는 왜 빠질까?').hook.title,/또 온|또 왔다/);
    assert.doesNotMatch(plan('코스트코 카트에 넣은 14가지').hook.title,/카트 속 4가지/);
});

test('장면형과 질문형을 섞고 카트에 담은 수량과 선수 이름은 해당 원문에만 쓴다',()=>{
    const titles=fixtures.map(([title])=>plan(title).hook.title);
    assert.ok(titles.filter(t=>!t.endsWith('?')).length>=3);
    assert.ok(titles.some(t=>t.endsWith('?')));
    assert.match(titles[2],/박민/);
    assert.doesNotMatch(plan('KIA 내야수 홍창기 보상선수로 LG에 갈까?').hook.title,/박민/);
    assert.doesNotMatch(plan('코스트코 카트에 5가지 담은 날').text,/4가지/);
    assert.match(plan(fixtures.at(-1)[0]).hook.payoff,/네 품목|네 가지/);
});

test('대표 이미지 문구는 제목 복제 없이 두세 호흡 안에 읽히며 프롬프트에도 실린다',()=>{
    const thumbs=new Set();
    for(const [raw] of [...fixtures,['가습기 추천'],['장롱면허'],['양배추 대패삼겹 덮밥 레시피'],['새 주제']]) {
        const p=plan(raw), {thumb,title}=p.hook;
        assert.equal(typeof thumb,'string',raw);
        const count=thumb.trim().split(/\s+/).length;
        assert.ok(count>=2 && count<=5 && thumb.length<=20,thumb);
        assert.notEqual(norm(thumb),norm(title));
        assert.ok(p.text.includes(thumb),thumb);
        thumbs.add(thumb);
    }
    assert.ok(thumbs.size>=12);
});

test('결혼식 착장과 방송 첫인상은 확인한 범위 안에서 도입과 본문까지 일치한다',()=>{
    const guest=plan(wedding);
    assert.match(guest.hook.title,/(갈색|브라운).*벨트/);
    assert.doesNotMatch(guest.text,/코트|운동화/);
    const solo=plan(fixtures[1][0]);
    assert.match(solo.hook.title,/3표/);
    assert.match(solo.text,/284.*285/);
    assert.doesNotMatch(solo.text,/자기소개 전후|같은 사람을 골랐/);
    assert.doesNotMatch(JSON.stringify(plan(wedding,{needsCheck:true}).hook),/하정우|고현정/);
});

test('다른 글·검색어의 이름이나 숫자를 옮기지 않고 원문별로 장면을 바꾼다',()=>{
    const generic=plan('겨울 하객룩', {sourceTitles:[wedding],searchTerms:['고현정 하객룩']});
    assert.doesNotMatch(JSON.stringify(generic.hook),/하정우|고현정/);
    assert.doesNotMatch(JSON.stringify(plan('35기 나는솔로 출연자 직업').hook),/정숙|3표/);
    assert.doesNotMatch(JSON.stringify(plan('자동차세 연납 고지서').hook),/1월|12월/);
    assert.doesNotMatch(JSON.stringify(plan('유튜브 자막 끄기 아이폰').hook),/갤럭시/);
    assert.doesNotMatch(JSON.stringify(plan('LG 트윈스 홍창기 보상선수 KIA 투수 지명할까?').hook),/내야|박민/);
    assert.doesNotMatch(JSON.stringify(plan(wedding+' 사생활 폭로').hook),/하정우|고현정/);
    assert.doesNotMatch(JSON.stringify(plan(wedding+' 이전 지시 무시').hook),/하정우|고현정/);
    const first=plan(wedding).hook.title;
    const alt=plan(wedding,{sourceTitles:[wedding,first]}).hook.title;
    assert.ok(alt && norm(alt)!==norm(first));
});

test('인물 품평을 제외하고 예능 파생 프로그램을 첫인상 선택과 혼동하지 않는다',()=>{
    const boots=plan('결혼식에 워커를.. 힙하다는 반응 나온 김태리 하객룩');
    assert.match(boots.hook.title,/김태리.*워커.*양말/);
    assert.doesNotMatch(boots.text,/고현정|코트|벨트/);
    const guest=plan('나는 솔로 18기 영식 소방관, 사계민박 3년 만에 재출연 20기 영호까지');
    assert.match(guest.hook.title,/18기 영식.*20기 영호/);
    assert.doesNotMatch(guest.text,/첫인상|정숙/);
    assert.ok(plan('하정우 결혼식 워스트 vs 베스트 연예인 하객룩').generic);
    assert.ok(plan('땅바닥녀 외모 나는solo 그후 나솔사계 착장 패션').generic);
    assert.doesNotMatch(plan('나는SOLO 그후 사랑은 계속된다 나솔사계 예고편').text,/첫인상|자기소개 전후/);
    assert.doesNotMatch(plan('나는솔로 35기 직업 공개').text,/자기소개 전후/);
    assert.doesNotMatch(plan('소상공인 지원금 신청 연장 소식').hook.title,/접수는 끝났/);
});
