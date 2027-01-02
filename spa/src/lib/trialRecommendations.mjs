import { memberBucket } from './goldenDiversity.mjs';
// The caller supplies only rows already visible to the member. No board fetches or local state.
const text = value => typeof value === 'string' ? value.normalize('NFKC').replace(/\s+/g, ' ').trim() : '';
const key = value => text(value).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const list = value => Array.isArray(value) ? value : [];
const count = value => Number.isSafeInteger(value) && value >= 0 ? value : null;
const positive = value => count(value) > 0 ? value : null;
const clean = value => !/[<>]|https?:|무조건|확정수익|완치보장|상위노출보장/i.test(value);
const format = value => value.toLocaleString('ko-KR');

function uniqueBy(entries, identify) {
    const seen = new Set();
    return list(entries).filter(entry => {
        const id = identify(entry);
        if (!id || seen.has(id)) return false;
        seen.add(id);
        return true;
    });
}

function blogPosts(posts) {
    return uniqueBy(posts, post => {
        const title = text(post?.title);
        if (!title) return null;
        return text(post.url) || JSON.stringify([title, post.date ?? null]);
    });
}

// A generic word such as 후기 or 비교 cannot establish a subject. These are title
// clues for Naver topics, including the shorter names used on the blog profile.
const topics = [
    ['문학·책|독서|도서', /독서|소설|서평|독후감|문학|도서관|출판|책추천/],
    ['영화', /영화|상영|개봉|시네마|극장|메가박스|cgv/],
    ['미술·디자인|미술|디자인', /미술|디자인|수채화|일러스트|드로잉|서체/],
    ['공연·전시|공연|전시', /공연|전시회|뮤지컬|미술관|연극|박물관|콘서트/],
    ['음악', /음악|악보|음원|피아노|노래|기타코드|앨범|신곡/],
    ['드라마', /드라마|몇부작|등장인물|회차|최종회|종영/],
    ['스타·연예인|연예|연예인|스타|문화연예', /연예|아이돌|팬클럽|팬미팅|컴백|응원봉|배우(?!는|기)|가수|걸그룹|팬카페|팬사인|콘서트|앨범|신곡|데뷔|포토카드/],
    ['만화·애니|만화|애니', /만화|웹툰|애니|극장판|코믹스/],
    ['방송|예능', /방송|예능|편성표|시청률|나는솔로|나솔|다시보기/],
    ['일상·생각|일상|생활', /일상|일기|살림|청소법|집안일|세탁법|가계부/],
    ['육아·결혼|육아|결혼|육아맘', /육아|아기|어린이집|유치원|신생아|임신|출산|돌봄|유모차|웨딩|분유|기저귀|이유식|예식장/],
    ['반려동물|펫', /반려|강아지|고양이|사료|애견|댕댕|수의사/],
    ['좋은글·이미지|좋은글', /인사말|명언|글귀|축하문구|감사편지|배경화면/],
    ['패션·미용|미용패션|패션뷰티|패션|미용|뷰티', /패션|미용|착장|코디|염색|옷차림|메이크업|화장품|립스틱|선크림|헤어|스킨케어|가방|원피스|운동화/],
    ['인테리어·DIY|인테리어|리빙', /인테리어|도배|수납|욕실|시공|가구|diy|소파|벽지|조명/],
    ['요리·레시피|요리|레시피|푸드', /요리|레시피|양념|조리법|무침|육수|찌개|김치|볶음|간장|반찬/],
    ['상품리뷰|제품리뷰', /상품리뷰|제품리뷰|사용기|개봉기|내돈내산|언박싱/],
    ['원예·재배|원예|식물', /원예|식물|화분|분갈이|재배|파종|모종|텃밭|다육|물주기/],
    ['게임', /게임|닌텐도|마인크래프트|메이플|로블록스|롤드컵|플레이스테이션/],
    ['스포츠|운동', /스포츠|축구|야구|농구|골프|배구|테니스|마라톤|수영|올림픽|월드컵|kbo/],
    ['사진', /촬영|카메라|렌즈|포토샵|사진보정|필름/],
    ['자동차|차량', /자동차|전기차|중고차|신차|연비|차량|하이브리드|타이어|시승|테슬라|현대차|기아차|주행거리|suv/],
    ['취미', /취미|공예|낚시|뜨개|프라모델|레고|조립|캠핑장비|피규어/],
    ['국내여행', /국내여행|제주|경주여행|부산여행|강릉|한옥|가볼만한곳|휴양림|ktx/],
    ['세계여행|해외여행', /세계여행|해외여행|여권|수하물|입국|출국|환전|일본여행|도쿄|오사카|유럽여행|베트남/],
    ['맛집|맛집탐방', /맛집|식당|브런치|뷔페|오마카세|웨이팅|디저트|(?<!팬)카페/],
    ['IT·컴퓨터|IT|컴퓨터|테크', /컴퓨터|스마트폰|노트북|윈도우|엑셀|아이폰|갤럭시|맥북|아이패드|챗gpt|블루투스|안드로이드|와이파이/],
    ['사회·정치|사회|정치', /선거|정치|법안|국회|공공기관|바우처|지원금|정부정책|실업급여/],
    ['건강·의학|건강|의학', /건강|혈압|혈당|의학|증상|진료|검진|통증|병원|예방접종|비타민|영양제|질환/],
    ['비즈니스·경제|경제|재테크|부동산|비즈니스', /경제|투자|재테크|주식|주가|환율|대출|예금|금리|적금|전세|부동산|청약|아파트|연금|주택|연말정산|소득세/],
    ['어학·외국어|어학|외국어', /영어|토익|영단어|토플|일본어|중국어|외국어|어학|회화/],
    ['교육·학문|교육|학문', /교육|공부|시험|자격증|수능|학교|학원|학점|입시|학습|편입/],
];

