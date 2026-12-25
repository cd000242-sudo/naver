/*
 * What a home-feed post needs in each topic (2026-12-24 owner: "writing by this guide alone should suit the home feed").
 *
 * Two measured sources, both facts about posts, not predictions:
 *  - TITLE_FACTS: 1,093 titles that stood at rank 1-20 of the real home feed, 2026-09-24 .. 2026-12-22 (advisor records).
 *  - SHAPES: 360 posts by blogs the benchmark follows, 2026-11-01 .. 2026-12-01. Middle half (25%-75%) of each topic.
 * The angle / flow / photo / care lines condense the owner's own home-feed writing rules for each topic.
 */
export const TITLE_FACTS = { count: 1093, from: '9/24', to: '12/22', length: [35, 47], pause: 51, number: 62, quote: 33, endsWithQuestion: 9 } as const;

/**
 * The same 1,093 posts sorted into topics by their titles. 387 titles do not name their topic and are left out.
 * Used only to order the topics on the board and to say why.
 */
export const HOME_SHARE: Readonly<Record<string, number>> = {
    '연예': 259, '패션': 206, '스포츠': 88, '생활경제': 44, '나는 솔로': 41, '문화': 16, '건강': 11,
    '여행': 9, '생활': 9, '자동차': 7, '사회': 5, '주거': 5, 'IT': 3, '뷰티': 3,
};

export interface Shape { chars: [number, number]; photos: [number, number]; heads: [number, number]; table: boolean }
export interface HomeKit {
    /** Where the strongest angle of this topic is usually found. */
    angle: string;
    /** What each section does, in reading order. */
    flow: string[];
    photo: string;
    /** Facts that readers of this topic catch when they are mixed up. */
    care: string;
    shape: Shape;
}

const shape = (chars: [number, number], photos: [number, number], heads: [number, number], table = false): Shape => ({ chars, photos, heads, table });
const LOOK = shape([700, 1300], [7, 14], [3, 4]);
const STAR = shape([800, 1700], [5, 11], [3, 5]);
const SPORT = shape([1300, 2000], [5, 10], [3, 5]);
const NEWS = shape([900, 1900], [6, 12], [3, 5]);
const MONEY = shape([1100, 2000], [5, 7], [4, 5], true);
const MACHINE = shape([1200, 2000], [6, 10], [4, 5], true);
const LIFE = shape([1000, 2200], [6, 16], [3, 5]);
const HEALTH = shape([1100, 2000], [5, 10], [4, 5], true);

