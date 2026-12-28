// The collector's broad labels are retained in its snapshots. Each card gets one
// display topic based on the subject of its own headline, not the author's niche.
export const SOLO_TOPIC = '나는 솔로';
const GROUPS = {
  '패션·뷰티': ['패션', '뷰티'], '자동차·IT': ['자동차', 'IT'],
  '스포츠·게임': ['스포츠', '게임'], '문화·연예': ['문화', '연예', SOLO_TOPIC],
  '여행·생활': ['여행', '생활'], '생활경제·주거': ['생활경제', '주거'],
  '사회·이슈': ['사회', '이슈'],
};
export const BENCHMARK_TOPICS = Object.freeze([...Object.values(GROUPS).flat(), '건강', '기타']);

// A specific phrase (공항패션, e스포츠, 주택담보대출) beats an incidental
// mention (공항, 선수, 대출). A luxury brand alone identifies neither makeup nor clothing.
const RULES = [
  ['뷰티', /메이크업|화장법|화장품|스킨케어|피부관리|헤어스타일|헤어컷|단발머리|퍼스널컬러|립스틱|립글로[스즈]|파운데이션|아이섀도|클렌징|선크림|향수(?!를?\s*(?:불러|자극|달래)|\s*선물\s*[→·])|네일아트|윤곽수술|뷰티/gi, /세럼|앰플|에센스|보습크림|블러셔|속눈썹|염색|레이어드컷|단발컷|틴트|헤어펌|아이라인|마스카라|수분크림|토너|샴푸|트리트먼트|쿠션팩트/gi],
  ['패션', /패션|코디(?!네이터)|착장|(?:공항|여행|출근|하객|데이트|데일리|드뮤어|드레스|휴양지|남친|여친)룩|무엇을\s*입|뭐\s*입|옷\s*정보|옷차림|주얼리|런웨이/gi, /가방|의상|원피스|드레스|스니커즈|운동화|구두|부츠|러닝화|청바지|스커트|비키니|수영복|재킷|자켓|자킷|머플러|주름치마|블라우스|패딩|가디건|카디건|캐시미어|셔츠|데님|코트|니트|목걸이|귀걸이|핸드백|숄더백|명품백|시스루|바람막이|히트텍|무스탕|트위드|사복|유니폼|액세서리|시계\s*(?:착용|낙찰가)/gi],
  ['게임', /e스포츠|이스포츠|아시안게임.{0,8}리그\s*오브\s*레전드|리그\s*오브\s*레전드|롤드컵|플레이스테이션|닌텐도|스팀\s*게임|모바일\s*게임|게임\s*(?:공략|출시|업데이트)|메이플스토리|발로란트|오버워치|포켓몬\s*(?:고|게임)/gi, /게임사|게이머|콘솔\s*게임|플레이어|게임패스|MMORPG|RPG|LCK|마인크래프트|동물의\s*숲/gi],
  ['스포츠', /프로야구|보상선수|월드컵|올림픽|아시안게임|프리미어리그|축구|야구|농구|배구|골프|테니스|야구선수|축구선수|홈런|챔피언스리그|국가대표|리그\s*우승|KBO|K리그/gi, /올스타|관중|감독|선발|선수|투수|타자|영입\s*경쟁|스토브리그|아시안컵|득점|우승|금메달|손흥민|오타니|황희찬|이강인|프리킥|경기결과|선제골|이적료/gi],
  ['주거', /전세|월세|주택|아파트|부동산|공공임대|무순위\s*청약|분양가|재건축|입주권|집값/gi, /입주민|임대차|임차인|청약|재개발|분양|집주인|빌라/gi],
  ['생활경제', /지원금|보조금|주가|주식|배당|국민연금|기초연금|소득세|증여세|장려금|연말정산|비트코인|기준금리|재테크|국가장학금|민생쿠폰/gi, /증시|소상공인|대출|환율|저축|예금|적금|세금|보험료|장학금|물가|투자|연금|금리|수혜주|경제/gi],
  ['자동차', /자동차|전기차|신차|하이브리드|미니밴|팰리세이드|아이오닉|그랜저|쏘렌토|제네시스\s*[gG]|현대차|기아차|차량|연비|타이어|시승|주행거리|SUV/gi, /테슬라|아우디|벤츠|BMW|카니발|세단|운전면허|운전자|주차장|차박|자율주행|완성차|전동화|내연기관/gi],
  ['IT', /스마트폰|아이폰|갤럭시|노트북|태블릿|운영체제|스마트워치|챗GPT|인공지능|생성형\s*AI|블루투스|그래픽카드|반도체|맥북|아이패드/gi, /(?:^|[^a-z])AI(?![a-z])|요금제|통신사|와이파이|SSD|소프트웨어|프로세서|CPU|GPU|디스플레이|업데이트|카메라/gi],
  ['문화', /영화|쿠키\s*영상|개봉(?:일|예정|작)|개봉예정|영화제|전시회|미술관|박물관|뮤지컬|연극|오페라|독서|서평|베스트셀러|도서\s*추천|책\s*추천|읽기\s*좋은\s*책|소설책/gi, /공연|전시|연주회|명화|도서관|큐레이터|문학|문화재|화백/gi],
  ['연예', /아이돌|드라마|예능|연예인|나는\s*(?:솔로|solo)|\d+기\s*(?:옥순|영숙|영수|광수|정숙)|나솔|열애설|열애\s*인정|결혼\s*발표|결혼식\s*참석|막방|종영|종방연|컴백|가요대전|시청률|걸그룹|보이그룹|팬미팅|신곡|연예계/gi, /배우|가수|방송인|방송|아나운서|트로트|유재석|인기가요|(?:최종|마지막)회|넷플릭스|콘서트|사생활|고윤정|송혜교|제니|전도연/gi],
  ['여행', /여행|항공권|숙박|숙소|호캉스|호텔|렌터카|여권|항공편|명소|관광|여행지/gi, /공항|기차표|해외여행|항공사|체크인|리조트|캠핑장|입장권/gi],
  ['생활', /레시피|맛집|조리법|청소법|수납법|살림|세탁법|육아|인테리어|세척법|냄새\s*제거|탈취제|보관법|반려견|반려묘/gi, /요리|꿀팁|다이소|집안일|식기|빨래|세제|육아용품|유모차|장보기|주방|가전|날씨/gi],
  ['건강', /당뇨|혈당|혈압|심근경색|콜레스테롤|검진|다이어트|비만|영양제|의학|항암|갑상선|위고비|프로바이오틱스|유산균/gi, /질환|질병|예방법|병원|치료|면역력|비타민|두통|불면|건강|진단|증상|부작용/gi],
  ['이슈', /(?:오늘의|주간|경제|사회|국제|시사)\s*이슈|화제의\s*소식|이슈\s*(?:요약|정리|브리핑)/gi, /뉴스\s*브리핑/gi],
  ['사회', /국회|법원|대법원|경찰|검찰|재판|법안|판결|시위|총선|대선|정부\s*정책|법\s*개정|정년\s*연장/gi, /체포|기소|혐의|수사|피의자|구속|사회문제|교육부|정치|법률/gi],
];

