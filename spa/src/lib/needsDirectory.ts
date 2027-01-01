import type { NeedsTrade } from './customerNeeds';
import { softwareTrades } from './softwareNeeds';
import { businessExamples } from './businessExamples';

export type Goal = 'all' | 'ask' | 'quote' | 'booking' | 'trial' | 'buy';
type Profile = { aliases: string; send: string; goal: Exclude<Goal, 'all'>; remote: boolean };
const info = (aliases: string, send: string, goal: Profile['goal'], remote = false): Profile => ({ aliases, send, goal, remote });

// A prospect should be able to act without handing over a phone number, an account or a sensitive document.
const profiles: Record<string, Profile> = {
    software: info('IT 프로그램 소프트웨어판매 구독 솔루션 라이선스 라이센스 설치형 클라우드 앱 이용권 업무툴', '사용 기기와 함께 쓸 인원', 'trial', true),
    blogtool: info('리더스 프로 리워드 LEWORD 블로그 프로그램 블로그 자동화 키워드 분석기 마케팅툴 AI글쓰기 쇼츠 영상 제작', '운영하는 채널과 직접 해 보고 싶은 작업 한 가지', 'trial', true),
    development: info('IT 소프트웨어 개발 프로그램 개발사 웹사이트 웹디자인 웹에이전시 외주 제작 쇼핑몰구축 어플 모바일앱', '꼭 필요한 기능 한 가지와 희망 오픈 시기', 'quote', true),
    automation: info('인공지능 챗봇 RPA 엑셀 매크로 개발 업무효율 시스템 연동', '반복하는 작업 순서와 하루 처리 건수', 'quote', true),
    drain: info('설비 배관 싱크대 막힘 뚫음 누수탐지 수도 하수도', '문제가 생긴 위치와 물이 넘치는 시점', 'ask'),
    interior: info('인테리어 리모델링 타일 도배사 바닥 시공 벽지 화장실', '시공할 공간의 대략적인 크기와 바꾸고 싶은 부분', 'quote'),
    window: info('창호 문수리 샤시 열쇠 유리 현관 중문', '문이나 창의 종류와 불편한 점', 'quote'),
    boiler: info('난방 수도꼭지 누전 전기공사 온수 배관', '문제가 난 설비와 증상이 시작된 시점', 'ask'),
    cleaning: info('청소업체 준공청소 이사청소 입주청소 아파트청소', '면적과 청소를 원하는 날짜', 'quote'),
    aircon: info('냉난방 에어컨세척 에어컨설치 시스템에어컨', '벽걸이·스탠드 등 기기 종류와 대수', 'quote'),
    moving: info('포장이사 원룸이사 이삿짐센터 이사짐 화물 운송', '출발·도착 지역과 큰 짐의 종류', 'quote'),
    car: info('카센터 자동차수리 덴트 타이어 정비소 공업사 차량', '차종과 증상이 나타나는 상황', 'ask'),
    repair: info('PC 노트북 스마트폰 핸드폰 액정 데이터복구', '기기 모델과 현재 나타나는 증상', 'quote'),
    laundry: info('세탁소 옷수선 드라이클리닝', '의류 소재와 맡기고 싶은 작업', 'quote'),
    restaurant: info('음식점 맛집 고깃집 한식 일식 중식 회식 외식', '방문 날짜와 인원', 'booking'),
    cafe: info('커피 디저트 빵집 케이크 제과점 카페', '원하는 메뉴와 수령 날짜', 'buy'),
    catering: info('반찬 가게 반찬가게 배달 케이터링 간식 도시락 단체주문', '필요한 수량과 받을 날짜', 'quote'),
    stay: info('호텔 숙박 모텔 캠핑 풀빌라 펜션 여행', '숙박 날짜와 성인·어린이 인원', 'booking'),
    hair: info('헤어 미용사 커트 파마 염색 펌 이발소 바버샵', '현재 머리 길이와 원하는 스타일', 'booking'),
    beauty: info('에스테틱 피부관리 네일샵 네일아트 속눈썹펌 뷰티', '원하는 관리 항목과 방문 가능 시간', 'booking'),
    pet: info('강아지 애견 반려견 반려묘 고양이 동물호텔', '반려동물의 종류와 맡길 날짜', 'booking'),
    academy: info('공부방 입시 수학 영어 학습 일대일 과외 교육', '학습 단계와 이번에 해결하고 싶은 어려움', 'ask'),
    fitness: info('운동 헬스장 헬스 요가 피티 트레이닝', '운동 경험과 희망 시간대', 'trial'),
    class: info('체험 원데이클래스 취미 클래스 수업', '만들고 싶은 작품과 참여 인원', 'booking'),
    flower: info('꽃배달 꽃다발 플라워 답례품', '선물할 상황과 원하는 수령일', 'buy'),
    online: info('스마트스토어 이커머스 쇼핑몰 온라인쇼핑 인터넷쇼핑 상품판매 통신판매 택배', '보고 있는 상품 옵션과 필요한 날짜', 'buy', true),
    photo: info('사진 촬영 프로필사진 증명사진 스냅 웨딩', '촬영 목적과 필요한 사진 규격', 'booking'),
    factory: info('기업 B2B 가공 공장 인쇄 도매 제작 OEM 유통', '필요한 규격과 첫 주문 수량', 'quote', true),
    dental: info('병원 치과의원 임플란트 스케일링 교정', '상담할 진료 분야와 방문 희망일', 'booking'),
    tax: info('세무 회계 기장 종합소득세 부가세 세금', '사업 형태와 문의할 업무 구분', 'ask'),
    estate: info('공인중개사 중개사무소 전월세 임대 매매 아파트', '희망 지역과 입주 시기', 'ask'),
    marketing: info('광고대행사 광고대행 홍보 대행사 블로그대행 온라인마케팅', '알릴 상품과 원하는 손님 행동 한 가지', 'quote', true),
};
export const infoFor = (id: string): Profile => Object.prototype.hasOwnProperty.call(profiles, id)
    ? profiles[id] : info('', '원하는 결과와 가장 궁금한 점 한 가지', 'ask');

