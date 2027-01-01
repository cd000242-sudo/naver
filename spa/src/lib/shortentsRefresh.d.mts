export function publicationStamp(item: {
    builtAt: string | null;
    latest: { publishTime: string | null } | null;
}): string | null;
export function snapshotLabel(iso?: string | null): string;
export function displayOpen(stale: boolean, liveOpen: boolean, archiveOpen: boolean): boolean;
export function watchShortents<T extends { builtAt: string | null }>(options: {
    load: (fetcher: typeof fetch) => Promise<T>;
    receive: (item: T) => void;
    clock: (time: number) => void;
}): () => void;
