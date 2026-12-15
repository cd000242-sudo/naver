/**
 * One graph mark for every keyword on /leword (owner 2026-12-15: "some screens have a graph and some do not").
 *
 *  - The board data already carries a measured series  -> small line, click opens the large chart.
 *  - No measured series                                -> a [그래프] button in the same spot; the lookup runs only on
 *    click (DataLab 30 days through `keyword-trend`), never when the screen opens.
 *  - The lookup needs the visitor's API HUB key        -> the same "register your key" note as the analysis tab.
 *
 * Nothing is drawn without measured values: a keyword DataLab has no record for says so.
 * Do not put this inside a <button>, <a>, <p> or <summary>: it renders a button and, when opened, a dialog.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { fetchKeywordTrend } from '../../../lib/keywordApi';
import DemandChartModal, { pickChartSeries, type ChartRange, type DemandPoint } from '../DemandChartModal';
import { ErrorNote } from '../LewordShared';
import TrendSparkline from '../TrendSparkline';
import KeySetupNote from './KeySetupNote';

type Lookup =
    | { status: 'closed' }
    | { status: 'loading' }
    | { status: 'chart'; ranges: ChartRange[] }
    | { status: 'empty' }
    | { status: 'failed'; error: string; message?: string };

/** Looked-up series for this visit — a second click on the same keyword does not spend another lookup. */
const lookedUp = new Map<string, number[]>();

const measured = (series?: number[] | null) => (Array.isArray(series) ? series.filter((value) => Number.isFinite(value)) : []);

/**
 * The dialog is mounted on the console root, not inside the row: a table cell would pass it `white-space: nowrap`,
 * and a card that lifts on hover (transform) would become the containing block of the fixed backdrop.
 */
function onConsoleRoot(dialog: ReactNode): ReactNode {
    const root = typeof document === 'undefined' ? null : document.querySelector('.lw-app');
    return dialog && root ? createPortal(dialog, root) : dialog;
}

function LookupDialog({ keyword, state, onClose }: { keyword: string; state: Lookup; onClose: () => void }) {
    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
        document.addEventListener('keydown', onKeyDown);
        return () => document.removeEventListener('keydown', onKeyDown);
    }, [onClose]);
    return (
        <div className="lw-chart-backdrop" role="presentation" onClick={onClose}>
            <div className="lw-chart-modal" role="dialog" aria-modal="true" aria-label={`${keyword} 검색 추이 그래프`} onClick={(event) => event.stopPropagation()}>
                <header>
                    <div><h3>{keyword}</h3><p>네이버 데이터랩 최근 30일 검색 추이</p></div>
                    <button type="button" onClick={onClose} aria-label="닫기">✕</button>
                </header>
                {state.status === 'loading' && <p className="lw-note" role="status">그래프를 조회하는 중…</p>}
                {state.status === 'empty' && <p className="lw-note" role="status">이 검색어는 최근 30일 검색 추이 자료가 없습니다.</p>}
                {state.status === 'failed' && (state.error === 'needs-setup'
                    ? <KeySetupNote purpose="graph" />
                    : <ErrorNote error={state.error} message={state.message} />)}
            </div>
        </div>
    );
}

export default function KeywordGraph({ keyword, series, unit = 'day', monthly, label, monthlyVolume = null, asOf, height, onOpen }: {
    keyword: string;
    /** Measured relative series baked into the board data, oldest first. Absent -> the [그래프] button. */
    series?: number[] | null;
    unit?: 'day' | 'week';
    /** Measured monthly series, when the board carries one — offered as a second range in the large chart. */
    monthly?: DemandPoint[] | null;
    label?: string;
    monthlyVolume?: number | null;
    asOf?: string | null;
    height?: number;
    /** The parent already owns the large chart for this row — the small line only asks it to open. */
    onOpen?: () => void;
}) {
    const [lookup, setLookup] = useState<Lookup>({ status: 'closed' });
    const close = () => setLookup({ status: 'closed' });
    const baked = measured(series);

    const chart = onConsoleRoot(lookup.status === 'chart'
        ? <DemandChartModal keyword={keyword} ranges={lookup.ranges} asOf={asOf} onClose={close} />
        : lookup.status !== 'closed' ? <LookupDialog keyword={keyword} state={lookup} onClose={close} /> : null);

    if (baked.length >= 2) {
        const open = () => {
            if (onOpen) return onOpen();
            const picked = pickChartSeries(unit === 'week' ? { demandSeries: monthly, weekly: baked } : { demandSeries: monthly, trend: { series: baked } });
            if (picked) setLookup({ status: 'chart', ranges: picked.ranges });
        };
        return (
            <div className="lw-kwgraph" onClick={(event) => event.stopPropagation()}>
                <button type="button" className="lw-spark-open" onClick={open} aria-label={`${keyword} 수요 그래프 크게 보기`}>
                    <TrendSparkline series={baked} unit={unit} label={label} monthlyVolume={monthlyVolume} height={height} />
                </button>
                {chart}
            </div>
        );
    }

    const query = keyword.trim();
    const run = async () => {
        if (!query || lookup.status === 'loading') return;
        const known = lookedUp.get(query);
        const show = (values: number[]) => {
            const picked = pickChartSeries({ trend: { series: values } });
            setLookup(picked ? { status: 'chart', ranges: picked.ranges } : { status: 'empty' });
        };
        if (known) return show(known);
        setLookup({ status: 'loading' });
        const response = await fetchKeywordTrend(query);
        if (!response.ok) return setLookup({ status: 'failed', error: response.error || 'network', message: response.message });
        const values = measured(response.data?.trend?.series);
        if (values.length >= 2) lookedUp.set(query, values);
        show(values);
    };
    return (
        <span className="lw-kwgraph-slot" onClick={(event) => event.stopPropagation()}>
            <button type="button" className="lw-kwgraph-btn" onClick={() => void run()} disabled={!query} aria-label={`${keyword} 검색 추이 그래프 보기`}>그래프</button>
            {chart}
        </span>
    );
}
