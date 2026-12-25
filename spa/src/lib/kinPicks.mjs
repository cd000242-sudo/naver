/*
 * Which questions are worth an answer or a post (2026-12-24 owner: "improve the golden questions").
 * Of 503 questions collected in one week a third were dreams, love, second-hand deals and "where is my parcel":
 * nobody can answer those with facts, and nobody searches for them. The collector and the screen use the same rules.
 */

/** 답이 사실로 정해지지 않거나, 그 사람만 아는 일이거나, 남이 답하면 위험한 물음. */
const NOT_OURS = [
    /사주|해몽|꿈(?:에|을|은|이|인|\s|\?|$)|무속|귀신|타로|운세|궁합|신점|무당|끌어당김|띠(?:는|가|별|예요|\s|\?|$)/u,
    /짝남|짝녀|썸|고백|연애|남친|여친|남자친구|여자친구|이별|재회|좋아할\s*수|사랑/u,
    /급처|팝니다|팔아요|팔\s*곳|삽니다|판매하려|시세|정품|감정가|분양|쉐어|구입\s*문의|초대장|추천인|바로\s*구매|구매\s*대행|대리\s*(?:티켓|결제|구매)/u,
    /배송|택배|발송|출고|운송장|입고|당근|번개\s*장터|중고\s*나라|중고\s*기기/u,
    /\bvs\b|학과|수시|정시|\d등급|예비\s*번호|입결|편입|재수|반수/iu,
    /피임|임신|임산부|성병|성관계|통매음|고체\s*연료|혈변|자해|자살|죽고\s*싶|죽음|과다\s*복용|마약|도박|토토/u,
    /학폭|학교폭력|재판|형사|소송\s*절차|구속|교도소|성폭|성추행|살인|사망|장례|부고|이혼|양육|교섭|롤\s/u,
    /^이거\s|^이게\s|^이건\s?|항의하고|짜증/u,
];

/** 사람들이 실제로 찾아보고, 확인한 사실로 답할 수 있는 분야. 위에서부터 먼저 맞는 곳에 넣는다. */
export const KIN_GROUPS = Object.freeze([
    { name: '돈 · 세금', words: /연말\s*정산|환급|세금|증여|상속세|부가세|소득세|양도세|현금\s*영수증|장려금|지원금|지원급|재난지원|대출|신용\s*(?:점수|회복|카드)|신복위|회복\s*위원회|워크아웃|회생|파산|채무|빚|연체|카드\s*(?:빚|값|론|한도)|체크카드|이자|적금|예금|금리|보험|실비|실손|연금|주거급여|기초\s*수급|장학금|계좌|한도\s*제한|은행|저축은행|ETF|ISA|공모주|배당|환전|K\s*패스|통장|환율/iu },
    { name: '일 · 월급', words: /퇴직금|퇴사|실업\s*급여|구직\s*활동|연차|주휴|임금|월급|급여|최저\s*시급|알바|근로|산재|겸업|경력\s*증명|4대\s*보험|권고\s*사직|이직|면접|이력서/u },
    { name: '공부 · 자격', words: /검정고시|컴활|자격증|기능사|산업기사|토익|오픽|한국사(?!람)|한식조리|운전면허/u },
    { name: '집 · 법', words: /전세|월세|보증금|등기|상속|임대|이사|층간\s*소음|누수|관리비|소액|내용\s*증명|고소(?!득|하|영)|소송|합의금|명의|사기|신고|위약금|환불|지역난방|분배기|보일러/u },
    { name: '휴대폰 · 컴퓨터', words: /아이폰|갤럭시|안드로이드|ios|폴드\s*\d|아이패드|아이클라우드|카톡|카카오톡|인스타|유튜브|네이버(?!\s*페이)|구글|로그인|계정|비밀번호|보안|업데이트|유심|번호\s*이동|알뜰폰|요금제|기기\s*변경|휴대폰|핸드폰|스마트폰|와이파이|공유기|노트북|컴퓨터|모니터|프린터|캘린더|블루투스|챗\s*(?:gpt|지피티)|해킹|스팸|캡처|스캔|공기계|재난\s*문자|티비|리모컨|리모콘|플스|유플러스|skt|kt\b/iu },
    { name: '차 · 교통', words: /자동차|중고차|신차|렌트|엔진|타이어|과태료|범칙금|면허|전기차|하이패스|블랙박스|시동|rpm|bmw|벤츠|싼타페|쏘렌토|셀토스|아반떼|그랜저|교통카드|테슬라|모델\s*[y3]|버스|지하철|ktx/iu },
    { name: '여행', words: /항공|수하물|수화물|공항|여권|비자|환승|면세|숙소|호텔(?!과)|스키장|캠핑|icoca|일본|오사카|제주/iu },
    { name: '살림 · 음식', words: /케이크|방어회|어묵|국물|반찬|레시피|요리|도시락|보관|저염|나트륨|간장|김치|세탁|얼룩|냉장고|곰팡이|개미|벌레|수선|화분|몬스테라|식물|강아지|고양이|중성화|사료|부탄가스|인테리어/u },
    { name: '몸 · 건강', words: /변비|콜레스테롤|ldl|영양제|비타민|건강\s*검진|배부름|살이|다이어트|체중|피부|구순염|여드름|두통|불면|수면|위장약|혈압|당뇨|허리|목\s*디스크|한의원|치과|렌즈|난시|헬스|운동/iu },
    { name: '볼거리', words: /출연진|쿠키|개봉|드라마|영화|콘서트|티켓|팝업|등장인물|노래\s*제목|결말/u },
    { name: '살 것 · 선물', words: /선물|하객룩|다이어리|세제|패딩|가방|신발|추천/u },
]);

