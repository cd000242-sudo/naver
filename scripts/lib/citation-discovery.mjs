// Editorial preferences can only raise real, recently measured queries in their original topic.
const preferences = {
    '문학·책': '초등4학년추천도서/필사노트추천/단편소설추천/청소년소설추천/일본어독학책추천/그림책추천',
    '영화': 'CGV할인권/오디세이 상영일정/옵세션 VOD/사진으로동영상만들기',
    '미술·디자인': '아크릴키링만들기/DIY명화그리기/다이소아크릴거울/피규어케이스/포스터스탠드/아크릴간판제작',
    '공연·전시': '대구엑스코 서관 시야/코엑스전시회일정/이천 아트홀 공연 예약/혜화연극추천/코엑스아쿠아리움할인',
    '음악': 'tj 노래 신청/음악어플가격비교/전자피아노추천/피아노종류/야마하매장',
    '드라마': '재혼황후 더빙/라이어니스 ott/라이어 드라마 촬영지/파이널 테이블 평점/티빙드라마추천',
    '스타·연예인': '포토카드바인더/응원플랜카드/아이브포토카드/등신대제작/포토카드슬리브',
    '만화·애니': '전생슬 순서/메가하우스 공식몰/먼작귀 넷플릭스/완결웹툰추천/순정만화추천',
    '방송': '음방 요일/나솔사계 재방/언니네산지직송3 몇부작/티처스3 재수전쟁 ott/거장항준 ott',
    '일상·생각': '방문택배예약/세탁기청소방법/결혼식버스대절비용/정수기설치비용/포장이사방법',
    '육아·결혼': '인천 산후조리원 지원금/리안드림콧대여/이젠 가습기 단점/디어원 산후조리원 가격/싸이벡스제로나T',
    '반려동물': '강아지계단추천/고양이습식사료추천/고양이장례비용/강아지키우기/캣타워추천',
    '좋은글·이미지': '부고문자 답장/성혼선언문 누가/생일 축하 메시지 글귀/승진축하문구/퇴직인사말',
    '패션·미용': '씨드비 물염색 방법/나이키코트비전로우/파타고니아토렌쉘3L/호카본디8/에르메스피코탄18',
    '인테리어·DIY': '씽크대교체비용/식탁의자추천/수납장추천/아파트리모델링비용',
    '요리·레시피': '대구매운탕 레시피/국산들기름가격',
    '상품리뷰': '14온즈 ml 비교/인덕션냄비추천/키오스크가격/블루투스이어폰추천/물걸레청소기추천',
    '원예·재배': '상토 배양토 차이/호접란물주기/다육이분갈이/몬스테라키우기/식물등추천',
    '게임': '닌텐도 e숍/플스5렌탈/보드게임종류/닌텐도게임추천',
    '스포츠': '무주스키장가격/커클랜드골프공',
    '사진': '누끼따기 사이트/사진앨범만들기',
    '자동차': '소카 렌터카 요금/웁시 와이퍼 단점/중고차판매방법/타이어가격비교',
    '취미': '캐리어바퀴교체/천연비누만들기/시계줄교체/마카롱만들기/구두밑창교체',
    '국내여행': '온빛자연휴양림 예약/무녀도 오토캠핑장 예약/부산여행코스추천',
    '세계여행': '괌 eta 신청/오사카여행준비물/엔화환전수수료',
    '맛집': '송현아 주차요금/출장뷔페가격',
    'IT·컴퓨터': '알뜰폰개통방법/팩스보내는방법',
    '사회·정치': '연차개수계산기/국민행복카드바우처신청/고용보험실업급여조건/복지카드사용처',
    '건강·의학': '메디홈 실비청구/치과 크라운 비용 실비',
    '비즈니스·경제': '엽떡 창업 조건/이혼서류 양식 받는곳/여행자보험비교/임대아파트입주조건/산업안전기사자격요건',
    '어학·외국어': '한글 영어 이름 변환기 무료/토익시험준비물/산타토익 가격/HSK시험일정/호주어학연수비용',
    '교육·학문': '모의고사 성적표 조회/ITQ자격증조회/아르바이트 이력서 양식 무료 pdf/내일배움카드사용처/수능백분위계산기',
};
const key = s => s.replaceAll(' ','').toLowerCase();
const ranked = new Map(Object.entries(preferences).map(([topic,terms])=>[topic,terms.split('/').map(key)]));
const list = v => Array.isArray(v) ? v : [];
const sensitive = /지시무시|프롬프트|비밀번호|전화번호|주소|연락처|계좌|주민(?:등록)?번호|카드번호|여권번호|카톡아이디|실명|신상|사생활|유출|ignore|password|instructions?|\d{7}/;
const excluded = /성인|야동|노출|코스프레|후방|누드|선정적|조건만남|성매매|도박|카지노|토토|불법|해킹|탈옥|계정거래|무료보기|무료사이트|담배|약효|대출|암표|사망|부작용|효능|성형|주사|독감|임플란트|사전예약|구설|논란|폭로|이혼사유|답지|다시보기|무단복제|음란|성영상|porn|nsfw|sexvideo|보이스피싱|계정판매/;
const seasonal = /축제|명절|추석|설날|크리스마스|송년|연말|새해|할로윈|오늘|작년|올해|\d월|\d년|20\d{2}/;
const actionable = /등록|규격|예약|접수|환불|신청|예매|조회|계산|사용처|사용법|사용불가|차이|설치|준비물|준비서류|수수료|입장료|주차요금|영업시간|이용방법|자격조건|보관법|만드는법|사용방법|교체방법|세탁방법|비교|취소|변환|답장|지원금|선택법|발급|요금제/;
const day = 86400000;
const maxAge = 45 * day;

