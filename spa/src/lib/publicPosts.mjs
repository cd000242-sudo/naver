/**
 * Public addresses of the open boards (공지사항 / 최근 소식): /notice/<id> and /news/<id>. The build writes one real page
 * per post there (scripts/build-public-posts.mjs), so a search engine or a link card reads the post itself; the app
 * opens the same address. Other boards have no public address.
 */
export const PUBLIC_BOARDS = Object.freeze(['notice', 'news']);
export const EMBED_ID = 'public-post';

const ID = /^[A-Za-z0-9_-]{1,80}$/;

/** '/news/p_1' for a post of an open board, '' for everything else (private boards never get an address). */
export function publicPostPath(post) {
    if (!post || !PUBLIC_BOARDS.includes(post.board) || !ID.test(String(post.id ?? '')) || post.isPrivate || post.locked || post.hidden) return '';
    return `/${post.board}/${post.id}`;
}

/** The post the page was built with, when the page is really about `id`; null otherwise. Never throws. */
export function readEmbeddedPost(id, doc = globalThis.document) {
    try {
        const raw = JSON.parse(doc.getElementById(EMBED_ID).textContent);
        return raw && raw.id === id ? raw : null;
    } catch {
        return null;
    }
}

/** `{ <imageId>: { src, width, height } }` of the picture files that were published with the post; only our own picture folder counts. */
export function embeddedPictures(raw) {
    const pictures = {};
    for (const [id, value] of Object.entries(raw?.pictures ?? {})) {
        if (ID.test(id) && /^\/post-img\/[A-Za-z0-9_.-]+\.jpg$/.test(value?.src ?? '')) pictures[id] = { src: value.src, width: Number(value.width) || 0, height: Number(value.height) || 0 };
    }
    return pictures;
}
