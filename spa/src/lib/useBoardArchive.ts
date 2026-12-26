import { useEffect, useMemo, useState } from 'react';
import { ARCHIVE_ID, ARCHIVE_URL, readArchive, type ArchiveEntry, type ArchivePicture } from './boardArchive.mjs';
import { normalizePost, type PostItem } from './communityData';
import { getPublished } from './publishedFile';

/** The published list of the open boards: once in memory per visit, from the page itself or from its file. */
let known: ArchiveEntry[] | null = null;
let asking: Promise<ArchiveEntry[] | null> | null = null;

export function seedArchive(value: unknown): void {
    known = readArchive(value);
}

/** What is already here ('community' pages carry the list inside); null when it still has to be fetched. */
export function peekArchive(): ArchiveEntry[] | null {
    if (known) return known;
    try {
        const holder = document.getElementById(ARCHIVE_ID);
        if (holder?.textContent) known = readArchive(JSON.parse(holder.textContent));
    } catch {
        // No page around (a test) or a damaged copy: the file is asked for.
    }
    return known;
}

/** Never throws; null when the file cannot be had (the screens then live from the server's answer alone). */
export function loadArchive(): Promise<ArchiveEntry[] | null> {
    const here = peekArchive();
    if (here) return Promise.resolve(here);
    asking ??= getPublished(ARCHIVE_URL)
        .then((value) => { if (value) known = readArchive(value); return known; })
        .finally(() => { asking = null; });
    return asking;
}

/** Rows that came with a post ("what to read next"): known as published before the whole list is here. */
const beside = new Map<string, ArchiveEntry>();
export function noteNearRows(rows: unknown): void {
    for (const entry of readArchive({ posts: rows })) beside.set(entry.raw.id, entry);
}

const entryOf = (postId: string) => peekArchive()?.find((entry) => entry.raw.id === postId) ?? beside.get(postId);

export const publishedPicture = (postId: string): ArchivePicture | null => entryOf(postId)?.picture ?? null;

export const isPublishedRow = (postId: string): boolean => Boolean(entryOf(postId));

/** The published rows of one board as the screen draws them. 'none' = the file could not be had. */
export function useBoardArchive(board: string): { rows: PostItem[]; state: 'loading' | 'ready' | 'none' } {
    const [entries, setEntries] = useState<ArchiveEntry[] | null>(peekArchive);
    const [missing, setMissing] = useState(false);
    useEffect(() => {
        if (entries) return undefined;
        let alive = true;
        void loadArchive().then((found) => { if (!alive) return; if (found) setEntries(found); else setMissing(true); });
        return () => { alive = false; };
    }, [entries]);
    const rows = useMemo(
        () => (entries ?? []).filter((entry) => entry.raw.board === board).map((entry) => normalizePost(entry.raw)).filter((post): post is PostItem => post !== null),
        [entries, board],
    );
    return { rows, state: entries ? 'ready' : missing ? 'none' : 'loading' };
}
