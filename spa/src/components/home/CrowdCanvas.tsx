import { useEffect, useRef, type RefObject } from 'react';
import { crowdSpots, type Spot } from '../../lib/crowdStage.mjs';
import { prefersReducedMotion } from '../motion/useMotionHooks';
import { drawCrowd, moveCrowd, nextScene, type Person } from './crowdDraw';

type Props = {
    /** People around the paper (already the figure printed on it). */
    count: number;
    /** Changes with the keyword, so every keyword gets its own arrangement. */
    seed: number;
    /** The sheet of paper lying on the stage; people keep off it. */
    paperRef: RefObject<HTMLElement>;
};

type Stage = { people: Person[]; step: number; paper: Spot; startedAt: number; frame: number; pointer: Spot | null };

/**
 * The crowd. It draws only while somebody walks or the pointer moves over it, so a finished scene costs nothing.
 * Decorative: the paper says the same in words.
 */
function CrowdCanvas({ count, seed, paperRef }: Props) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const stage = useRef<Stage>({ people: [], step: 18, paper: { x: 0, y: 0 }, startedAt: 0, frame: 0, pointer: null });
    const wanted = useRef({ count, seed });
    wanted.current = { count, seed };

    useEffect(() => {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (!canvas || !ctx) return undefined;
        const s = stage.current;
        const size = { width: 0, height: 0 };

        const paint = (now: number) => {
            s.frame = 0;
            const walking = moveCrowd(s.people, now - s.startedAt);
            if (!walking) s.people = s.people.filter((person) => !person.leaving);
            ctx.clearRect(0, 0, size.width, size.height);
            drawCrowd(ctx, s.people, s.step, s.paper, s.pointer);
            if (walking) wake();
        };
        const wake = () => { if (!s.frame) s.frame = window.requestAnimationFrame(paint); };

        const arrange = (instant: boolean) => {
            const box = canvas.getBoundingClientRect();
            const sheet = paperRef.current;
            if (!sheet || box.width < 40 || box.height < 40) return;
            const ratio = Math.min(2, window.devicePixelRatio || 1);
            if (Math.abs(size.width - box.width) > 0.5 || Math.abs(size.height - box.height) > 0.5) {
                size.width = box.width;
                size.height = box.height;
                canvas.width = Math.round(box.width * ratio);
                canvas.height = Math.round(box.height * ratio);
                ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
            }
            // offset* ignores the paper's entrance animation, so the crowd leaves the right amount of room.
            const paper = { x: sheet.offsetLeft + sheet.offsetWidth / 2, y: sheet.offsetTop + sheet.offsetHeight / 2 };
            const plan = crowdSpots(wanted.current.count, size, { ...paper, width: sheet.offsetWidth, height: sheet.offsetHeight }, wanted.current.seed);
            s.paper = paper;
            s.step = plan.step;
            s.people = nextScene(s.people, plan.spots, size, window.innerWidth > 960 ? 'left' : 'top', wanted.current.seed);
            s.startedAt = performance.now() - (instant || prefersReducedMotion() ? 60_000 : 0);
            wake();
        };
        const onPointer = (event: PointerEvent) => {
            const box = canvas.getBoundingClientRect();
            s.pointer = { x: event.clientX - box.left, y: event.clientY - box.top };
            wake();
        };
        const onLeave = () => { s.pointer = null; wake(); };
        const host = canvas.parentElement;
        const onArrange = () => arrange(false);
        canvas.addEventListener('crowd:arrange', onArrange);
        if (!prefersReducedMotion() && host) {
            host.addEventListener('pointermove', onPointer, { passive: true });
            host.addEventListener('pointerleave', onLeave);
        }
        let first = true;
        const watcher = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
            const box = canvas.getBoundingClientRect();
            const same = Math.abs(size.width - box.width) < 1 && Math.abs(size.height - box.height) < 1;
            if (!same) arrange(!first);
            first = false;
        });
        if (watcher) watcher.observe(canvas); else arrange(false);
        return () => {
            watcher?.disconnect();
            canvas.removeEventListener('crowd:arrange', onArrange);
            host?.removeEventListener('pointermove', onPointer);
            host?.removeEventListener('pointerleave', onLeave);
            window.cancelAnimationFrame(s.frame);
            s.frame = 0;
        };
    }, [paperRef]);

    const drawn = useRef(false);
    useEffect(() => {
        // The first scene is started by the size watcher; later keywords rearrange the same crowd.
        if (drawn.current) canvasRef.current?.dispatchEvent(new Event('crowd:arrange'));
        drawn.current = true;
    }, [count, seed]);

    return <canvas ref={canvasRef} className="cs-crowd" aria-hidden="true" />;
}

export default CrowdCanvas;
