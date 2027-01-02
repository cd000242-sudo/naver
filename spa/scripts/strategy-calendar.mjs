import { normalizeUpcoming } from '../src/lib/upcomingTopicsModel.mjs';
import { strategyWindow, cleanStrategyUrl } from '../src/lib/dailyStrategy.mjs';

export function calendar(input,now){
    const board=normalizeUpcoming(input);
    const age=now-Date.parse(board?.generatedAt);
    if(!board||!(age>=0&&age<48*3600000))return [];
    return board.cards.flatMap(c=>{
        const starts=Date.parse(c.startsAt);
        if(c.dateOnly||!strategyWindow(starts,now))return [];
        return c.watch.flatMap(w=>{
            const sourceUrl=cleanStrategyUrl(w.url);
            if(!sourceUrl||!(c.title+' '+w.quote).includes(w.name)||/[<>]/.test(w.name+c.title+w.signal))return [];
            return [{keyword:w.name,category:c.kind==='sports'?'스포츠':'방송·연예',starts,sourceUrl,
                reason:c.title+' · '+w.signal,searchVolume:w.searchVolume,documentCount:w.documentCount,
                measuredAt:board.generatedAt,related:w.suggestions, cadence:'시작 전에는 일정과 배경을, 종료 후에는 확인된 결과를 업데이트하세요.'}];
        });
    });
}