const labels = new Map(topics.flatMap(([names]) => names.split('|').map(alias => [key(alias), names.split('|')[0]])));
const categoryOf = value => labels.get(key(value));
const themes = phrase => topics.filter(([, rule]) => rule.test(phrase)).map(([names]) => names.split('|')[0]);
const common = /^(?:가격|방법|추천|후기|비교|리뷰|정리|이유|기준|정보|종류|장단점|장점|단점|사용법|비용|요금|차이|확인|일정|기간|시간|시작|신청|신청방법|준비물|예약|예매|분석|순위|대상|할인|무료|구매|최신|오늘|하는법|알아보기|총정리|꿀팁|내돈내산|사용기|방문기|좋은|\d+년?)$/;
function terms(phrase) {
    return [...new Set(phrase.toLowerCase().split(/[^\p{L}\p{N}]+/u)
        .filter(word => word.length > 1 && !common.test(word)))];
}

const WEEK = 7 * 86400000;
function timestamp(value) {
    if (typeof value === 'number') return value;
    if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\d(?:T.+(?:Z|[+-]\d\d:\d\d))?$/.test(value)) return NaN;
    const day = value.slice(0, 10);
    if (!Number.isFinite(Date.parse(day)) || new Date(day).toISOString().slice(0, 10) !== day) return NaN;
    return Date.parse(value);
}

// Broad preparation windows, not claims about exact event or holiday dates.
// Keep evergreen items (films, songs and recipes with holiday names).
export function trialInSeason(phrase, now) {
    const s = key(phrase);
    const date = new Date(now + 32400000);
    const month = date.getUTCMonth() + 1;
    if (/추석/.test(s) && /도로비|통행료|톨비|고속도로|기차표|귀성|승차권|교통상황/.test(s)) return month >= 8 && month <= 10;
    if (/(크리스마스|성탄절)/.test(s) && /축제|마켓|행사|트리명소|케이크예약|이모티콘|인사말|카드문구|선물추천/.test(s)) {
        return month === 11 || (month === 12 && date.getUTCDate() <= 25);
    }
    return true;
}

function eligible(item, phrase, now) {
    if (!phrase || phrase.length > 80 || !clean(phrase) || key(phrase).length < 2) return false;
    if (!trialInSeason(phrase, now)) return false;
    if (!positive(item.searchVolume) || !positive(item.documentCount) || item.documentCount > item.searchVolume) return false;
    if (item.stale || item.manyPosts || item.searchVolumeLt10 || item.revalidation?.status === 'rejected') return false;
    const dates = [item.measuredAt, item.searchVolumeMeasuredAt, item.documentCountMeasuredAt];
    if (dates.some(d => d != null && !(timestamp(d) <= now && timestamp(d) >= now - WEEK))) return false;
    if (item.expiresAt != null && !(timestamp(item.expiresAt) > now)) return false;
    const seoul = new Date(now + 9 * 3600000);
    const years = [...phrase.matchAll(/(?:^|\D)(20\d\d)(?!\d)/g)].map(m => Number(m[1]));
    if (years.length && Math.max(...years) < seoul.getUTCFullYear()) return false;
    const peak = item.seasonPeakMonth;
    return peak == null || (Number.isInteger(peak) && peak >= 1 && peak <= 12 &&
        (peak - seoul.getUTCMonth() - 1 + 12) % 12 <= 1);
}

