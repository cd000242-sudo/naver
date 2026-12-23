import { boardList, communityPath, parseCommunityQuery } from './communityModel.mjs';
import { LOGIN_PATH, SIGNUP_PATH, loginPath } from './siteAuthModel.mjs';

/**
 * Top menu model: destinations, "which item is current" rules, the dropdown / phone-menu state machine
 * and the login-button routing. Pure data and functions so node:test can pin them without a browser.
 *
 * Design 1 (light bar), agreed 2026-11-07. Order since 2026-12-20:
 * Home · Community ▾ · LEWORD · Classroom · Product ▾ · Free chatbot · Muse tokens · Buy ▾ · Reviews · 질문하기
 * (the community opens straight onto one of its seven boards, 2026-11-08; the promo board as two sub-tabs).
 * 질문하기 (contract 1116) is also its own item, the last one: the board is a click away, not inside a dropdown.
 * `accent` (a display field like `featured`) marks the green, gently moving Buy button; `silver` marks the locked board's row.
 */

/** Below this width the bar turns into the [menu] button and the full-height list. */
export const NAV_BREAKPOINT = 1280;

/** Yellow call-to-action on the right of the bar. */
export const NAV_CTA = Object.freeze({ label: '무료체험 시작', shortLabel: '무료체험', to: '/pricing' });

/** The one login window of the whole site (community and LEWORD share it). */
export const NAV_LOGIN_PATH = LOGIN_PATH;

/** Name of the window event the LEWORD page still listens to for opening its old login dialog. */
export const LOGIN_EVENT = 'leword:login';

const link = (key, label, to, extra = {}) => Object.freeze({ type: 'link', key, label, to, ...extra });
const entry = (key, label, to, icon, desc, short) => Object.freeze({ key, label, to, icon, desc, short });

/** One line under each board name in the community dropdown (the boards have no icon of their own). */
const BOARD_DESC = Object.freeze({
    notice: '서비스 공지·업데이트',
    news: '리더남이 전하는 AI 소식',
    qna: '궁금한 걸 묻고 답 받기',
    request: '바라는 기능 남기기',
    inquiry: '오류가 나면 알려 주세요',
    free: '묻고 나누는 이야기',
    promo: '네이버 블로그 글 알리기',
    greeting: '처음 오셨다면 인사',
    levelup: '새싹으로 등업 신청',
    secret: '올인원 1년 이상 이용자 전용',
});

/**
 * Every board row names its board (`boardId`): the yellow NEW! mark of a board with an unseen post goes by it
 * (2026-11-25; it replaced the number circle on the 공지사항 row).
 */
const boardEntry = (board) => Object.freeze({
    ...entry(`community-${board.id}`, board.label, communityPath({ board: board.id }), undefined, BOARD_DESC[board.id], undefined),
    boardId: board.id,
    // The locked board (시크릿 클래스) wears the silver look everywhere it is listed.
    ...(board.locked ? { silver: true } : {}),
});

/**
 * The community boards as menu entries, in the screen's own board order; each opens `/community?board=<id>`.
 * The promo board has two sub-tabs (naver, google — forum stage 2026-11-08), so it is two rows that open each one.
 */
const COMMUNITY_ENTRIES = Object.freeze(boardList(null).flatMap((board) => (board.id === 'promo'
    ? [
        Object.freeze({ ...entry('community-promo', '내 글 홍보 · 네이버', communityPath({ board: 'promo' }), undefined, BOARD_DESC.promo, undefined), boardId: 'promo' }),
        Object.freeze({ ...entry('community-promo-google', '내 글 홍보 · 구글', communityPath({ board: 'promo', platform: 'google' }), undefined, '구글 블로그 글 알리기', undefined), boardId: 'promo' }),
    ]
    : [boardEntry(board)])));

/** The 질문하기 board as its own menu item (desktop bar and phone list). */
const QNA_PATH = communityPath({ board: 'qna' });

/** Desktop bar. Groups open a dropdown; the number of new posts and comments rides on the Community group. */
export const NAV_ITEMS = Object.freeze([
    link('home', '홈', '/'),
    // [2026-11-25] The community sits right next to Home (the dropdown and its new-notice badge moved as they were).
    Object.freeze({ type: 'group', key: 'community', label: '커뮤니티', badge: true, items: COMMUNITY_ENTRIES }),
    // [2026-11-07] LEWORD is the most important site — its own highlighted item, not hidden in a dropdown.
    link('leword', 'LEWORD', '/leword', { featured: true }),
    link('classroom', '강의실', '/classroom'),
    Object.freeze({
        type: 'group', key: 'product', label: '제품', items: Object.freeze([
            entry('products', '제품 소개', '/products', 'products', '세 제품 비교와 요금 한눈에', '비교·요금'),
            entry('download', '다운로드', '/download', 'download', 'PC 프로그램 받기', 'PC 프로그램'),
        ]),
    }),
    link('chatbots', '무료 챗봇', '/chatbots'),
    link('muse-tokens', '뮤즈AI 토큰', '/muse-tokens'),
    // [2026-11-25] 가격·구매 → 구매하기: the green button (accent), gently moving on the desktop bar.
    Object.freeze({
        type: 'group', key: 'buy', label: '구매하기', accent: 'buy', items: Object.freeze([
            entry('pricing', '무료체험·구매', '/pricing', 'trial-purchase', '요금 보고 바로 시작'),
            entry('lookup', '주문 조회', '/lookup', 'order-search', '결제 내역·코드 다시 보기'),
        ]),
    }),
    link('reviews', '수익 후기', '/reviews'),
    link('qna', '질문하기', QNA_PATH),
]);

const row = (key, label, to, small, extra = {}) => Object.freeze({ key, label, to, small, ...extra });

