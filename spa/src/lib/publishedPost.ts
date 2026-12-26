/**
 * The text and pictures of an open post before the server has answered. Published posts are plain files
 * (/data/posts/<id>.json, a few KB); a post newer than the last publication comes from the edge copy, which needs no
 * login. A finger or a mouse on a title already starts the read, so the post is usually here when it opens.
 */
import { useEffect, useMemo, useState } from 'react';
import { isReadingBoard } from './boardArchive.mjs';
import { normalizePost, type PostItem } from './communityData';
import { askRoutes, edgeRoute } from './communityTransport';
import { getPublished } from './publishedFile';
import { embeddedPictures, readEmbeddedPost, type PublishedPicture } from './publicPosts.mjs';
import { isPublishedRow, loadArchive, noteNearRows } from './useBoardArchive';

type Raw = Record<string, unknown>;
const ID = /^[A-Za-z0-9_-]{1,80}$/;
const KEEP = 40;
const here = new Map<string, Raw>();
const asking = new Map<string, Promise<Raw | null>>();

function keep(id: string, raw: Raw): Raw {
    here.set(id, raw);
    noteNearRows(raw.near);
    if (here.size > KEEP) here.delete(here.keys().next().value as string);
    return raw;
}

/** The build draws the page of a post from the post itself (src/prerender.tsx). */
export const seedPublished = (raw: Raw & { id: string }): void => { keep(raw.id, raw); };

/** Already in memory or in the page itself; null otherwise. */
export function peekPublished(id: string): Raw | null {
    const kept = here.get(id);
    if (kept) return kept;
    const embedded = readEmbeddedPost(id);
    return embedded ? keep(id, embedded) : null;
}

async function fromFile(id: string): Promise<Raw | null> {
    const raw = await getPublished(`/data/posts/${id}.json`) as Raw | null;
    return raw && raw.id === id ? raw : null;
}

async function fromEdge(id: string): Promise<Raw | null> {
    const { payload } = await askRoutes([edgeRoute({ action: 'community-post', id })]);
    const post = payload?.ok === true ? payload.post : null;
    return post && typeof post === 'object' && (post as Raw).id === id ? post as Raw : null;
}

/** Never throws; null = nothing published under this id. A failed read is not remembered. */
export function loadPublished(id: string): Promise<Raw | null> {
    const kept = ID.test(id) ? peekPublished(id) : null;
    if (kept || !ID.test(id)) return Promise.resolve(kept);
    const running = asking.get(id);
    if (running) return running;
    const job = loadArchive()
        .then(async () => (isPublishedRow(id) ? await fromFile(id) : null) ?? fromEdge(id))
        .then((raw) => (raw ? keep(id, raw) : null))
        .finally(() => { asking.delete(id); });
    asking.set(id, job);
    return job;
}

/** The reader is about to open this post (pointer or finger on its row): fetch it now. */
export function warmPost(post: { id: string; board: string }): void {
    if (isReadingBoard(post.board)) void loadPublished(post.id);
}

export type PublishedCopy = { post: PostItem | null; pictures: Record<string, PublishedPicture>; near: Raw[] };
const NOTHING: PublishedCopy = { post: null, pictures: {}, near: [] };

/** The published copy of the post on screen, as soon as it is known. `enabled` is false on members-only boards. */
export function usePublishedPost(id: string, enabled = true): PublishedCopy {
    const [raw, setRaw] = useState<Raw | null>(() => (enabled ? peekPublished(id) : null));
    useEffect(() => {
        if (!enabled) return undefined;
        let alive = true;
        void loadPublished(id).then((found) => { if (alive && found) setRaw(found); });
        return () => { alive = false; };
    }, [id, enabled]);
    return useMemo(() => {
        if (!enabled || !raw || raw.id !== id) return NOTHING;
        const near = Array.isArray(raw.near) ? raw.near.filter((one): one is Raw => Boolean(one) && typeof one === 'object') : [];
        return { post: normalizePost(raw), pictures: embeddedPictures(raw), near };
    }, [raw, id, enabled]);
}