const KITS: Record<string, HomeKit> = {
    '패션': {
        angle: '평소 모습과 다른 옷, 같은 옷을 다르게 입은 차이, 나이나 가격 같은 숫자, 유난히 눈에 띄는 옷의 한 곳',
        flow: ['전체 모습 — 언제 어디서 무엇을 입었는지', '가까이 본 한 곳 — 그 한 곳이 무엇을 바꿨는지', '가방 · 신발 · 머리 · 화장이 옷과 이어지는 지점', '확인된 반응이나 예전 옷차림과 달라진 점'],
        photo: '얼굴과 옷이 함께 보이는 전신 사진. 이어서 옷의 한 곳을 가까이 본 사진 2~3장',
        care: '브랜드와 가격은 확인한 곳이 있을 때만 쓰고, 얼굴과 몸은 평가하지 않습니다. 차이는 옷의 색 · 핏 · 소품에서 찾습니다', shape: LOOK,
    },
    '뷰티': {
        angle: '바른 직후와 몇 시간 뒤의 차이, 기대와 달랐던 한 가지, 비슷한 제품과 갈리는 지점',
        flow: ['가장 눈에 띈 변화나 색 한 장면', '그 차이가 생긴 까닭 — 순서 · 양 · 도구', '시간이 지난 뒤의 모습', '어떤 사람에게 맞고 안 맞는지'],
        photo: '같은 조명에서 찍은 얼굴이나 손등. 앞뒤를 견줄 수 있게 같은 각도로',
        care: '개인의 느낌을 효과나 효능으로 바꾸지 않고, 협찬이면 밝힙니다', shape: LOOK,
    },
    '연예': {
        angle: '사진이나 방송에서 눈에 보이는 것 하나(옷, 머리, 들고 있던 것, 옆 사람), 예전 모습과 나란히 놓은 차이, 나이나 기간 같은 숫자, 예전에 한 말과 지금 행동',
        flow: ['이번에 확인된 일 — 제목이 감춘 것을 여기서 밝히기', '여기까지 온 과정에서 가장 뜻밖인 장면', '그 사람이나 상대가 누구인지 보여 주는 일화 하나', '본인이 직접 한 말, 또는 다른 쪽의 입장', '아직 확인되지 않은 것'],
        photo: '이번 소식의 바로 그 장면. 본인 공식 계정, 소속사 보도자료, 방송 화면에서 찾기',
        care: '당사자 발표와 추측을 나누고, 사진만 보고 열애 · 임신 · 불화를 말하지 않습니다', shape: STAR,
    },
    '나는 솔로': {
        angle: '화면에 잡힌 행동이나 표정 하나, 첫 선택과 나중 선택의 차이, 그 기수에서 처음 나온 일, 인터뷰에서 한 말과 실제 행동',
        flow: ['가장 크게 남은 말과 행동', '상대의 반응', '본인 인터뷰나 자막에 나온 설명', '달라진 것과 다음 회차에서 지켜볼 것'],
        photo: '기수와 이름 자막이 보이는 그 장면',
        care: '다른 기수의 같은 이름과 섞지 않고, 예고를 본방처럼 쓰지 않습니다', shape: STAR,
    },
    '문화': {
        angle: '첫 숫자와 마지막 숫자의 차이, 낮은 출발 뒤의 반전, 캐스팅 뒷이야기, 시간이 지나 다르게 보이는 장면',
        flow: ['주인공의 처지를 한 줄로 보여 주는 장면', '배우와 배역이 맞아떨어진 지점', '기억에 남는 장면이나 관계', '숫자로 본 성적 — 시청률 · 순위 · 관객 수', '지금 다시 볼 이유'],
        photo: '두 주인공이 함께 나온 공식 스틸이나 포스터',
        care: '극 중 관계를 실제 관계처럼 쓰지 않고, 결말은 제목에 쓰지 않습니다', shape: STAR,
    },
    '스포츠': {
        angle: '다음에 벌어질 일(이적, 보상, 자리, 다음 경기), 몸값이나 연봉처럼 돈으로 보이는 값, 몇 년 만의 기록, 경기 전 한 말과 결과',
        flow: ['가장 뜻밖의 장면이나 숫자', '원래 어떤 선수였는지', '갈림길 — 부상 · 방출 · 이적 · 논란', '버틴 시간과 이번 결과의 숫자', '다음 무대, 아직 정해지지 않은 것'],
        photo: '소속팀 유니폼을 입은 경기 장면',
        care: '관심 · 제안 · 합의 · 공식 발표를 나누고, 총액과 보장액, 당시 순위와 지금 순위를 섞지 않습니다', shape: SPORT,
    },
    '게임': {
        angle: '업데이트로 뒤집힌 상식 하나, 다들 쓰는 방법과 실제 결과의 차이, 뜻밖의 숫자',
        flow: ['달라진 한 가지를 보여 주는 장면', '예전 방식이 막히는 지점', '바뀐 조건과 숫자', '지금 하면 되는 것'],
        photo: '바뀐 점이 보이는 실제 게임 화면',
        care: '서버와 버전, 날짜를 붙이고 시험 서버 내용을 정식 적용처럼 쓰지 않습니다', shape: SPORT,
    },
    '자동차': {
        angle: '예상을 벗어난 숫자, 광고 속 차와 실제 견적의 차이, 이전 모델이나 경쟁차와 갈리는 한 지점',
        flow: ['가장 뜻밖의 숫자나 장면', '그 숫자가 나온 조건', '이전 모델이나 경쟁차와 갈리는 지점', '사기 전에 걸리는 점', '지금 확인할 것'],
        photo: '차 이름과 연식을 알아볼 수 있는 실차 사진. 이어서 제목이 가리키는 부분을 가까이',
        care: '신차 값과 중고 값, 인증 기준(국내 · WLTP · CLTC), 계약과 판매를 섞지 않습니다', shape: MACHINE,
    },
    'IT': {
        angle: '광고와 실제 사용의 차이, 값과 성능이 어긋나는 지점, 다들 모르고 지나치는 설정 하나',
        flow: ['가장 뜻밖의 차이 한 장면', '그 차이가 나는 조건', '비슷한 제품과 갈리는 지점', '사거나 바꾸기 전에 걸리는 점'],
        photo: '실제 제품이나 설정 화면. 모델 이름이 보이게',
        care: '모델 · 버전 · 날짜를 붙이고, 나오지 않은 기능을 확정처럼 쓰지 않습니다', shape: MACHINE,
    },
    '여행': {
        angle: '사진과 실제의 차이, 같은 장소가 달라지는 시간대, 남들이 안 가는 순서, 뜻밖의 비용',
        flow: ['그 자리에 섰을 때 보이는 장면', '가장 좋은 자리와 시간', '돈과 시간이 실제로 드는 곳', '놓치기 쉬운 것과 돌아오는 길'],
        photo: '넓게 탁 트인 전경 한 장. 이어서 가는 길과 자리에서 본 모습',
        care: '요금과 운영 시간에는 확인한 날짜를 붙이고, 가 보지 않은 곳을 다녀온 것처럼 쓰지 않습니다', shape: LIFE,
    },
    '생활': {
        angle: '흔한 믿음이 어긋나는 지점, 기대가 없었는데 뒤집힌 순간, 값과 양의 차이',
        flow: ['가장 뜻밖이었던 장면', '왜 그런지', '직접 해 보거나 사 보면 걸리는 곳', '오늘 바로 할 수 있는 것'],
        photo: '그 물건이나 음식이 가장 크게 나온 사진. 직접 찍은 것이 가장 좋습니다',
        care: '해 보지 않은 일을 해 본 것처럼 쓰지 않고, 협찬이나 제휴 링크면 밝힙니다', shape: LIFE,
    },
    '생활경제': {
        angle: '바뀌는 숫자의 앞과 뒤, 내 돈으로 바꿔 본 금액, 흔히 아는 것과 다른 기준, 날짜 하나로 갈리는 조건',
        flow: ['확정된 금액이나 지금 기준', '내 조건에 따라 갈리는 지점', '내 돈으로 계산하면 얼마인지', '흔한 오해나 아직 정해지지 않은 것', '지금 확인할 것 하나'],
        photo: '기관 공식 안내 화면이나 고지서처럼 독자가 바로 알아보는 물건',
        care: '확정과 논의 중을 나누고, 최대 금액을 모두의 금액처럼, 한 지역의 지원을 전국처럼 쓰지 않습니다. 투자를 권하지 않습니다', shape: MONEY,
    },
    '주거': {
        angle: '같은 값인데 부담이 달라지는 조건, 계약서 한 줄로 갈린 결과, 예상과 다른 숫자',
        flow: ['가장 뜻밖의 숫자나 상황', '그 차이를 만든 조건', '내 경우로 계산하면', '계약 전에 확인할 것'],
        photo: '집이나 서류처럼 상황이 한눈에 보이는 사진',
        care: '사례 하나를 시세처럼 쓰지 않고, 계약이나 투자를 권하지 않습니다', shape: MONEY,
    },
    '사회': {
        angle: '가장 큰 숫자와 실제로 달라지는 것의 차이, 두 쪽 말이 갈리는 지점, 지난번과 달라진 점',
        flow: ['지금까지 확인된 것', '문제를 꺼낸 쪽의 말', '답한 쪽의 설명', '두 말이 갈리는 지점', '아직 확인되지 않은 것'],
        photo: '그 일이 벌어진 기관이나 장소의 공식 사진',
        care: '피소 · 송치 · 기소 · 판결을 나누고, 한쪽의 말에는 누구의 말인지 붙입니다', shape: NEWS,
    },
    '이슈': {
        angle: '처음 퍼진 말과 나중에 확인된 사실의 차이, 빠진 앞뒤 장면, 반응이 갈린 지점',
        flow: ['사람들이 멈춰 본 그 장면', '그 앞뒤에 있었던 일', '양쪽의 말이 갈리는 지점', '지금까지 확인된 것과 남은 물음'],
        photo: '화제가 된 바로 그 장면의 캡처. 출처를 함께 적기',
        care: '댓글 몇 개를 여론처럼 쓰지 않고, 확인되지 않은 소문은 싣지 않습니다', shape: NEWS,
    },
    '건강': {
        angle: '흔한 믿음과 다른 결과, 같은 음식이나 습관이 사람에 따라 갈리는 지점, 뜻밖의 수치',
        flow: ['흔한 믿음이 어긋나는 지점', '왜 그런지 — 자료를 낸 곳과 함께', '누가 더 살펴야 하는지', '무조건 나쁘거나 좋다는 이야기가 아닌 까닭', '오늘부터 할 수 있는 것'],
        photo: '글에서 다루는 바로 그 음식이나 도구. 직접 찍은 것이 가장 좋습니다',
        care: '치료나 효능을 약속하지 않고, 약을 먹거나 끊으라고 권하지 않습니다', shape: HEALTH,
    },
    '기타': {
        angle: '기대와 결과의 차이, 예전과 지금의 차이, 뜻밖의 숫자, 보통과 반대로 간 순서',
        flow: ['가장 뜻밖의 장면', '그렇게 된 까닭', '비슷한 다른 경우와 갈리는 지점', '지금 확인된 것'],
        photo: '제목이 가리키는 대상이 한눈에 보이는 사진',
        care: '확인하지 못한 내용은 확인되지 않았다고 적습니다', shape: NEWS,
    },
};

export function kitFor(category: string): HomeKit {
    return Object.prototype.hasOwnProperty.call(KITS, category) ? KITS[category] : KITS['기타'];
}