/** Phone list: every row visible at once, grouped under short headings (title null = no heading). */
export const NAV_MOBILE_SECTIONS = Object.freeze([
    Object.freeze({ title: null, items: Object.freeze([
        row('home', '홈', '/'),
        row('leword', 'LEWORD', '/leword', '키워드 찾기', { featured: true, icon: 'leword' }),
        row('classroom', '강의실', '/classroom', '무료 강의·유료 강의·전자책'),
    ]) }),
    Object.freeze({
        title: '제품', items: Object.freeze([
            row('products', '제품 소개', '/products', '비교·요금', { icon: 'products' }),
            row('download', '다운로드', '/download', 'PC 프로그램', { icon: 'download' }),
        ]),
    }),
    Object.freeze({
        title: '무료로 쓰기 · 구매', items: Object.freeze([
            row('chatbots', '무료 챗봇', '/chatbots'),
            row('muse-tokens', '뮤즈AI 토큰', '/muse-tokens', '추천코드 공유'),
            row('pricing', '무료체험·구매', '/pricing', undefined, { icon: 'trial-purchase', accent: 'buy' }),
            row('lookup', '주문 조회', '/lookup', undefined, { icon: 'order-search' }),
        ]),
    }),
    Object.freeze({ title: '함께하기', items: Object.freeze([row('reviews', '수익 후기', '/reviews'), row('qna', '질문하기', QNA_PATH)]) }),
    // The seven boards sit under the community heading; the new-notice number rides on the heading, NEW! marks on the rows.
    Object.freeze({
        title: '커뮤니티', badge: true,
        items: Object.freeze(COMMUNITY_ENTRIES.map((child) => row(child.key, child.label, child.to, undefined, { boardId: child.boardId, ...(child.silver ? { silver: true } : {}) }))),
    }),
]);

/** Every page the desktop bar can reach, in menu order. */
export function navDestinations() {
    return NAV_ITEMS.flatMap((item) => (item.type === 'group' ? item.items.map((child) => child.to) : [item.to]));
}

/** Page part and query part of a menu target (`/community?board=free`). */
const splitTarget = (to) => {
    const text = String(to || '');
    const at = text.indexOf('?');
    return at < 0 ? { path: text, query: '' } : { path: text.slice(0, at), query: text.slice(at + 1) };
};

/** `/pricing.html`, `/pricing/` and `/index.html` are the same pages as `/pricing` and `/`. */
export function normalizeNavPath(pathname) {
    const path = String(pathname || '');
    if (path === '/index.html') return '/';
    return path.replace(/\.html$/, '').replace(/\/$/, '') || '/';
}

/**
 * Exact page match only — `/leword-detail` is not LEWORD, and Home never lights up on other pages.
 * A target with a query (`/community?board=free`) is current only when the address carries the same values.
 */
export function isNavPathActive(to, pathname, search = '') {
    const target = splitTarget(to);
    if (normalizeNavPath(pathname) !== normalizeNavPath(target.path)) return false;
    const wanted = new URLSearchParams(target.query);
    const actual = new URLSearchParams(String(search || ''));
    if (![...wanted].every(([key, value]) => actual.get(key) === value)) return false;
    // The promo board has two screens; the one without a platform is naver, so it must not light up on the google one.
    return parseCommunityQuery(target.query).platform === parseCommunityQuery(String(search || '')).platform;
}

/** A dropdown group is "current" when one of the pages inside it is (any board of the community counts). */
export function isNavGroupActive(item, pathname) {
    return item.type === 'group' && item.items.some((child) => normalizeNavPath(pathname) === normalizeNavPath(splitTarget(child.to).path));
}

export const INITIAL_MENU_STATE = Object.freeze({ dropdown: null, pinned: false, mobileOpen: false });

/**
 * One state machine for every popup in the bar so only one thing is open at a time.
 *   dropdown  key of the open dropdown (group key, or 'account'), or null
 *   pinned    opened by click/keyboard (stays until closed); false = only held open by a mouse hover
 *   mobileOpen the phone list
 */
export function menuReducer(state, action) {
    switch (action.type) {
        case 'toggle-dropdown':
            if (state.dropdown === action.key && state.pinned) return { ...state, dropdown: null, pinned: false };
            return { ...state, dropdown: action.key, pinned: true };
        case 'hover-open':
            if (state.dropdown === action.key) return state;
            return { ...state, dropdown: action.key, pinned: false };
        case 'hover-leave':
            if (state.dropdown !== action.key || state.pinned) return state;
            return { ...state, dropdown: null };
        case 'focus-out':
            if (state.dropdown !== action.key) return state;
            return { ...state, dropdown: null, pinned: false };
        case 'outside-click':
            if (!state.dropdown) return state;
            return { ...state, dropdown: null, pinned: false };
        case 'toggle-mobile':
            return { dropdown: null, pinned: false, mobileOpen: !state.mobileOpen };
        case 'close-mobile':
        case 'resize-wide':
            if (!state.mobileOpen) return state;
            return { ...state, mobileOpen: false };
        case 'escape':
        case 'route-change':
        case 'close-all':
            if (!state.dropdown && !state.mobileOpen) return state;
            return INITIAL_MENU_STATE;
        default:
            return state;
    }
}

/**
 * What the [login] button does: go to the one login window, carrying the page the person is on (path + query)
 * so a finished login comes back to it. On the login or signup screen it keeps the return path already there.
 */
export function resolveLoginAction(pathname, search = '') {
    const path = normalizeNavPath(pathname);
    if (path === LOGIN_PATH || path === SIGNUP_PATH) {
        const kept = new URLSearchParams(search).get('next');
        return { kind: 'navigate', to: loginPath(kept) };
    }
    return { kind: 'navigate', to: loginPath(`${pathname}${search}`) };
}
