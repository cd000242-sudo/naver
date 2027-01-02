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

function eligible(item, phrase, now) {
    if (!phrase || phrase.length > 80 || !clean(phrase) || key(phrase).length < 2) return false;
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
    const words = terms(phrase);
    if (!words.length) return null;
    const direct = posts.map(post => ({ post, words: words.filter(word => post.words.has(word)) }))
        .filter(match => match.words.length).sort((a, b) => b.words.length - a.words.length);
    if (!direct.length && expected && clues.length && !clues.includes(expected)) return null;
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
const prompts = [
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

function describe({ item, topic, reason, matchedTitle }) {
    const keyword = text(item.keyword);
    const [, headline, ...outline] = prompts.find(([pattern]) => pattern.test(keyword + ' ' + (topic || '')));
    const numbers = '월 검색량 ' + format(item.searchVolume) + '회 · 문서 ' + format(item.documentCount) + '건';
    return { ...item, matchedTitle, reason: reason + ' ' + numbers, suggestedTitle: keyword + ', ' + headline, outline };
}

export function recommendForBlog(input) {
    const { items, posts, category, limit = 3, now = Date.now() } = input ?? {};
    if (!positive(limit) || !Number.isFinite(now)) return [];
    const chosen = categoryOf(category);
    const titles = blogPosts(posts).map(post => text(post.title)).filter(clean).map(title => ({
        title, compact: key(title), words: new Set(terms(title)), topics: themes(key(title)),
    }));
    if (!chosen && !titles.length) return [];
    const options = list(items).filter(item => eligible(item, text(item?.keyword), now))
        .map(item => related(item, titles, chosen)).filter(Boolean)
        .sort((a, b) => b.overlap - a.overlap || b.support - a.support || b.ratio - a.ratio ||
            b.item.searchVolume - a.item.searchVolume || a.item.keyword.localeCompare(b.item.keyword, 'ko'));
    return uniqueBy(options, option => key(option.item.keyword)).slice(0, limit).map(describe);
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