const categories = [
    { key: 'tech', label: 'IT · 소프트웨어', hint: '구독, 자동화, 개발', ids: ['software', 'blogtool', 'development', 'automation'] },
    { key: 'house', label: '집수리 · 인테리어', hint: '설비, 도배, 창호', ids: ['drain', 'interior', 'boiler', 'window'] },
    { key: 'service', label: '청소 · 이사 · 정비', hint: '청소, 차량, 기기 수리', ids: ['cleaning', 'aircon', 'moving', 'car', 'repair', 'laundry'] },
    { key: 'food', label: '음식 · 숙박', hint: '식당, 카페, 펜션', ids: ['restaurant', 'cafe', 'catering', 'stay'] },
    { key: 'care', label: '미용 · 반려동물', hint: '헤어, 네일, 반려동물', ids: ['hair', 'beauty', 'pet'] },
    { key: 'learn', label: '교육 · 운동', hint: '학원, PT, 공방', ids: ['academy', 'fitness', 'class'] },
    { key: 'goods', label: '판매 · 제작', hint: '쇼핑몰, 촬영, 제조', ids: ['online', 'flower', 'photo', 'factory'] },
    { key: 'pro', label: '전문 서비스', hint: '치과, 세무, 중개, 광고', ids: ['dental', 'tax', 'estate', 'marketing'] },
];

export const allTrades = (base: NeedsTrade[]) => [...base, ...[...softwareTrades, ...businessExamples]
    .filter(t => !base.some(b => b.id === t.id))];

export function groupsFor(trades: NeedsTrade[]) {
    const groups = categories.map(({ ids, ...group }) => ({
        ...group, trades: ids.flatMap(id => trades.filter(t => t.id === id)),
    })).filter(g => g.trades.length);
    const others = trades.filter(t => !categories.some(c => c.ids.includes(t.id)));
    return others.length ? [...groups, { key: 'new', label: '그 밖의 업종', hint: '새로 추가된 업종', trades: others }] : groups;
}

const norm = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[\s·,\-\/]/g, '');
export function findTrades(trades: NeedsTrade[], search: string) {
    const query = norm(search);
    if (!query) return trades;
    const tokens = search.trim().split(/\s+/).map(norm).filter(Boolean);
    const hits = trades.filter(t => norm(t.label).includes(query) || norm(infoFor(t.id).aliases).includes(query));
    const related = trades.filter(t => {
        const fields = [t.label, infoFor(t.id).aliases, ...t.cards.flatMap(c => c.typed)].map(norm);
        return tokens.every(token => fields.some(field => field.includes(token)));
    });
    const byGroup = groupsFor(trades).filter(g => norm(g.label).includes(query)).flatMap(g => g.trades);
    return [...new Set([...hits, ...byGroup, ...related])];
}
