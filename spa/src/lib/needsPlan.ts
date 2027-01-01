import { needsGuide, cleanShop, type NeedsCard, type NeedsShop, type NeedsTrade } from './customerNeeds';
import { infoFor, type Goal } from './needsDirectory';

export const goals: Record<Goal, string> = {
    all: '전체', ask: '상담 문의', quote: '견적', booking: '예약', trial: '체험·시연', buy: '구매',
};
const signals = {
    ask: /상담|문의|맡기|물어|고르|부르|연락|전화/,
    quote: /견적|요금|비용|가격|얼마|추가금|수수료|단가|출장비/,
    booking: /예약|인원|당일|시간|방문|일정|야간|대기|빈자리/,
    trial: /체험|무료|시연|데모|첫 수업|테스트|맛보기|샘플|직접 써/,
    buy: /결제|구매|주문|환불|구독|요금제|라이선스|교환|납기|배송|고르/,
};
const close = {
    ask: '어떤 방법이 맞을지 상담을 요청해 주세요.',
    quote: '기본 금액과 별도 비용을 나눈 견적을 요청해 주세요.',
    booking: '예약 가능한 일정과 변경 조건을 확인해 주세요.',
    trial: '체험이나 시연이 가능한지, 시작 전에 비용이 드는지 물어보세요.',
    buy: '구매 전에 맞는 옵션과 최종 결제 금액을 확인해 주세요.',
};
const proof = {
    ask: '가능한 경우와 직접 확인해야 하는 경우를 나눠 주세요.',
    quote: '같은 조건에서 무엇이 바뀌면 비용이 달라지는지 비교해 주세요.',
    booking: '예약 전에 정해야 할 조건과 일정 변경 기준을 구분해 주세요.',
    trial: '처음 한 번 해 볼 작업과 계속 쓸지 판단할 기준을 보여 주세요.',
    buy: '어떤 사람에게 맞고 어떤 경우에는 구매를 미뤄도 되는지 알려 주세요.',
};

export type Details = NeedsShop & { product?: string; audience?: string; remote?: boolean };
export const short = (s: unknown, limit = 100) => typeof s === 'string' ? Array.from(s.replace(/\s+/g, ' ').trim()).slice(0, limit).join('') : '';
const matches = (card: NeedsCard, goal: Goal) => goal !== 'all' && signals[goal].test(`${card.title} ${card.keyword}`);

// Editors pick a concrete buying decision for each relevant goal. Never use a list index or a demand estimate.
export const targets: Record<string, Partial<Record<Goal, string>>> = {
    software: { ask: '프로그램 데이터 이전', quote: 'SaaS 요금제 비교', trial: '프로그램 무료 체험', buy: '프로그램 라이선스' },
    blogtool: { ask: '블로그 키워드 분석', quote: '블로그 자동화 비용', trial: '블로그 글쓰기 프로그램 비교', buy: '키워드 분석 프로그램 비교' },
    development: { ask: '앱 제작 웹 차이', quote: '홈페이지 제작 견적', trial: '앱 개발 검수' },
    automation: { ask: '엑셀 업무 자동화', quote: '견적서 자동화 제작', trial: 'AI 챗봇 도입' },
    drain: { ask: '누수탐지업체', quote: '변기막힘비용', booking: '배관뚫음 as기간' },
    interior: { ask: '아파트욕실리모델링', quote: '도배 비용', booking: '거주중 장판 교체' },
    cleaning: { ask: '청소업체 추천', quote: '이사청소비용', booking: '신축입주청소' },
    aircon: { ask: '에어컨청소업체추천', quote: '에어컨 이전 비용', booking: '에어컨설치' },
    moving: { ask: '반포장이사', quote: '이사견적서', booking: '당일이사' },
    car: { ask: '타이어 펑크 수리', quote: '문콕 덴트 비용', booking: '엔진오일 교환비용' },
    boiler: { ask: '월세 보일러 고장', quote: '싱크대 수전 교체비용', booking: '보일러 교체비용' },
    window: { ask: '현관문도어락 설치', quote: '방충망 교체비용', booking: '거주중 샷시 교체' },
    academy: { ask: '영어학원 비교', trial: '중등과외 구하는법', booking: '수학 방학특강' },
    fitness: { ask: '체형교정센터', trial: '필라테스 체험 수업', quote: '개인 pt 비용' },
    dental: { ask: '치아 깨짐 비용', booking: '야간 치과 진료' },
    tax: { ask: '폐업 부가세 신고', quote: '기장대행비용' },
    restaurant: { ask: '가족 모임 식당', booking: '단체 회식 예약' },
    cafe: { ask: '케이크 크기', quote: '커피 단체 주문', buy: '레터링 케이크 주문' },
    catering: { ask: '행사 도시락 수량', quote: '도시락 견적', buy: '단체 도시락 배달' },
    hair: { ask: '단발 길이', quote: '뿌리 염색 가격', booking: '레이어드컷 상담' },
    beauty: { ask: '짧은 손톱 네일', quote: '젤네일 제거 비용', booking: '피부관리 첫 방문' },
    pet: { ask: '강아지 호텔 준비물', booking: '강아지 호텔 야간', quote: '강아지 부분 미용' },
    stay: { ask: '가족 숙소 침대', booking: '펜션 늦은 입실' },
    photo: { ask: '프로필 사진 원본', booking: '돌사진 예약' },
    flower: { ask: '꽃다발 크기', booking: '개업 화분 배달', buy: '꽃다발 당일 주문' },
    online: { ask: '온라인 쇼핑 실측', buy: '선물 포장 배송' },
    marketing: { ask: '광고 문의 전환', quote: '광고 대행 견적', buy: '블로그 대행 계약' },
    factory: { ask: '납품 일정', quote: '소량 제작 단가', trial: '샘플 제작 의뢰' },
    estate: { ask: '원룸 관리비 비교', booking: '아파트 매물 방문' },
    repair: { ask: '컴퓨터 수리 데이터 보존', quote: '휴대폰 액정 수리 견적' },
    class: { ask: '도자기 원데이 클래스', booking: '커플 공방 예약', quote: '공방 단체 체험' },
    laundry: { ask: '바지 기장 수선', quote: '패딩 지퍼 수선', booking: '정장 세탁 기간' },
};

