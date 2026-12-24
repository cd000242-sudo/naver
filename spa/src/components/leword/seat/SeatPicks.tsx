import { useMemo, useState } from 'react';
import { inSeatView, seatRank, type SeatMap } from '../../../lib/seatNow.mjs';
import { naverSearchUrl } from '../preemptionMeta';
import SeatLine from './SeatLine';
import './seat.css';

type Row = { keyword: string; searchVolume: number; documentCount: number };
type Topic = { topic: string; rows: readonly Row[] };
const STEP = 10;
const figure = (value: number) => value.toLocaleString('ko-KR');

/** The recommended searches whose first page already carries posts of this week, best proof first. `open` = the rows this reader may see. */
export default function SeatPicks({ topics, open, seats, active, onAnalyze }: {
    topics: readonly Topic[]; open: readonly Topic[]; seats: SeatMap; active: string | null; onAnalyze?: (keyword: string) => void;
}) {
    const [only, setOnly] = useState(false);
    const [shown, setShown] = useState(STEP);
    const proven = (list: readonly Topic[]) => list.filter(({ topic }) => !only || topic === active)
        .flatMap(({ topic, rows }) => rows.filter((row) => inSeatView(seats.get(row.keyword), 'now')).map((row) => ({ ...row, topic })));
    const rows = useMemo(() => proven(open).sort((a, b) => seatRank(seats.get(a.keyword)) - seatRank(seats.get(b.keyword)) || b.searchVolume - a.searchVolume),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [open, seats, only, active]);
    const total = proven(topics).length;
    if (!seats.size || (!total && !only)) return null;
    const pick = (value: boolean) => { setOnly(value); setShown(STEP); };
    return (
        <section className="sn-picks" aria-labelledby="sn-picks-title">
            <div className="sn-picks-head">
                <h3 id="sn-picks-title">지금 쓰면 되는 말 <b>{figure(total)}</b></h3>
                <p>네이버 첫 화면을 직접 열어, 이번 주에 쓴 글이 올라가 있는 말만 모았습니다. 순위를 보장하지는 않습니다.</p>
                {active && <div className="sn-switch" role="group" aria-label="분야 범위">
                    <button type="button" aria-pressed={!only} onClick={() => pick(false)}>전체 분야</button>
                    <button type="button" aria-pressed={only} onClick={() => pick(true)}>{active}만</button>
                </div>}
            </div>
            <ol className="sn-list">
                {rows.slice(0, shown).map((row) => (
                    <li key={`${row.topic}|${row.keyword}`}>
                        <div className="sn-word">
                            <a href={naverSearchUrl(row.keyword)} target="_blank" rel="noreferrer">{row.keyword}</a>
                            <small>{row.topic}</small>
                        </div>
                        <SeatLine seat={seats.get(row.keyword)} />
                        <p className="sn-figures"><span>월 검색 <b>{figure(row.searchVolume)}</b></span><span>쌓인 글 <b>{figure(row.documentCount)}</b></span></p>
                        {onAnalyze && <button type="button" className="sn-go" onClick={() => onAnalyze(row.keyword)}>분석</button>}
                    </li>
                ))}
            </ol>
            {!rows.length && total === 0 && <p className="sn-empty">이 분야에는 이번 주에 쓴 글이 첫 화면에 오른 말이 아직 없습니다. 전체 분야에서 골라 보세요.</p>}
            {rows.length > shown && <button type="button" className="sn-more" onClick={() => setShown((value) => value + STEP)}>더 보기 — 남은 {figure(rows.length - shown)}개</button>}
            {total > rows.length && <p className="sn-empty">로그인하면 {figure(total - rows.length)}개가 더 보입니다.</p>}
        </section>
    );
}
