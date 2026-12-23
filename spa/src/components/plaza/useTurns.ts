import { useEffect, useRef, useState } from 'react';
import { useOnScreen, useReducedMotion } from '../motion/useMotionHooks';

/**
 * Which of `count` scenes is on. It moves on by itself while the stage is on screen and nobody holds it;
 * the first choice by hand stops that for good.
 */
export function useTurns(count: number, everyMs: number) {
    const [index, setIndex] = useState(0);
    const [taken, setTaken] = useState(false);
    const [held, setHeld] = useState(false);
    const rootRef = useRef<HTMLElement>(null);
    const onScreen = useOnScreen(rootRef);
    const reduced = useReducedMotion();
    const auto = count > 1 && !taken && !held && onScreen && !reduced;

    useEffect(() => {
        if (!auto) return undefined;
        const timer = window.setTimeout(() => {
            if (document.visibilityState === 'visible') setIndex((now) => (now + 1) % count);
        }, everyMs);
        return () => window.clearTimeout(timer);
    }, [auto, count, everyMs, index]);

    const choose = (next: number) => { setTaken(true); setIndex((next + count) % count); };
    const hold = {
        onPointerEnter: () => setHeld(true), onPointerLeave: () => setHeld(false),
        onFocus: () => setHeld(true), onBlur: () => setHeld(false),
    };
    return { index: count > 0 ? index % count : 0, choose, hold, rootRef };
}