// Explicit topics constrain matches. On uncategorized blogs, use a subject word
// shared with a post or a topic identifiable from the post title.
function related(item, posts, chosen) {
    const phrase = text(item.keyword);
    const compact = key(phrase);
    if (posts.some(post => post.compact.includes(compact))) return null;
    const fromLabel = categoryOf(item.category);
    const clues = themes(compact);
    if (chosen && fromLabel && chosen !== fromLabel) return null;
    const expected = chosen || fromLabel;
    const topic = fromLabel || (clues.length === 1 ? clues[0] : null);
    const words = terms(phrase).filter(w=>categoryOf(w)!==topic);
    if (!words.length) return null;
    const direct = posts.map(post => ({ post, words: words.filter(word => post.words.has(word)) }))
        .filter(match => match.words.length).sort((a, b) => b.words.length - a.words.length);
    if (!direct.length && expected && clues.length && !clues.includes(expected)) return null;
    if (!direct.length && topic === '비즈니스·경제' && /49[제재]|사십구재|이혼서류|이혼신고서/.test(compact)) return null;
    if (topic==='반려동물' && /파티쿠폰|쿠폰코드|게임쿠폰|방구냄새심한원인/.test(compact)) return null;
    const inTopic = topic ? posts.filter(post => post.topics.includes(topic)) : [];
    const post = direct[0]?.post || inTopic[0];
    const shared = direct[0]?.words;
    if (!post && (!chosen || chosen !== topic)) return null;
    const reason = shared
        ? '내 글 ‘' + post.title + '’에도 ‘' + shared.join(' · ') + '’ 표현이 있어요.'
        : post ? '내 글 ‘' + post.title + '’과 같은 ' + topic + ' 주제예요.'
            : '선택한 ‘' + chosen + '’ 주제의 키워드예요.';
    return {
        item, topic, matchedTitle: post?.title ?? null, reason,
        overlap: shared?.length || 0, support: direct.length || inTopic.length,
        ratio: item.searchVolume / item.documentCount,
    };
}

