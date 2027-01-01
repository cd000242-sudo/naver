import { useEffect, useMemo, useState } from 'react';
import { createGoldenSession } from '../../../lib/goldenSpeed.mjs';
import { tomorrowNotes } from '../../../lib/tomorrowNotes';
import { useSearchParams } from 'react-router-dom';
import GoldenGaps from './GoldenGaps';
import TomorrowTab from './TomorrowTab';
import './golden-gaps.css';
import { loadKeywordEnrich, type KeywordEnrich } from '../../../lib/keywordEnrich.mjs';
import { loadSeats, type SeatMap, type SeatView } from '../../../lib/seatNow.mjs';
import GoldenTab from '../GoldenTab';
import './seat.css';

/** Reads what is joined to the golden board (search trend, first-page seats) and hands it over: state added inside GoldenTab would shift the hook order its screen tests rely on. */
export default function GoldenTabWithSeats({ member, bucket=0, login, children, ...props }: { member: boolean; bucket?:number; login: () => void; children: React.ReactNode; onAnalyze: (keyword: string) => void; onPlan?: (keyword: string) => void }) {
    const [params, setParams] = useSearchParams();
    const gap = params.get('view') === 'gaps';
    const tomorrow = params.get('view') === 'tomorrow';
    const basic = !gap && !tomorrow;
    // LewordPage keys this parent by the signed-in user. Discard on logout.
    const session = useMemo(()=>member ? createGoldenSession(fetch,Date.now,tomorrowNotes) : null,[member]);
    const warm = (view:'gaps'|'tomorrow')=>{ if(session) void session.warm(view); };
    useEffect(()=>{
        if(!session || document.hidden || (navigator as Navigator & {connection?:{saveData?:boolean}}).connection?.saveData)return;
        const id=window.setTimeout(()=>{
            if(document.hidden)return;
            if(!gap)void session.warm('gaps');
            if(!tomorrow)void session.warm('tomorrow');
        },basic?400:1200);
        return ()=>clearTimeout(id);
    },[session,basic,gap,tomorrow]);
    const topic = (params.get('gapTopic') || '').slice(0,40);
    function setTopic(value:string) {
        const next=new URLSearchParams(params);
        if(value) next.set('gapTopic',value);
        else next.delete('gapTopic');
        setParams(next,{replace:true,preventScrollReset:true});
    }
    function select(view: 'gaps'|'tomorrow'|'') {
        const next = new URLSearchParams(params);
        if(view)next.set('view',view);else next.delete('view');
        if(view!=='gaps')next.delete('gapTopic');
        setParams(next,{preventScrollReset:true});
        if (view && !member) login();
    }
    const [enrich, setEnrich] = useState<Map<string, KeywordEnrich>>(() => new Map());
    const [seats, setSeats] = useState<SeatMap>(() => new Map());
    const [seatPick, setSeatPick] = useState<SeatView | null>(null);
    useEffect(() => {
        let alive = true;
        if (basic) void loadKeywordEnrich().then((map) => { if (alive) setEnrich(map); });
        if (basic) void loadSeats().then((map) => { if (alive) setSeats(map); });
        return () => { alive = false; };
    }, [basic,tomorrow]);
    return <>
        <div className="gg-tabs" role="group" aria-label="리더남 전용 황금키워드">
            <button type="button" aria-pressed={basic} onClick={()=>select('')}>기본 황금</button>
            <button type="button" aria-pressed={gap} onPointerEnter={()=>warm('gaps')} onFocus={()=>warm('gaps')} onClick={()=>select('gaps')}>빈자리 실시간 황금</button>
            <button type="button" aria-pressed={tomorrow} onPointerEnter={()=>warm('tomorrow')} onFocus={()=>warm('tomorrow')} onClick={()=>select('tomorrow')}>내일 유입 선점</button>
        </div>
        {basic && children}
        {!basic ? session ? tomorrow ? <TomorrowTab session={session} bucket={bucket}/> : <GoldenGaps key={topic} session={session} bucket={bucket} topic={topic} setTopic={setTopic} /> :
            <div className="gg-empty">{tomorrow?'내일 유입 선점':'실시간 빈자리 분석'}은 회원 전용입니다. <button type="button" onClick={login}>로그인</button></div>
            : <GoldenTab {...props} enrich={enrich} seats={seats} seatPick={seatPick} onSeatPick={setSeatPick} />}
    </>;
}
