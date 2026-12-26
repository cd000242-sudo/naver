/**
 * The published copy of the two open boards (공지사항 / 최근 소식) as one small list. The build writes it to a file and
 * into the page itself (scripts/public-post-files.mjs), so the screen draws every title before any server answers; the
 * server's first page is then laid over it. Pure code: reading, merging, and the words the list screens show.
 */
import { PUBLIC_BOARDS } from './publicPosts.mjs';

export const ARCHIVE_ID = 'board-list';
export const ARCHIVE_URL = '/data/board-list.json';
/** How many titles a list shows before [더 보기]. */
export const LIST_STEP = 20;

/** The boards that are read like a magazine: one column, no side menu. */
export const isReadingBoard = (id) => PUBLIC_BOARDS.includes(id);

const ID = /^[A-Za-z0-9_-]{1,80}$/;
const PICTURE = /^\/post-img\/[A-Za-z0-9_.-]+\.(?:webp|jpg)$/;
const record = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? value : {});

/** `{ s, m, w, h }`: the small and the middle picture file and the shape of the original; null for anything else. */
function pictureOf(raw) {
    const { s, m, w, h } = record(raw);
    if (!PICTURE.test(String(s ?? '')) || !PICTURE.test(String(m ?? ''))) return null;
    return { s, m, w: Number(w) || 0, h: Number(h) || 0 };
}

/** The rows of a list file: `[{ raw, picture }]`, newest first; damaged rows are left out. Never throws. */
export function readArchive(value) {
    const posts = Array.isArray(record(value).posts) ? record(value).posts : [];
    return posts
        .filter((raw) => ID.test(String(record(raw).id ?? '')) && isReadingBoard(raw.board) && Number.isFinite(Date.parse(raw.createdAt)))
        .map((raw) => ({ raw, picture: pictureOf(raw.picture) }))
        .sort((a, b) => Date.parse(b.raw.createdAt) - Date.parse(a.raw.createdAt));
}

/**
 * One board's rows: the server's page over the published copy. `fresh` = the rows of the server's answer (null while
 * none has come), `known` = the published rows of the board. On the first page of the newest-first order a published
 * row that should be among the server's rows and is not was taken down meanwhile, so it leaves the list too.
 */
export function mergeRows({ fresh, known, firstPage = true, totalPages = 0 }) {
    const older = Array.isArray(known) ? known : [];
    // An open board is never empty: an answer without a single row is a hiccup, not a cleared board.
    if (!Array.isArray(fresh) || fresh.length === 0) return [...older];
    if (firstPage && totalPages <= 1) return [...fresh];
    const ids = new Set(fresh.map((row) => row.id));
    const edge = Math.min(...fresh.map((row) => Date.parse(row.createdAt)).filter(Number.isFinite));
    const rest = older.filter((row) => !ids.has(row.id) && (!firstPage || Date.parse(row.createdAt) < edge));
    return [...fresh, ...rest].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

const GREETING = /^안녕하세요[.!]?\s*리더남입니다[.!]?\s*(?:\p{Extended_Pictographic}\uFE0F?\s*)*/u;
const SUMMARY_MAX = 90;
/**
 * The first whole sentences of a post, without the greeting every post starts with and the '3줄 요약' box. The server
 * cuts its text at about 100 letters, in the middle of a sentence; the published file is longer. Both give these words.
 */
export function plainExcerpt(text) {
    const body = String(text ?? '').replace(GREETING, '').split('3줄 요약')[0].trim();
    let kept = '';
    for (const sentence of body.match(/.+?[.!?]+(?:\s+|$)/gsu) ?? []) {
        if ((kept + sentence).trim().length > SUMMARY_MAX) break;
        kept += sentence;
    }
    return kept.trim() || (body.length > SUMMARY_MAX ? `${body.slice(0, SUMMARY_MAX).trim()}…` : body);
}

// ---- dates (Korea, whatever the reader's clock says) ----
const korea = (iso) => new Date(Date.parse(iso) + 9 * 3600000);
const yearOf = (iso) => korea(iso).getUTCFullYear();

/** '12월 25일', with the year in front when it is not this year. */
export function dayLabel(iso, now = Date.now()) {
    if (!Number.isFinite(Date.parse(iso))) return '';
    const date = korea(iso);
    const year = yearOf(iso) === yearOf(new Date(now).toISOString()) ? '' : `${yearOf(iso)}년 `;
    return `${year}${date.getUTCMonth() + 1}월 ${date.getUTCDate()}일`;
}

export const weekdayLabel = (iso) => (Number.isFinite(Date.parse(iso)) ? `${'일월화수목금토'[korea(iso).getUTCDay()]}요일` : '');

const NEW_MS = 3 * 24 * 60 * 60 * 1000;
export const isRecent = (iso, now = Date.now()) => now - Date.parse(iso) < NEW_MS;

/** `[{ day, weekday, rows }]` in the order given: rows of one day stand under one date. */
export function groupByDay(rows, now = Date.now()) {
    const groups = [];
    for (const row of rows) {
        const day = dayLabel(row.createdAt, now);
        const last = groups[groups.length - 1];
        if (last && last.day === day) groups[groups.length - 1] = { ...last, rows: [...last.rows, row] };
        else groups.push({ day, weekday: weekdayLabel(row.createdAt), rows: [row] });
    }
    return groups;
}

// ---- 공지사항: which program a notice is about ----
const PRODUCTS = Object.freeze([
    { id: 'naver', label: 'Better Life Naver', find: /Better Life Naver/i },
    { id: 'orbit', label: 'Orbit', find: /Orbit/i },
    { id: 'leword', label: 'LEWORD', find: /LEWORD/i },
    { id: 'ldb', label: 'LDB 워커', find: /LDB/i },
]);
const LECTURE = { id: 'lecture', label: '강의 자료' };
const GENERAL = { id: 'general', label: '안내' };
const KINDS = [...PRODUCTS, LECTURE, GENERAL];

/** 'Better Life Naver v2.11.449 — 두 문단의 …' -> the part before the dash and the part after it. */
function halves(title) {
    const text = String(title ?? '').trim();
    const at = text.indexOf(' — ');
    return at > 0 ? [text.slice(0, at), text.slice(at + 3).trim()] : [text, ''];
}

/** `{ id, label, version, title }`: the program is named in front of the dash, so only that part decides. */
export function describeNotice(title) {
    const [head, tail] = halves(title);
    const product = PRODUCTS.find((entry) => entry.find.test(head));
    if (product) return { id: product.id, label: product.label, version: /v(\d+(?:\.\d+)+)/.exec(head)?.[1] ?? '', title: tail || head };
    const kind = /강의|실습/.test(head) ? LECTURE : GENERAL;
    return { ...kind, version: '', title: String(title ?? '').trim() };
}

/** The filter buttons: `[{ id, label, count }]`, only kinds that have a notice. */
export function noticeKinds(rows) {
    const counts = new Map();
    for (const row of rows) { const { id } = describeNotice(row.title); counts.set(id, (counts.get(id) ?? 0) + 1); }
    return KINDS.filter((kind) => counts.has(kind.id)).map(({ id, label }) => ({ id, label, count: counts.get(id) }));
}

/** The newest version of every program: `[{ id, label, version, row }]`. Rows come newest first. */
export function latestVersions(rows) {
    return PRODUCTS.map(({ id, label }) => {
        const row = rows.find((one) => { const about = describeNotice(one.title); return about.id === id && about.version; });
        return row ? { id, label, version: describeNotice(row.title).version, row } : null;
    }).filter(Boolean);
}