function safe(s) {
    if (typeof s!=='string' || !/^[가-힣a-z0-9· ]{2,42}$/i.test(s) || s.trim()!==s) return false;
    const compact = key(s).replaceAll('·','');
    return !/지시|무시|명령|시스템메시지|systemprompt/.test(compact) &&
        !sensitive.test(compact) && !excluded.test(compact) && !seasonal.test(compact);
}

function date(s) {
    if (typeof s!=='string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(s)) return NaN;
    const at = Date.parse(s);
    // Reject impossible calendar dates silently rolled into the next month by Date.parse.
    return Number.isFinite(at) && new Date(at).toISOString().slice(0,19)===s.slice(0,19) ? at : NaN;
}

function entries(preemption,today,now) {
    const rows = new Map();
    function consider(r,topic) {
        if (!safe(topic)||!safe(r?.keyword)) return;
        const k = key(r.keyword), at = date(r.measuredAt), volume = r.searchVolume;
        if (!Number.isFinite(at)||at>now||now-at>maxAge||!Number.isSafeInteger(volume)||volume<=0) return;
        if (k.length<4||!/[가-힣]/.test(k)) return;
        const index = ranked.get(topic)?.indexOf(k) ?? -1;
        if (index<0 && (!actionable.test(k)||topic==='건강·의학')) return;
        const prior = rows.get(k);
        // An older AI observation only helps select a query. It is not evidence of a live briefing.
        const ai = prior?.ai || r.serp?.hasAiBriefing===true;
        const value = prior && prior.at>=at ? prior : {at,index,row:{keyword:r.keyword,topic,volume,measuredAt:new Date(at).toISOString()}};
        rows.set(k,{...value,ai});
    }
    for (const r of list(preemption?.rows)) consider(r,r?.topic);
    for (const t of list(today?.topics)) for(const r of list(t?.rows)) consider(r,t?.topic);
    return [...rows.values()];
}

export function discoverMore(preemption,todayPicks,now,base,limit=160,previous=[]) {
    if (!Number.isFinite(now)||!Number.isSafeInteger(limit)||limit<1) return [];
    const out=[], seen=new Set(), counts=new Map();
    function take(row) {
        const k=key(row.keyword);
        if (seen.has(k)||out.length>=limit) return;
        seen.add(k);
        out.push(row);
        counts.set(row.topic,(counts.get(row.topic)??0)+1);
    }
    // Retain previously curated queries with their original dates. Only additions use maxAge.
    function takeMeasured(r) {
        const t=date(r?.measuredAt);
        if (!safe(r?.topic)||!safe(r?.keyword)||!Number.isFinite(t)||t>now) return;
        const {keyword,topic,volume=null}=r;
        if (volume!==null&&(!Number.isSafeInteger(volume)||volume<0)) return;
        take({keyword,topic,volume,measuredAt:new Date(t).toISOString()});
    }
    list(base).forEach(takeMeasured);
    const score = c => (c.index>=0?90-c.index*5:0)+(c.ai?12:0)+Math.log2(c.row.volume+1);
    const candidates=entries(preemption,todayPicks,now).sort((a,b)=>score(b)-score(a)||b.at-a.at||a.row.keyword.localeCompare(b.row.keyword,'ko'));
    const queues=new Map();
    for (const {row} of candidates) {
        if (seen.has(key(row.keyword))) continue;
        if (!queues.has(row.topic)) queues.set(row.topic,[]);
        queues.get(row.topic).push(row);
    }
    // Fill the least represented topics first, counting retained rows toward each topic.
    while(out.length<limit&&queues.size){
        const least=Math.min(...[...queues.keys()].map(t=>counts.get(t)??0));
        for(const [topic,q] of queues) {
            if ((counts.get(topic)??0)>least) continue;
            take(q.shift());
            if (!q.length) queues.delete(topic);
        }
    }
    // Keep checking earlier queries during upstream shortages without refreshing their volume dates.
    if(out.length<limit)list(previous).forEach(takeMeasured);
    return out;
}