/** 울음 표시와 인사말을 걷어낸다. 검색 목록이 잘라 준 꼬리("....")는 잘렸다는 표시로 남긴다. */
export function cleanKinTitle(title) {
    return String(title || '').replace(/^\s*(?:제목\s*:|안녕하세요[.,!~]*)\s*/u, '').replace(/(?:ㅠ|ㅜ|ㅋ|ㅎ)+/gu, ' ').replace(/\s*(?:\.{3,}|…)\s*$/u, '…').replace(/\s*\.{1,2}\s*$/u, '').replace(/[~!?]{2,}/gu, (run) => (run.includes('?') ? '?' : '')).replace(/\s+/gu, ' ').replace(/\s+\?/gu, '?').trim();
}

export const kinGroup = (title) => KIN_GROUPS.find(({ words }) => words.test(String(title || '')))?.name ?? '';

/** 답할 수 있고, 글로 써도 찾는 사람이 있는 물음인가. */
export function isWorthAnswering(title) {
    const text = cleanKinTitle(title);
    return text.length >= 5 && !NOT_OURS.some((rule) => rule.test(text)) && kinGroup(text) !== '';
}

export const kinDocId = (link) => (String(link || '').match(/docId=(\d+)/) || [])[1] || String(link || '');

const DAY = 86_400_000;
/** 답변이 적을수록 새 답이 보일 자리가 크다. */
export const roomOf = (answers) => (typeof answers !== 'number' ? 1 : answers <= 1 ? 2 : answers <= 3 ? 1.6 : answers <= 6 ? 1.1 : answers <= 12 ? 0.8 : 0.5);
/** 건강 물음은 남이 답을 정해 줄 수 없어 뒤로 둔다. */
const weightOf = (group) => (group === '몸 · 건강' ? 0.6 : /돈|일|집|휴대폰/u.test(group) ? 1.3 : 1);

/** 하루 평균 몇 번 봤나. 올라온 날이 없으면 사흘로 본다. */
export function viewsPerDay(question, now) {
    const asked = Date.parse(`${String(question.askedAt || '').replace(/\./g, '-')}T00:00:00+09:00`);
    const days = Number.isFinite(asked) ? Math.max(1, (now - asked) / DAY) : 3;
    return Math.round((question.views || 0) / days);
}

/** 세 갈래(많이 본 · 급상승 · 숨은)를 한 줄로 합쳐, 쓸 만한 것만 좋은 순서로. */
export function pickKinQuestions(data, now) {
    const merged = new Map();
    for (const lane of ['realtime', 'hidden', 'rising']) {
        for (const row of Array.isArray(data?.[lane]) ? data[lane] : []) {
            if (!row?.link || typeof row.views !== 'number') continue;
            const id = kinDocId(row.link);
            merged.set(id, { ...row, ...(merged.get(id) || {}), ...(row.perHour ? { perHour: row.perHour } : {}) });
        }
    }
    return spread([...merged.values()]
        .filter((row) => isWorthAnswering(row.title))
        .map((row) => {
            const title = cleanKinTitle(row.title), group = kinGroup(title), perDay = viewsPerDay(row, now);
            return { row: { ...row, title, group, perDay }, value: perDay * roomOf(row.answers) * weightOf(group) * (isVague(title) ? 0.5 : 1) };
        }));
}

/** 무엇을 묻는지 제목만으로는 모른다('휴대폰 화면'). */
const isVague = (title) => title.length < 12 && !/[?까요법]$/u.test(title);

/** 같은 게시판, 같은 분야의 물음이 줄줄이 서지 않게 한 번 나올 때마다 뒤로 물린다. */
function spread(scored) {
    const boards = new Map(), groups = new Map(), out = [];
    const boardOf = ({ row }) => (String(row.link).match(/dirId=(\d+)/) || [])[1] || row.group;
    const worth = (item) => item.value * 0.6 ** (boards.get(boardOf(item)) || 0) * 0.85 ** (groups.get(item.row.group) || 0);
    const rest = [...scored];
    while (rest.length) {
        const at = rest.reduce((best, item, index) => (worth(item) > worth(rest[best]) ? index : best), 0);
        const [item] = rest.splice(at, 1);
        boards.set(boardOf(item), (boards.get(boardOf(item)) || 0) + 1);
        groups.set(item.row.group, (groups.get(item.row.group) || 0) + 1);
        out.push(item.row);
    }
    return out;
}
