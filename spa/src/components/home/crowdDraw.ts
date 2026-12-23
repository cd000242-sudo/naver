import { seeded, type Spot } from '../../lib/crowdStage.mjs';

/** One person seen from above: a round head over shoulders, turned toward the paper. */
export type Person = Spot & {
    fromX: number;
    fromY: number;
    toX: number;
    toY: number;
    /** When this person starts walking and how long it takes, in ms from the start of the scene. */
    delay: number;
    walk: number;
    coat: number;
    sway: number;
    /** Leaves the stage: drawn until the walk ends, then dropped. */
    leaving: boolean;
};

export const STAGE_INK = '#1d1605';
export const STAGE_GROUND = '#f5b40a';
/** Coats stay inside the site's own colours: dark gold, cream, the green of the buy button, ink. */
const COATS = ['#7d5a02', '#7d5a02', '#fff3cf', '#0f7d65', '#3b2d08'];

const ease = (t: number) => 1 - Math.pow(1 - t, 3);

export function drawPerson(ctx: CanvasRenderingContext2D, x: number, y: number, step: number, angle: number, coat: number) {
    const size = step * 0.42;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = 'rgba(29, 22, 5, 0.16)';
    ctx.beginPath();
    ctx.ellipse(size * 0.28, size * 0.4, size, size * 0.78, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.rotate(angle);
    ctx.fillStyle = COATS[coat % COATS.length];
    ctx.beginPath();
    ctx.ellipse(0, 0, size * 0.58, size, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = STAGE_INK;
    ctx.beginPath();
    ctx.arc(size * 0.12, 0, size * 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
}

/** The nearest way in from outside; people never come through the headline side (`closed`). */
function entrance(spot: Spot, width: number, height: number, closed: 'left' | 'top', random: () => number): Spot {
    const pad = 40;
    const doors = [
        { far: width - spot.x, x: width + pad, y: spot.y + (random() - 0.5) * 160 },
        { far: height - spot.y, x: spot.x + (random() - 0.5) * 160, y: height + pad },
        closed === 'left'
            ? { far: spot.y, x: spot.x + (random() - 0.5) * 160, y: -pad }
            : { far: spot.x, x: -pad, y: spot.y + (random() - 0.5) * 160 },
    ].sort((a, b) => a.far - b.far);
    return doors[random() < 0.78 ? 0 : 1];
}

/**
 * The next scene from the current one: people already here walk to their new places, missing people come in from the
 * edges and the surplus leaves.
 */
export function nextScene(current: Person[], spots: Spot[], area: { width: number; height: number }, closed: 'left' | 'top', seed: number): Person[] {
    const random = seeded(seed + 11);
    const here = current.filter((person) => !person.leaving);
    const staying = spots.map((spot, index): Person => {
        const old = here[index];
        const door = old ? old : entrance(spot, area.width, area.height, closed, random);
        return {
            x: door.x, y: door.y, fromX: door.x, fromY: door.y, toX: spot.x, toY: spot.y,
            delay: old ? random() * 160 : 120 + (index / Math.max(1, spots.length)) * 900 + random() * 260,
            walk: old ? 520 + random() * 260 : 760 + random() * 520,
            coat: old ? old.coat : Math.floor(random() * COATS.length),
            sway: old ? old.sway : random() * Math.PI * 2,
            leaving: false,
        };
    });
    const leaving = here.slice(spots.length).map((person): Person => {
        const door = entrance(person, area.width, area.height, closed, random);
        return { ...person, fromX: person.x, fromY: person.y, toX: door.x, toY: door.y, delay: random() * 260, walk: 620 + random() * 300, leaving: true };
    });
    return [...staying, ...leaving];
}

/** Moves everyone to `elapsed` ms; true while somebody is still walking. */
export function moveCrowd(people: Person[], elapsed: number): boolean {
    let walking = false;
    for (const person of people) {
        const t = Math.max(0, Math.min(1, (elapsed - person.delay) / person.walk));
        if (t < 1) walking = true;
        const done = ease(t);
        // A little side-to-side while walking, none on arrival.
        const bob = Math.sin(elapsed / 70 + person.sway) * 1.6 * (1 - t) * (t > 0 ? 1 : 0);
        person.x = person.fromX + (person.toX - person.fromX) * done + bob;
        person.y = person.fromY + (person.toY - person.fromY) * done + bob * 0.5;
    }
    return walking;
}

export function drawCrowd(ctx: CanvasRenderingContext2D, people: Person[], step: number, paper: Spot, pointer: Spot | null) {
    for (const person of people) {
        let { x, y } = person;
        if (pointer) {
            // People step aside for the pointer.
            const dx = x - pointer.x;
            const dy = y - pointer.y;
            const near = Math.hypot(dx, dy);
            const reach = step * 3.4;
            if (near < reach && near > 0.01) {
                const push = (1 - near / reach) * step * 1.5;
                x += (dx / near) * push;
                y += (dy / near) * push;
            }
        }
        drawPerson(ctx, x, y, step, Math.atan2(paper.y - y, paper.x - x), person.coat);
    }
}
