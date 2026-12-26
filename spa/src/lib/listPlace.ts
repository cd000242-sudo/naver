import { useCallback, useEffect, useState } from 'react';
import { useNavigationType } from 'react-router-dom';
import { LIST_STEP } from './boardArchive.mjs';

type Place = { y: number; shown: number; kind: string };
/** Where the reader left each list, for this visit only. */
const places = new Map<string, Place>();

/**
 * How far a list is opened and which program is chosen. Coming back from a post with the browser's back button puts the
 * reader where they were; every other way in starts at the top.
 */
export function useListPlace(board: string, page: number) {
    const back = useNavigationType() === 'POP';
    const [kept] = useState(() => (back ? places.get(board) ?? null : null));
    const [shown, setShown] = useState(kept?.shown ?? LIST_STEP * page);
    const [kind, setKind] = useState(kept?.kind ?? '');
    useEffect(() => {
        if (!kept) return undefined;
        // ScrollToTop goes up in the next frame; this one runs right after it.
        let second = 0;
        const first = requestAnimationFrame(() => { second = requestAnimationFrame(() => window.scrollTo(0, kept.y)); });
        return () => { cancelAnimationFrame(first); cancelAnimationFrame(second); };
    }, [kept]);
    const keepPlace = useCallback(() => { places.set(board, { y: window.scrollY, shown, kind }); }, [board, shown, kind]);
    const more = useCallback(() => setShown((value) => value + LIST_STEP), []);
    const chooseKind = useCallback((next: string) => { setKind(next); setShown(LIST_STEP); }, []);
    return { shown, more, kind, chooseKind, keepPlace };
}