export function availableGoals(trade: NeedsTrade) {
    const profile = Object.prototype.hasOwnProperty.call(targets, trade.id) ? targets[trade.id] : null;
    return (Object.keys(goals) as Goal[]).filter(g => g === 'all' ||
        (profile ? Boolean(profile[g]) : !trade.careful || g === 'ask' || g === 'booking'));
}

export function orderCards(cards: NeedsCard[], goal: Goal, tradeId = ''): NeedsCard[] {
    const demand = cards.filter(c => c.live);
    if (demand.length) {
        const examples = cards.filter(c => !c.live);
        if (goal === 'all') return [...demand, ...examples];
        const direct = demand.filter(c => c.live?.intent === goal);
        return [...direct, ...orderCards(examples, goal, tradeId), ...demand.filter(c => c.live?.intent !== goal)];
    }
    if (goal === 'all') return cards;
    const first = cards.find(c => c.keyword === targets[tradeId]?.[goal]);
    const rest = cards.filter(c => c !== first);
    const match = rest.filter(c => matches(c, goal));
    return [...(first ? [first] : []), ...match.filter(c => c.kind === 'hire'), ...match.filter(c => c.kind === 'help'),
        ...rest.filter(c => !matches(c, goal))];
}

function locationPrefix(region: string, remote: boolean, card: NeedsCard) {
    if (remote || card.kind !== 'hire' || /전국|온라인|비대면|원격/.test(region)) return '';
    const area = region.split(/[,·/]/)[0].trim();
    return area && !card.title.includes(area) ? area + ' ' : '';
}

export function makePlan(trade: NeedsTrade, card: NeedsCard, details: Details, selected: Goal, answer: string) {
    const profile = infoFor(trade.id);
    const suggested = availableGoals(trade).find((g): g is Exclude<Goal, 'all'> => g !== 'all' && targets[trade.id]?.[g] === card.keyword);
    const actual = card.live?.intent;
    const goal = selected === 'all' ? (actual && (!trade.careful || availableGoals(trade).includes(actual)) ? actual : suggested ?? profile.goal) : selected;
    const shop = cleanShop(details);
    const remote = details.remote ?? profile.remote;
    const headline = locationPrefix(shop.region, remote, card) + card.title;
    const reason = proof[goal];
    const photo = card.photo || '선택 기준이 보이는 직접 만든 비교표';
    const action = `${profile.send}까지 함께 알려 주시면 좋습니다. ${close[goal]}`;
    const brief = {
        headline, goal: goals[goal], action, reason, remote,
        audience: short(details.audience, 80), product: short(details.product, 80), answer: short(answer, 400),
    };
    return {
        headline, reason, photo, action, goal,
        prompt: needsGuide(card, trade, shop, brief),
        app: needsGuide(card, trade, shop, brief, true),
    };
}