// Writing prompts are suggestions. They do not assert that the author visited,
// tested, purchased, or obtained information that isn't in the source rows.
const evCharging = /전기차(?:급속|완속)?충전|급속충전소|완속충전소|충전소.* 자동차|충전요금.* 자동차/;
const albumSales = /앨범.*(?:초동|판매량)|초동.*(?:판매량|앨범|스타·연예인|음악)/;
const prompts = [
    [/숙소|숙박|호텔.*예약|펜션|캠핑장/, '체크인 전 확인할 숙박 조건', '숙박 날짜와 기준 인원', '체크인 시각과 늦은 도착 안내', '취소 시점별 환불 조건'],
    [evCharging, '내 차에 맞는 충전기를 찾는 법', '충전기 종류와 커넥터 규격', '충전 가능 상태 확인 경로', '요금과 주차 조건'],
    [albumSales, '집계 기준에 따라 숫자가 다른 이유', '발매일과 집계 마감일', '공식 차트별 포함 항목', '같은 기간의 판매량 비교'],
    [/예매|팬미팅|팬클럽|공연|콘서트/, '일정과 참여 조건은 어디서 확인할까?', '공식 공지의 행사명과 날짜', '회원 인증과 예매 순서', '준비물과 변경 공지 확인처'],
    [/스타·연예인|드라마|영화|방송|음악|만화·애니/, '처음 공개된 내용부터 살펴보기', '공식 발표 날짜와 출처', '작품이나 활동에 관한 주요 내용', '추가 소식을 확인할 공식 채널'],
    [/육아·결혼|반려동물/, '준비할 때 확인할 점', '대상과 사용 시기', '준비물과 사용 순서', '주의사항과 전문가에게 확인할 부분'],
    [/요리·레시피/, '재료 준비부터 마무리까지', '인분에 맞춘 재료와 분량', '손질 순서와 조리 시간', '완성 상태와 보관 방법'],
    [/국내여행|세계여행|맛집/, '방문 전에 확인할 것들', '위치와 이동 경로', '운영 시간과 예약 조건', '예상 비용과 당일 공지 확인처'],
    [/신청|자격|지원금|접수/, '신청 전에 무엇을 준비할까?', '공식 안내의 대상과 접수 기간', '필요한 서류와 제출 순서', '접수 결과 확인 방법'],
    [/가격|비용|요금|자동차|상품리뷰/, '조건별로 비교할 항목', '비교 대상과 기준일', '조건에 따른 비용 차이', '추가 비용과 제외 항목'],
    [/IT·컴퓨터|게임/, '시작 전에 확인할 설정과 순서', '기기와 버전 확인', '화면별 설정 순서', '오류가 날 때 확인할 항목'],
    [/패션·미용/, '고를 때 무엇을 비교할까?', '취향과 사용 상황', '색상과 소재별 차이', '구매 전 확인할 표시 사항'],
    [/원예·재배/, '관리할 때 살펴볼 점', '빛과 온도 조건', '물과 흙의 상태', '계절별로 달라지는 관리 방법'],
    [/건강·의학/, '정확한 정보를 찾는 법', '공공 의료기관 자료와 작성일', '적용 대상과 주의 사항', '진료 시 전문가에게 물어볼 질문'],
    [/어학·외국어|교육·학문/, '처음 배울 때 헷갈리는 부분', '학습 목표와 준비 자료', '예시로 보는 핵심 개념', '스스로 확인할 연습 문제'],
    [/비즈니스·경제|사회·정치/, '적용 조건은 어떻게 다를까?', '공식 자료의 발표일과 적용 시점', '대상별 조건 비교', '예외와 최신 안내 확인처'],
    [/문학·책|미술·디자인|사진/, '어디에 주목하면 좋을까?', '작품과 만든 사람 소개', '눈여겨볼 표현과 그 이유', '함께 비교할 작품과 자료 출처'],
    [/.*/, '처음 알아볼 때 생기는 질문 세 가지', '어떤 상황에서 필요할까?', '조건에 따라 무엇이 달라질까?', '직접 확인하려면 어디부터 볼까?'],
];

// A KST day's first feed draw must not be identical across every new member.
// Preserve time-sensitive news order. For candidates of the same class interleave
// topics, so one well-supplied category cannot consume every slot.
export function trialShelf(items,board,account,day) {
    if(!account || !['golden','naver','gaps','tomorrow','affiliate','adsense'].includes(board))return items;
    const salt=[account,day,board].join('|');
    const sorted=list(items).map(r=>{
        const ratio=positive(r.documentCount)&&positive(r.searchVolume)?r.searchVolume/r.documentCount:0;
        const grade=Number(ratio>1)*8+Number(positive(r.week)!==null)*4+Number(r.trend?.recentChangePct>=20)*2+Number(ratio>=3);
        return {r,grade,slot:memberBucket(salt+'|'+key(r.keyword))};
    }).sort((a,b)=>b.grade-a.grade||a.slot-b.slot);
    const seen=new Map();
    return sorted.map(x=>{
        const id=x.grade+'|'+x.r.category;
        const round=seen.get(id)||0;
        seen.set(id,round+1);
        return {...x,round};
    }).sort((a,b)=>b.grade-a.grade||a.round-b.round||a.slot-b.slot).map(x=>x.r);
}

// Rotate display only inside comparable groups. Stronger evidence, past-post support
// and the volume/document ratio band take priority over the account-day bucket.
function rotatePicks(options, seed) {
    if (!seed) return options;
    // Keep direct matches and demonstrated performance first. Within a peer
    // group give stronger ratios more chances without locking three slots.
    const decorated = options.map(o => {
        const weight=1+Number(o.ratio>=2)*0.5+Number(o.ratio>=3)*0.5+Number(o.ratio>=5)*0.5;
        const slot=memberBucket([seed,'order',key(o.item.keyword)].join('|'));
        return {o,slot:-Math.log(slot/4294967296)/weight};
    });
    return decorated.sort(({o:a,slot:x},{o:b,slot:y}) =>
        b.overlap - a.overlap || b.proven - a.proven || b.support - a.support ||
        Number(b.item.searchVolume >= 100) - Number(a.item.searchVolume >= 100) || x-y
    ).map(entry => entry.o);
}