const SOURCE_TOPICS = {
  '연예인 패션': '패션', 'IT·컴퓨터': 'IT', '건강 상식': '건강', '건강·의학': '건강',
  '방송 이슈': '연예', 방송: '연예', 드라마: '연예', '스타·연예인': '연예',
  '재테크 라이프': '생활경제', '비즈니스·경제': '생활경제', '사회·정치': '사회',
  '세계여행': '여행', '국내여행': '여행', '리빙 라이프': '생활', '인테리어·DIY': '생활',
  '요리·레시피': '생활', '육아·결혼': '생활', 맛집: '생활', '문학·책': '문화', '공연·전시': '문화', 영화: '문화',
};

// The angle writer has read the posts and the news, so the topic it names (a NAVER blog topic) beats the word rules below.
const NAMED_TOPICS = {
  '스타·연예인': '연예', 방송: '연예', 드라마: '연예', 음악: '연예', 영화: '문화', '공연·전시': '문화', '문학·책': '문화',
  스포츠: '스포츠', 게임: '게임', 자동차: '자동차', 'IT·컴퓨터': 'IT', '비즈니스·경제': '생활경제', 부동산: '주거', '사회·정치': '사회',
  '건강·의학': '건강', 국내여행: '여행', 세계여행: '여행', 맛집: '생활', '요리·레시피': '생활', '생활 꿀팁': '생활',
  '인테리어·DIY': '생활', '육아·결혼': '생활', 반려동물: '생활', 상품리뷰: '생활',
};

