import { useEffect, useState } from 'react';
import { displayOpen, watchShortents } from '../../lib/shortentsRefresh.mjs';

export function useShortentsSnapshot<T extends { builtAt: string | null }>(
    key: string,
    load: (fetcher?: typeof fetch) => Promise<T>,
    check: (iso: string | null, now: number) => { stale: boolean },
    published: (data: T) => string | null,
) {
    const [data, setData] = useState<T | null>(null);
    const [nowMs, setNowMs] = useState(() => Date.now());
    const [liveOpen, setLiveOpen] = useState(() => {
        try { return localStorage.getItem(key) !== '0'; } catch { return true; }
    });
    const [archive, setArchive] = useState<string | null>(null);
    useEffect(() => watchShortents<T>({ load, receive: setData, clock: setNowMs }), [load]);
    const stamp = data && published(data);
    const { stale } = check(stamp, nowMs);
    const open = displayOpen(stale, liveOpen, !!stamp && archive === stamp);
    const toggle = () => {
        if (stale) {
            setArchive(open ? null : stamp);
            return;
        }
        setLiveOpen(!open);
        try { localStorage.setItem(key, open ? '0' : '1'); } catch { /* 현재 탭에서는 유지 */ }
    };
    return { data, nowMs, open, toggle, stale, stamp };
}
