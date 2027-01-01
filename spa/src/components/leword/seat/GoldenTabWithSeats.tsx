import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import GoldenGaps from './GoldenGaps';
import './golden-gaps.css';
import { loadKeywordEnrich, type KeywordEnrich } from '../../../lib/keywordEnrich.mjs';
import { loadSeats, type SeatMap, type SeatView } from '../../../lib/seatNow.mjs';
import GoldenTab from '../GoldenTab';
import './seat.css';

/** Reads what is joined to the golden board (search trend, first-page seats) and hands it over: state added inside GoldenTab would shift the hook order its screen tests rely on. */
export default function GoldenTabWithSeats({ member, login, children, ...props }: { member: boolean; login: () => void; children: React.ReactNode; onAnalyze: (keyword: string) => void; onPlan?: (keyword: string) => void }) {
    const [params, setParams] = useSearchParams();
    const gap = params.get('view') === 'gaps';
    const topic = (params.get('gapTopic') || '').slice(0,40);
    function setTopic(value:string) {
        const next=new URLSearchParams(params);
        if(value) next.set('gapTopic',value);
        else next.delete('gapTopic');
        setParams(next,{replace:true,preventScrollReset:true});
    }
    function select(active: boolean) {
        const next = new URLSearchParams(params);
        if (active) next.set('view','gaps');
        else {
            next.delete('view');
            next.delete('gapTopic');
        }
        setParams(next,{preventScrollReset:true});
        if (active && !member) login();
    }
    const [enrich, setEnrich] = useState<Map<string, KeywordEnrich>>(() => new Map());
    const [seats, setSeats] = useState<SeatMap>(() => new Map());
    const [seatPick, setSeatPick] = useState<SeatView | null>(null);
    useEffect(() => {
        let alive = true;
        void loadKeywordEnrich().then((map) => { if (alive) setEnrich(map); });
        if (!gap) void loadSeats().then((map) => { if (alive) setSeats(map); });
        return () => { alive = false; };
    }, [gap]);
    return <>
        <div className="gg-tabs" role="group" aria-label="리더남 전용 황금키워드">
            <button type="button" aria-pressed={!gap} onClick={()=>select(false)}>기본 황금</button>
            <button type="button" aria-pressed={gap} onClick={()=>select(true)}>빈자리 실시간 황금</button>
        </div>
        {!gap && children}
        {gap ? member ? <GoldenGaps {...props} enrich={enrich} topic={topic} setTopic={setTopic} /> :
            <div className="gg-empty">실시간 빈자리 분석은 회원 전용입니다. <button type="button" onClick={login}>로그인</button></div>
            : <GoldenTab {...props} enrich={enrich} seats={seats} seatPick={seatPick} onSeatPick={setSeatPick} />}
    </>;
}
