import { useState, type ReactNode } from 'react';
import './now.css';
import './picks.css';

const STEP = 5;
const ALL = '전체';

export interface PickGroup<T> { name: string; has: (item: T) => boolean }
interface Props<T> {
    id: string;
    title: string;
    lead: ReactNode;
    items: readonly T[];
    keyOf: (item: T) => string;
    groups: readonly PickGroup<T>[];
    groupLabel: string;
    /** Inside of a closed row. The row itself is the button. */
    renderRow: (item: T) => ReactNode;
    renderCard: (item: T) => ReactNode;
    /** The row starts with a picture. */
    pictured?: boolean;
    children?: ReactNode;
}

/** The shape shared by the "write this now" boards: the best five first, one of them open on the gold field, the rest on demand. */
export default function PickBoard<T>({ id, title, lead, items, keyOf, groups, groupLabel, renderRow, renderCard, pictured = false, children }: Props<T>) {
    const [group, setGroup] = useState(ALL);
    const [open, setOpen] = useState<string | null>(null);
    const [shown, setShown] = useState(STEP);
    const chips = [{ name: ALL, has: () => true }, ...groups].map((chip) => ({ ...chip, rows: items.filter(chip.has) })).filter(({ rows }) => rows.length > 0);
    const rows = chips.find(({ name }) => name === group)?.rows ?? [...items];
    const current = open ?? (rows[0] === undefined ? null : keyOf(rows[0]));
    const choose = (name: string) => { setGroup(name); setOpen(null); setShown(STEP); };
    return (
        <section className={`nw pb${pictured ? ' pb-pictured' : ''}`} aria-labelledby={id}>
            <header className="nw-head">
                <h1 id={id}>{title} <b>{items.length}</b></h1>
                <p>{lead}</p>
            </header>
            {children}
            {chips.length > 2 && (
                <div className="nw-chips" role="group" aria-label={groupLabel}>
                    {chips.map(({ name, rows: found }) => (
                        <button key={name} type="button" aria-pressed={group === name} onClick={() => choose(name)}>{name} <b>{found.length}</b></button>
                    ))}
                </div>
            )}
            <ol className="nw-list">
                {rows.slice(0, shown).map((item) => {
                    const key = keyOf(item);
                    return (
                        <li key={key} className={key === current ? 'is-open' : ''}>
                            {key === current ? renderCard(item)
                                : <button type="button" className="nw-row" aria-expanded="false" onClick={() => setOpen(key)}>{renderRow(item)}</button>}
                        </li>
                    );
                })}
            </ol>
            {rows.length > shown && (
                <div className="nw-more">
                    <button type="button" onClick={() => setShown(shown + STEP)}>{Math.min(STEP, rows.length - shown)}개 더 보기</button>
                    <button type="button" onClick={() => setShown(rows.length)}>{rows.length}개 모두 보기</button>
                </div>
            )}
        </section>
    );
}

export function RowFigure({ label, children }: { label: string; children: ReactNode }) {
    return <span className="nw-row-figure"><small>{label}</small>{children}</span>;
}

/** Everything that used to stand on this tab. Built only when it is opened, so the page stays short. */
export function DeepBoard({ label, children }: { label: string; children: ReactNode }) {
    const [seen, setSeen] = useState(false);
    return (
        <details className="nw-old" onToggle={(event) => { if (event.currentTarget.open) setSeen(true); }}>
            <summary>{label}</summary>
            {seen && children}
        </details>
    );
}
