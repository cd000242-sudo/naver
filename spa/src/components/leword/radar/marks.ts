/** What the reader did with a place. Kept in this browser only. */
const KEY = 'leaderspro.radar.marks';
export type Mark = 'done' | 'dismissed';
export type Marks = Readonly<Record<string, Mark>>;

export function loadMarks(): Marks {
    try { const saved = JSON.parse(localStorage.getItem(KEY) || '{}'); return saved && typeof saved === 'object' ? saved : {}; } catch { return {}; }
}
export function withMark(marks: Marks, id: string, mark: Mark | null): Marks {
    const { [id]: _old, ...others } = marks;
    const next = mark ? { ...others, [id]: mark } : others;
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* the screen keeps it until it is closed */ }
    return next;
}
