/**
 * Words for the plaza at the top of the product and review pages. The crowd itself is crowdStage.mjs.
 */

const SHORTEST = 14;
const LONGEST = 60;
const LINES = 8;
/** Lines that speak of free give-aways, earnings or "not used yet": true once, but misleading as a headline today. */
const NOT_A_HEADLINE = /무료|gpts|gems|영구제|승인|수익|애드센스|애드포스트|가격|아직|못했|올리겠|받아서|테스트|도전|\d만/i;
/** A line that stops half way through its sentence. */
const UNFINISHED = /(?:지만|는데|은데|고|서|며|면)[\s.]*$/;
/** The line has to say something about writing with the products; thanks alone tell a visitor nothing. */
const ABOUT_THE_WORK = /자동화|블로그|글쓰|글을|퀄리티|시간|프로그램/;

/** The family name only: the review list below carries what the writer entered, the headline does not repeat it. */
const shortName = (author) => (/^[가-힣]{2,4}$/.test(author) ? `${author[0]}OO 님` : '구매자');

/** Opening lines of real reviews, word for word, short enough to read on the sheet. A cut line is never shown. */
export function reviewLines(reviews) {
    const seen = new Set();
    return reviews
        .map((review) => ({
            author: shortName(String(review?.author ?? '').trim()),
            text: String(review?.text ?? '').split('\n').map((line) => line.trim()).filter(Boolean)[0] ?? '',
        }))
        .filter(({ text }) => text.length >= SHORTEST && text.length <= LONGEST && ABOUT_THE_WORK.test(text) && !UNFINISHED.test(text) && !NOT_A_HEADLINE.test(text))
        .filter(({ text }) => !seen.has(text) && Boolean(seen.add(text)))
        .slice(0, LINES);
}

/** The road of one keyword through the products. Each step names who does it. */
export const PRODUCT_STEPS = Object.freeze([
    Object.freeze({ id: 'find', label: '찾기', by: 'LEWORD', says: '빈자리를 찾고' }),
    Object.freeze({ id: 'write', label: '쓰기', by: 'Better Life Naver · Orbit', says: '글과 사진을 만들어' }),
    Object.freeze({ id: 'post', label: '올리기', by: '네이버 · 워드프레스 · 티스토리 · 블로그스팟', says: '블로그에 올립니다' }),
]);
