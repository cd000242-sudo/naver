/**
 * The home stage: one sheet of paper (a blog post) and the crowd that looks for it. One dot = one monthly search for
 * every post that already exists, so the picture and the printed figure are the same number.
 * Pure half: which keywords go on stage, where people stand, what a shared card says. Drawing is in crowdDraw.ts.
 */

/** More people than this cannot be told apart on a phone; the figure on the paper stays exact. */
export const CROWD_MAX = 600;
const STAGE_KEYWORDS = 8;
/** Below this the crowd is thinner than the paper and the picture says nothing. */
const MIN_PER_POST = 5;

/** Searches a month for every post already written, the new one included. */
export function perPost(row) {
    return Math.round(row.searchVolume / (row.documentCount + 1));
}

/** The keywords worth a stage, the biggest crowd first; on a thin day the best three. `wanted` (a shared link) leads. */
export function stageRows(rows, wanted = '') {
    const seen = new Set();
    const ranked = rows
        .filter((row) => row.searchVolume > 0 && row.documentCount >= 0 && !seen.has(row.keyword) && seen.add(row.keyword))
        .sort((a, b) => perPost(b) - perPost(a));
    const strong = ranked.filter((row) => perPost(row) >= MIN_PER_POST);
    const chosen = (strong.length >= 3 ? strong : ranked.slice(0, 3)).slice(0, STAGE_KEYWORDS);
    const lead = wanted ? rows.find((row) => row.keyword === wanted) : undefined;
    return lead ? [lead, ...chosen.filter((row) => row.keyword !== wanted)].slice(0, STAGE_KEYWORDS) : chosen;
}

/** Small repeatable random numbers: the same crowd on the page, on the card and in the tests. */
export function seeded(seed) {
    let state = (seed >>> 0) || 1;
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = Math.imul(state ^ (state >>> 15), 1 | state);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/**
 * Where `count` people stand around the paper. They fill the nearest free places first, so a small crowd hugs the paper
 * and a big one spreads to the edges. Nobody stands on the paper or outside the area.
 * Answers { step, spots: [{ x, y }] } with the nearest first; `step` is the room one person takes. `scale` enlarges people
 * for a picture that is looked at from further away (the shared card).
 */
export function crowdSpots(count, area, paper, seed = 7, scale = 1) {
    const people = Math.max(0, Math.min(CROWD_MAX, Math.round(count)));
    const random = seeded(seed);
    const free = Math.max(1, area.width * area.height - paper.width * paper.height);
    // A few dozen people are drawn larger, so a small crowd still reads as a crowd.
    const biggest = Math.max(15, Math.min((people < 80 ? 36 : 28) * scale, area.width / (people < 80 ? 17 : 22)));
    let step = Math.min(biggest, Math.sqrt((free * 0.74) / Math.max(1, people)));
    for (let attempt = 0; attempt < 12; attempt += 1) {
        const spots = placesFor(step, area, paper, random);
        if (spots.length >= people) return { step, spots: spots.slice(0, people).map(({ x, y }) => ({ x, y })) };
        step *= 0.94;
    }
    return { step, spots: placesFor(step, area, paper, random).slice(0, people).map(({ x, y }) => ({ x, y })) };
}

/** A crowd is never a neat ring: it bulges in some directions. Between -0.28 and 0.28, smooth all the way round. */
function swell(dx, dy) {
    const angle = Math.atan2(dy, dx);
    return 0.17 * Math.sin(angle * 3 + 0.8) + 0.11 * Math.sin(angle * 5 + 2.1);
}

function placesFor(step, area, paper, random) {
    const gap = step * 0.8;
    const halfW = paper.width / 2;
    const halfH = paper.height / 2;
    const places = [];
    const rowHeight = step * 0.88;
    let odd = false;
    for (let y = step * 0.6; y <= area.height - step * 0.5; y += rowHeight) {
        odd = !odd;
        for (let x = step * (odd ? 0.6 : 1.1); x <= area.width - step * 0.5; x += step) {
            const px = x + (random() - 0.5) * step * 0.42;
            const py = y + (random() - 0.5) * step * 0.42;
            const dx = Math.max(Math.abs(px - paper.x) - halfW, 0);
            const dy = Math.max(Math.abs(py - paper.y) - halfH, 0);
            const far = Math.hypot(dx, dy);
            if (far < gap) continue;
            places.push({ x: px, y: py, far: far * (1 + swell(px - paper.x, py - paper.y)) + random() * step * 2.6 });
        }
    }
    return places.sort((a, b) => a.far - b.far);
}

const number = (value) => value.toLocaleString('ko-KR');

/** Where a shared card leads: the home page with this keyword on stage. */
export function stageLink(keyword, origin = 'https://leaderspro.kr') {
    return `${origin}/?k=${encodeURIComponent(keyword)}`;
}

/** The sentence sent along with the card; complete without the picture. */
export function stageShareText(row) {
    return `'${row.keyword}' 한 달 검색 ${number(row.searchVolume)}번, 블로그 글은 ${number(row.documentCount)}개.\n글 하나에 ${number(perPost(row))}번꼴로 찾습니다.`;
}

/** The keyword a shared link asked for, if any. */
export function wantedKeyword(search) {
    return (new URLSearchParams(String(search ?? '')).get('k') ?? '').trim().slice(0, 60);
}