// Header and outline change together. Never imply a test drive, purchase,
// interview or other first-hand experience the member didn't supply.
const angles = [
    [/숙소|숙박|호텔.*예약|펜션|캠핑장/, ['숙박료 외에 추가되는 비용은?', '기준 인원과 객실 유형', '추가 인원과 침구 비용', '숙박 총액 비교 방법'],
        ['언제까지 무료로 취소할 수 있을까?', '체크인 날짜와 취소 마감 시각', '판매처와 숙박시설별 환불 규정', '취소 신청과 처리 확인 방법']],
    [evCharging, ['도착 전에 빈 충전기 확인하는 법', '지도에서 찾는 커넥터 종류', '사용 중과 고장 표시 구분', '대체 충전기 위치와 운영 시간'],
        ['회원과 비회원 요금은 어떻게 다를까?', '충전기 운영사와 결제 방식', '동일 충전량 기준 비용 비교', '주차료와 추가 요금 확인처']],
    [albumSales, ['첫날과 첫 주 수치는 어떻게 볼까?', '공식 발매일과 집계 기간', '일별 판매량과 누적치 차이', '최종 수치 발표 경로'],
        ['첫 주 성적을 비교할 때 확인할 조건', '차트 출처와 집계 마감 시각', '전작과 같은 기간의 수치', '판매량에 포함되는 앨범 종류']],
    [/예매|공연|팬미팅|콘서트/, ['일반 예매와 사전 신청은 어떻게 다를까?', '신청 자격과 접수 일정', '예매처와 확인 절차', '취소 기한과 예외'],
        ['예약 전 확인할 날짜와 취소 조건', '공식 일정과 예약 개시일', '예약 변경과 취소 가능 시점', '매진 시 확인할 재공지 경로']],
    [/가격|비용|요금|보험|연금/, ['실제 비용을 바꾸는 조건은?', '기본 금액의 기준일', '같은 조건에서 비교한 금액', '별도 비용과 적용 예외'],
        ['어떤 조건에서 금액이 달라질까?', '처음 제시된 금액의 기준', '한 가지 조건만 바꾼 비교표', '최종 금액 확인 경로']],
    [/스타·연예인|영화|드라마|방송|음악/, ['공식 발표로 확인된 내용과 남은 질문', '최초 발표의 날짜와 출처', '확인된 활동이나 작품', '추가 소식을 확인할 곳'],
        ['최근 소식은 어디서 시작됐을까?', '공식 채널과 최초 공개 시점', '후속 보도에서 새로 확인된 사실', '아직 공개되지 않은 부분']],
    [/신차|승용차|중고차|suv|gv[0-9]/i, ['구매 전 비교할 사양과 유지비', '연식과 모델의 공식 표기', '사양별 기본 구성과 선택 품목', '같은 주행 조건의 유지 비용'],
        ['비슷한 모델과 어떤 점이 다를까?', '공식 제원과 연식 확인', '차이가 나는 주요 사양', '사용 환경별 선택 기준']],
    [/국내여행|세계여행|맛집/, ['언제 가야 대기 시간을 줄일 수 있을까?', '공식 운영 시간과 휴무일', '입장이나 주문 마감 시각', '혼잡 정보를 확인하는 곳'],
        ['찾아가는 길과 주차 전 확인할 점', '출발 지점과 목적지 주소', '대중교통과 주차 위치', '방문 당일 확인할 공지']],
    [/신청|접수|지원금/, ['누가 신청하고 어디서 접수할까?', '지원 대상을 가르는 조건', '신청 화면과 제출 순서', '접수 완료 확인 방법'],
        ['마감 전에 챙길 서류와 예외 조건', '공식 공고와 마감일', '상황에 따라 달라지는 서류', '보완 요청 확인 경로']],
];

function describe({ item, topic, reason, matchedTitle }, variant) {
    const keyword = text(item.keyword);
    const subject = keyword.replace(/\s+/g,'') + ' ' + (topic || '');
    const [, defaultTitle, ...steps] = prompts.find(([pattern]) => pattern.test(subject));
    const alternative = variant && angles.find(([pattern]) => pattern.test(subject))?.[variant];
    const heading = (s, suffix) => s.endsWith('?') ? s : s + suffix;
    const [headline, ...outline] = alternative || (variant === 1 ? [heading(steps[0],'부터 살펴보기'), ...steps] :
        variant === 2 ? [heading(steps[1],' 한눈에 보기'), steps[1], steps[0], steps[2]] : [defaultTitle, ...steps]);
    const numbers = '월 검색량 ' + format(item.searchVolume) + '회 · 문서 ' + format(item.documentCount) + '건';
    return { ...item, matchedTitle, reason: reason + ' ' + numbers, suggestedTitle: keyword + ', ' + headline, outline };
}