/** Board topic for the name an angle pack carries, or '' when it carries none. `current` is the topic the rules gave. */
export function namedTopic(name, current = '') {
  if (!name) return '';
  if (name === '패션·미용') return current === '뷰티' ? '뷰티' : '패션';
  if (!Object.hasOwn(NAMED_TOPICS, name)) return '';
  // A dating show keeps its own tab: the word rules know its seasons and names.
  return current === SOLO_TOPIC && NAMED_TOPICS[name] === '연예' ? SOLO_TOPIC : NAMED_TOPICS[name];
}

function scoredTopic(text, group) {
  let bestScore = 0;
  let best = null;
  for (const [topic, specific, common] of RULES) {
    const hits = new Set(text.match(specific)).size * 3 + new Set(text.match(common)).size;
    if (!hits) continue;
    const score = hits + (group.includes(topic) ? 0.5 : 0);
    if (score > bestScore) { bestScore = score; best = topic; }
    else if (score === bestScore) best = null;
  }
  return best;
}

// Ignore incidental mentions in summaries, related posts, and channel labels.
const spinOff = /나솔사계|사계민박|나는(?:솔로|solo)(?:그후|사계)|사랑은계속된다|계약결혼/i;
const programme = /나는(?:솔로(?!몬|곡|앨범|가수|데뷔)|solo(?![a-z]))|나솔(?!로몬|사계)|솔로나라\d{1,3}번지|(?:^|\D)\d{1,3}기(?:영수(?!증)|영호|영식|영철|광수|상철|영숙|정숙|순자|영자|옥순|현숙)/i;
const compact = value => String(value ?? '').normalize('NFKC').toLowerCase().replace(/[\s,·…:.'’\-]/g, '');
export function soloSearchKey(value) {
  return compact(value).replace(/나는(?:솔로|solo)/g, '나솔');
}

export function benchmarkCategories(counts, selected) {
  return ['전체', ...BENCHMARK_TOPICS.filter(t => t === SOLO_TOPIC || counts.has(t) || t === selected)];
}

export function recentSoloReference(card, now) {
  const published = Date.parse(card.publishedAt || card.sources?.[0]?.publishedAt);
  return published <= now && now - published <= 48 * 3600000;
}

function seasons(card) {
  const subject = [card.title,card.keyword].join(' ').normalize('NFKC');
  return [...new Set([...subject.matchAll(/(?:^|\D)([1-9]\d{0,2})\s*(?:기(?!사|업|념|준)|번지)/g)].map(m=>Number(m[1])))];
}

export function currentSoloFirst(cards, season) {
  const current = [], others = [];
  for (const c of cards) (seasons(c).includes(season) ? current : others).push(c);
  return [...current, ...others];
}

export function soloSeasonLabel(card, season) {
  const found = seasons(card);
  if (!found.length) return '기수 미확인';
  if (found.length > 1) return '여러 기수';
  return (found[0] < season ? '이전 기수 · ' : '') + found[0] + '기';
}

export function benchmarkTopic({ title = '', keyword = '', summary = '', category = '', sources = [] } = {}) {
  const subject = compact(title) + ' ' + compact(keyword);
  if (category === SOLO_TOPIC) return spinOff.test(subject) ? '연예' : SOLO_TOPIC;
  if (!spinOff.test(subject) && programme.test(subject)) return SOLO_TOPIC;
  if (BENCHMARK_TOPICS.includes(category) && !['이슈', '기타'].includes(category)) return category;
  const group = Object.hasOwn(GROUPS, category) ? GROUPS[category] : [];
  const primary = scoredTopic(String(title), group);
  if (primary) return primary;
  const posts = Array.isArray(sources) ? sources : [];
  const detail = scoredTopic([keyword, summary, posts[0]?.summary].filter(Boolean).join(' '), group);
  if (detail) return detail;
  const hints = new Set(posts.map(s => SOURCE_TOPICS[s?.topic] || s?.topic).filter(t => t !== SOLO_TOPIC && BENCHMARK_TOPICS.includes(t)));
  if (hints.size === 1) return [...hints][0];
  return category === '사회·이슈' || category === '이슈' ? '이슈' : '기타';
}
