// Reads the open boards (공지사항 / 최근 소식) the way a visitor does and returns their posts, newest first.
// Every failure is soft: what cannot be read now is taken from the copy that is already published.
import { parseRichBody } from '../src/lib/communityRich.mjs';
import { PUBLIC_BOARDS, publicPostPath } from '../src/lib/publicPosts.mjs';

export const EDGE = 'https://leaderspro-edge.leword.workers.dev';
const MAX_PAGES = 20;
const AT_ONCE = 6;
const ONE_MS = 15_000;

/** Fields of a post that go public; anything else the server may send stays out of the published files. */
const KEEP = ['id', 'board', 'title', 'excerpt', 'body', 'format', 'nickname', 'isOperator', 'createdAt', 'updatedAt', 'notice', 'badge', 'noticeDate', 'attachments', 'commentable', 'likable'];

export async function inBatches(list, work, size = AT_ONCE) {
    const out = new Array(list.length);
    let next = 0;
    const lane = async () => { while (next < list.length) { const at = next++; out[at] = await work(list[at], at); } };
    await Promise.all(Array.from({ length: Math.min(size, list.length) }, lane));
    return out;
}

export function edgeReader({ fetchImpl = fetch, base = EDGE, timeoutMs = ONE_MS, stopAt = Infinity } = {}) {
    const read = async (url, init) => {
        const left = Math.min(timeoutMs, stopAt - Date.now());
        if (left <= 0) throw new Error('out of time');
        const reply = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(left) });
        if (!reply.ok) throw new Error(`HTTP ${reply.status}`);
        return reply.json();
    };
    const twice = async (work) => { try { return await work(); } catch { return work(); } };
    return {
        ask: (payload) => twice(() => read(base, { method: 'POST', headers: { 'content-type': 'text/plain;charset=utf-8' }, body: JSON.stringify(payload) })),
        picture: (postId, imageId) => twice(() => read(`${base}/?${new URLSearchParams({ action: 'community-post-image', postId, imageId })}`)),
    };
}

/** One post as it is published, or null when it is not an open, readable post. */
export function publicPost(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const post = Object.fromEntries(KEEP.filter((key) => raw[key] !== undefined && raw[key] !== null).map((key) => [key, raw[key]]));
    // An old server files a notice under `news`; a notice belongs to the notice board (same rule as normalizePost).
    if (raw.notice === true || String(raw.id ?? '').startsWith('nt_')) post.board = 'notice';
    if (!publicPostPath({ ...raw, board: post.board }) || !String(post.title ?? '').trim() || !String(post.body ?? '').trim()) return null;
    if (!Number.isFinite(Date.parse(post.createdAt))) return null;
    const rich = post.format === 'rich' ? parseRichBody(post.body) : { ok: false };
    if (post.format === 'rich' && !rich.ok) return null;
    post.imageIds = rich.ok ? rich.blocks.filter((block) => block.t === 'img').map((block) => block.id) : [];
    return post;
}

async function boardIds(ask, board) {
    const ids = [];
    for (let page = 1, last = 1; page <= last && page <= MAX_PAGES; page += 1) {
        const feed = await ask({ action: 'community-feed', board, page });
        if (feed?.ok !== true || !Array.isArray(feed.posts)) throw new Error(`${board} list: ${feed?.code ?? 'unexpected answer'}`);
        last = Number(feed.totalPages) || 1;
        ids.push(...[...(feed.pinned ?? []), ...feed.posts].map((row) => row?.id));
    }
    return ids;
}

/**
 * `{ posts, notes }`. `previous` = the posts already published. A post the server no longer lists disappears; a post
 * that is listed but cannot be read keeps its published copy; a board whose list fails keeps all of its posts.
 */
export async function collectPosts({ ask, previous = [] }) {
    const known = new Map(previous.map((post) => [post.id, post]));
    const notes = [];
    const wanted = [];
    const kept = [];
    for (const board of PUBLIC_BOARDS) {
        try {
            wanted.push(...await boardIds(ask, board));
        } catch (error) {
            notes.push(`${board}: ${error.message}`);
            kept.push(...previous.filter((post) => post.board === board));
        }
    }
    const ids = [...new Set(wanted.filter((id) => typeof id === 'string' && id))];
    const read = await inBatches(ids, async (id) => {
        try {
            const reply = await ask({ action: 'community-post', postId: id, id });
            if (reply?.ok === true) return publicPost(reply.post);
            throw new Error(reply?.code ?? 'unexpected answer');
        } catch (error) {
            notes.push(`${id}: ${error.message}`);
            return known.get(id) ?? null;
        }
    });
    const all = new Map([...kept, ...read.filter(Boolean)].map((post) => [post.id, post]));
    const posts = [...all.values()].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || a.id.localeCompare(b.id));
    return { posts, notes };
}