function addTrackRecord(match, wins) {
    const winner = wins.find(w => w.topics.includes(match.topic));
    if (!winner) return {...match, proven:0};
    return {...match, proven:1, reason:match.reason + ' 이 분야에서 ‘' + winner.keyword +
        '’ 검색 ' + winner.rank + '위에 올랐어요. (최근 7일 블로그 검색 기준)'};
}

export function recommendForBlog(input) {
    const { items, posts, category, limit = 3, now = Date.now() } = input ?? {};
    if (!positive(limit) || !Number.isFinite(now)) return [];
    const chosen = categoryOf(category);
    const titles = blogPosts(posts).map(post => text(post.title)).filter(clean).map(title => ({
        title, compact: key(title), words: new Set(terms(title)), topics: themes(key(title)),
    }));
    if (!chosen && !titles.length) return [];
    const seed = text(input.seed);
    const tracked = list(input.tracked).filter(x => clean(text(x?.keyword)) && key(x?.keyword));
    const excluded = new Set(tracked.map(x => key(x.keyword)));
    const wins = tracked.filter(x => x.available === true && positive(x.rank) && x.rank <= 10 &&
        Number.isFinite(x.updated) && x.updated <= now && x.updated > now - WEEK)
        .map(x => ({...x,topics:themes(key(x.keyword))})).filter(x => x.topics.length===1)
        .sort((a,b) => a.rank-b.rank);
    const dogs = /강아지|반려견|애견/, cats = /고양이|반려묘|로얄캐닌센서블/;
    const hasDog = titles.some(post=>dogs.test(post.compact));
    const hasCat = titles.some(post=>cats.test(post.compact));
    const avoid = seed && hasDog !== hasCat ? (hasDog ? cats : dogs) : null;
    const options = list(items).filter(item => eligible(item, text(item?.keyword), now) && !excluded.has(key(item.keyword)) &&
        !(avoid && categoryOf(item.category) === '반려동물' && avoid.test(key(item.keyword))))
        .map(item => related(item, titles, chosen)).filter(Boolean)
        .map(match => addTrackRecord(match,wins))
        .sort((a, b) => b.overlap - a.overlap || b.proven - a.proven || b.support - a.support || b.ratio - a.ratio ||
            b.item.searchVolume - a.item.searchVolume || a.item.keyword.localeCompare(b.item.keyword, 'ko'));
    const firstAngle = seed ? memberBucket(seed + '|angle') % 3 : 0;
    return rotatePicks(uniqueBy(options, option => key(option.item.keyword)), seed)
        .slice(0, limit).map((row,i) => describe(row, seed ? (firstAngle+i)%3 : 0));
}

function rankRow(record) {
    const rank = positive(record.rank);
    const previousRank = positive(record.previousRank);
    const delta = rank && previousRank ? previousRank - rank : null;
    const status = record.rank === null ? 'unranked' : !rank ? 'unknown' : !previousRank ? 'first'
        : delta > 0 ? 'up' : delta < 0 ? 'down' : 'same';
    return { keyword: text(record.keyword), rank, previousRank, delta, status };
}

export function trialMetrics(input) {
    const entries = blogPosts(input?.posts);
    const measured = entries.map(post => count(post.views)).filter(views => views !== null);
    const rows = uniqueBy(input?.tracked, row => key(row?.keyword)).map(rankRow);
    const visitors = count(input?.visitors);
    const previous = count(input?.previousVisitors);
    return {
        postCount: entries.length,
        measuredPosts: measured.length,
        totalViews: measured.length ? measured.reduce((total, views) => total + views, 0) : null,
        trackedCount: rows.length,
        rankedCount: rows.filter(row => row.rank !== null).length,
        top10Count: rows.filter(row => row.rank !== null && row.rank <= 10).length,
        risingCount: rows.filter(row => row.status === 'up').length,
        fallingCount: rows.filter(row => row.status === 'down').length,
        visitors,
        visitorDelta: visitors !== null && previous !== null ? visitors - previous : null,
        rows,
    };
}
