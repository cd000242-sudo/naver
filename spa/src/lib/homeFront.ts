/*
 * What the titles of real home-feed posts put in front, and how to build a post on that one thing.
 *
 * Measured on the daily top 20, 2026-11-01 .. 2026-12-22: 652 titles, sorted without seeing whose they were (2026-12-25).
 * These are facts about titles. They do not say that a post with such a title will be shown.
 */
interface Front { field: string; count: number; line: string }

const STAR: Front = { field: '연예 · 방송 · 패션', count: 401, line: '보이는 것(옷, 얼굴, 머리, 사진 속 차림) 50%, 소식 자체 10%, 나란히 비교 8%, 돈과 값 6%, 누가 한 말 4%' };
const SPORT: Front = { field: '스포츠', count: 106, line: '다음 일(이적, 보상, 자리, 다음 경기) 29%, 돈과 값 24%, 소식 자체 16%, 반응 5%' };
const MONEY: Front = { field: '제도 · 세금 · 생활경제', count: 46, line: '돈과 값(얼마 받나, 얼마 깎이나) 48%, 다음 일(날짜, 신청) 15%, 소식 자체 7%' };
const THING: Front = { field: '물건 · 먹거리 · 여행 · 자동차', count: 50, line: '추천 34%, 돈과 값 28%, 보이는 것 6%, 비교 4%' };

const FRONTS: Record<string, Front> = {
    '연예': STAR, '패션': STAR, '뷰티': STAR, '나는 솔로': STAR, '문화': STAR, '스포츠': SPORT,
    '생활경제': MONEY, '주거': MONEY, '여행': THING, '생활': THING, '자동차': THING, 'IT': THING,
};

/** One line for the writer. Topics that were not measured get the way to look, without numbers. */
export function frontLine(category: string): string {
    const front = Object.prototype.hasOwnProperty.call(FRONTS, category) ? FRONTS[category] : null;
    return front
        ? `홈판 상위 20위에 든 ${front.field} 글 ${front.count}편의 제목이 앞세운 것: ${front.line}. 비율이 높은 쪽부터 자료를 뒤져 봅니다.`
        : '눈에 보이는 것 하나, 내 돈이나 날짜로 바꿔 본 숫자, 나란히 놓으면 갈리는 차이 순서로 자료를 뒤져 봅니다.';
}

/** Section order for a post that stays on one angle. */
const FLOWS: Record<string, string[]> = {
    '보이는 것': ['그 장면 전체를 한눈에', '가까이 본 한 곳, 거기 있던 물건이나 모양', '예전 모습이나 옆 사람과 견준 차이', '그래서 달라 보인 까닭으로 확인된 것'],
    '나란히 비교': ['둘을 나란히 놓은 장면', '가장 크게 갈린 한 곳', '그 차이가 생긴 까닭으로 확인된 것', '보는 눈이 갈리는 지점'],
    '돈과 값': ['가장 센 숫자 하나', '그 숫자가 나온 조건이나 셈', '견줄 숫자(예전, 다른 사람, 다른 제품)', '읽는 사람에게 돌아오는 것'],
    '다음 일': ['지금 정해진 것', '아직 정해지지 않은 것', '갈림길마다 달라지는 것', '지켜볼 날짜'],
    '옆 사람': ['옆 사람이 나온 그 장면', '두 사람이 이어진 사연', '그 사람이 한 일이나 말', '두 사람의 지금'],
    '예전과 지금': ['지금 모습', '그때 모습', '바뀐 계기로 확인된 것', '그대로인 것 하나'],
    '조건과 예외': ['많이들 그렇게 아는 것', '빠지거나 갈리는 경우', '내가 어디에 드는지 보는 법', '놓치면 안 되는 날짜나 서류'],
    '뜻밖의 사실': ['그 사실이 드러난 장면', '다들 알던 것과 견주면 왜 뜻밖인지', '확인된 앞뒤 사정', '그래서 다시 보이는 것'],
    '한 말': ['그 말이 나온 자리', '말의 앞뒤를 온전하게', '상대나 사람들의 반응', '그 뒤에 실제로 한 일'],
};
export const flowOf = (kind: string): string[] | null => (Object.prototype.hasOwnProperty.call(FLOWS, kind) ? FLOWS[kind] : null);