const customTopics = (job: string, question: string) => [
    {
        title: question ? `${job}, ${short(question, 40)}` : `${job}, 처음 알아볼 때 내 상황에 맞는지 판단하는 법`,
        keyword: job, trouble: question || `${job}에 관심은 있지만 내 상황에서도 가능한지 모르겠다.`,
        fear: '내 경우에는 안 되는 일인데 미리 돈을 쓸까 봐',
        tips: ['받은 질문에 대한 짧은 답과 그 답이 달라지는 조건', '가능한 경우와 어려운 경우를 가르는 기준 한 가지', '신청하기 전에 직접 확인할 한 가지'],
        photo: '진행 가능한 경우와 어려운 경우의 차이를 표시한 예시 한 쌍',
        askShop: `${job} 문의 중 오히려 권하지 않는 경우가 있다면 왜 그런가요?`,
    },
    {
        title: `${job} 비용, 같은 요청인데 금액이 달라지는 이유`,
        keyword: `${job} 비용`, trouble: `${job} 금액을 비교하려는데 기본으로 포함되는 범위가 다르다.`,
        fear: '처음 들은 금액보다 최종 비용이 커질까 봐',
        tips: ['같은 기준으로 비교하려면 먼저 정할 단위', '기본에 포함되는 항목과 별도인 항목', '한 가지 조건만 바꿨을 때 비용이 달라지는 실제 이유'],
        photo: '고객 정보를 전부 지운 견적서에서 기본과 선택 항목에 밑줄을 그은 사진',
        askShop: `${job} 기본 비용에 포함되는 것과 빠지는 것은 무엇인가요?`,
    },
    {
        title: `${job} 신청 전, 원하는 날짜에 맞추려면 언제까지 정해야 할까?`,
        keyword: `${job} 신청`, trouble: '정해진 날짜 안에 가능한지, 먼저 준비할 게 있는지 궁금하다.',
        fear: '진행 중에 빠진 준비물을 발견해 날짜를 놓칠까 봐',
        tips: ['완료 희망일에서 거꾸로 정할 단계', '손님이 정할 것과 업체에서 확인할 것', '일정이 밀리는 조건과 변경을 요청할 방법'],
        photo: '개인 일정 없이 순서와 준비물만 표시한 일정표',
        askShop: '진행이 늦어지는 가장 흔한 이유와 미리 막을 방법이 있나요?',
    },
    {
        title: `${job} 선택 전, 마음이 바뀌었을 때 어디까지 변경될까?`,
        keyword: `${job} 변경`, trouble: '진행 도중 요청을 바꾸면 처음부터 다시 해야 할지 걱정된다.',
        fear: '조건이 달라져도 중간에 조정할 수 없을까 봐',
        tips: ['변경 요청이 가능한 단계와 마감 기준', '현재 안내 중인 조건에서 확인할 문구', '변경이 어렵다면 결정 전에 점검할 항목'],
        photo: '현재 이용 안내에서 변경 가능한 단계가 보이도록 자른 화면',
        askShop: '어느 단계까지 어떤 방식으로 변경 요청을 받으시나요?',
    },
];

export function customTrade(jobs: string, asked: string): NeedsTrade {
    const job = short(jobs.split(/[,·/\n]/).find(s => s.trim()), 40);
    const question = short(asked.split('\n').find(s => s.trim()), 200);
    const cards = !job ? [] : customTopics(job, question).map((item, i): NeedsCard => ({
        ...item, kind: i === 0 ? 'help' : 'hire', who: `${job} 선택을 앞둔 손님`,
        typed: [item.keyword], quotes: [], request: item.title, shop: '선택 기준을 설명한 뒤 답변을 한 번만 소개합니다.',
    }));
    return { id: 'own', label: job, careful: /의원|병원|치과|진료|건강|약국|의료|치료|세무|법률|법무|변호|보험|투자|대출|금융|부동산/.test(job), cards };
}

export type Results = { views: string; leads: string; wins: string };
export function feedback({ views, leads, wins }: Results) {
    if (![views, leads, wins].every(s => /^\d{1,9}$/.test(s))) return '같은 기간의 세 항목을 모두 입력해 주세요. 없으면 0을 적어 주세요.';
    const [v, l, w] = [views, leads, wins].map(Number);
    if (l > v || w > l) return '조회 수, 문의 수, 그중 성사된 건수 순으로 입력했는지 확인해 주세요.';
    if (!v) return '조회가 아직 없습니다. 발행 상태와 손님이 실제로 쓰는 검색어부터 확인하세요.';
    const rate = '조회 대비 문의 ' + (100 * l / v).toFixed(1) + '%';
    if (!l) return rate + ' · 어떤 정보를 보내면 답을 받을지 마지막 문의 문장에 넣어 보세요.';
    return rate + ' · 문의 중 성사 ' + (100 * w / l).toFixed(1) + '% · '
        + (w ? '성사된 손님이 결정 전에 물어본 질문으로 후속 글을 써 보세요.' : '문의 후 망설인 조건 하나를 찾아 글 앞부분에서 먼저 답해 보세요.');
}
