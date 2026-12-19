import type {SoloIdea} from './soloEpisode';

export type Clip={title:string;url:string;image:string};
export type Summary={url:string;scenes:string[]};
const names=['영수','영호','영식','영철','광수','상철','영숙','정숙','순자','영자','옥순','현숙'];
export const soloNames=names;
const name='('+names.join('|')+')';
const pattern=(s:string)=>new RegExp('^'+s.replace(/#/g,name)+'$');
const choice=pattern('# → # (선택|대화 신청)');
const after=pattern('# 선택 뒤 #의 실망과 #의 불편함');
const pair=pattern('#·# (이동 중 공통점 발견|슈퍼 데이트|첫 1:1 데이트|첫 데이트|랜덤 데이트|데이트)');
const praise=pattern('#의 칭찬에 굳어진 #의 표정');

export function checkedSummary(raw:unknown):Summary|undefined{
    if(!raw||typeof raw!=='object')return;
    const {url,scenes}=raw as Partial<Summary>;
    if(typeof url!=='string'||!/^https:\/\/programs\.sbs\.co\.kr\/plus\/iamsolo\/vod\/69610\/\d{11}$/.test(url)||!Array.isArray(scenes))return;
    const checked=scenes.slice(0,16).filter(s=>typeof s==='string'&&s.length<=52&&
        [choice,after,pair,praise].some(r=>r.test(s))&&new Set(peopleIn(s)).size>1);
    if(checked.length)return {url,scenes:[...new Set(checked)]};
}
function peopleIn(title:string){
    return names.filter(n=>new RegExp('(?:^|[^가-힣]|기)'+n+'(?=$|[^가-힣]|이|가|의|을|를|와|과|은|는|도|에|한테|랑|씨|님)').test(title))
        .sort((a,b)=>title.indexOf(a)-title.indexOf(b));
}

function choiceAndReaction(facts:string[],season:number){
    for(const s of facts){
        const m=choice.exec(s);
        if(!m||m[3]!=='선택'||m[1]===m[2])continue;
        const [,who,pick]=m;
        const response=facts.map(f=>after.exec(f)).find(r=>r&&r[1]===who&&r[3]===pick&&r[2]!==pick&&r[2]!==who);
        if(!response)continue;
        const other=response[2];
        const before=who+'의 선택은 '+pick+' 쪽이었습니다.';
        const turn=other+' 쪽에서는 실망을, '+pick+' 쪽에서는 불편함을 드러냈습니다.';
        return {
            title:who+'의 선택은 한 명이었는데… '+season+'기 '+other+'·'+pick+'의 반응이 갈린 순간',
            reason:'한 명을 고른 장면을 두 사람의 서로 다른 반응과 연결합니다. 누가 선택받았는지 아는 독자도 두 번째 반응을 돌아볼 수 있습니다.',
            lead:before+' '+turn,
            hook:{before,turn,question:who+'의 선택 뒤 누가 실망했고 누가 불편해했을까?',payoff:turn,
                discussion:'선택한 사람과 그 선택을 지켜본 사람 중 누구의 입장에서 다시 보고 싶으세요?',
                avoid:'두 사람의 반응을 다툼으로 확대하지 말고, 방송에 없는 말과 속마음을 덧붙이지 마세요.',
                alternative:season+'기 '+who+'의 선택 뒤, '+other+'의 실망과 '+pick+'의 불편함은 어떻게 달랐을까?'},
            steps:[before+' 이 장면부터 보여 준다.',other+'의 반응을 공식 영상에서 확인하고 발언과 자막을 구분한다.',
                pick+'의 반응을 이어 쓰되 그 이유는 직접 밝힌 범위에서만 설명한다.']
        };
    }
}

// A clip title alone cannot establish dialogue, reactions, or the order of events.
export function fromClip(clip:Clip,season:number,episode:number,summary?:Summary):SoloIdea{
    const people=peopleIn(clip.title);
    const scene=clip.title.match(/최종\s*선택|첫인상\s*선택|슈퍼\s*데이트|데이트|자기\s*소개|인터뷰|선택|등장|대화|편지|고백|질문|속마음|눈물|첫인상|식사|산책/)?.[0]||'';
    const facts=(summary?.scenes??[]).filter(f=>{
        const cast=peopleIn(f);
        if(cast.length<2||!cast.every(n=>people.includes(n))||/[?？]|일까|고를까|번복/.test(clip.title))return false;
        if(f.includes('선택'))return !!scene?.includes('선택')&&!/최종|다른/.test(clip.title);
        if(f.includes('대화 신청'))return scene==='대화';
        if(f.includes('공통점'))return /이동|공통점|차 안/.test(clip.title);
        if(f.includes('칭찬'))return /칭찬|극찬/.test(clip.title);
        return f.includes('데이트')&&!!scene?.includes('데이트');
    });
    const matched=choiceAndReaction(facts,season);
    const focus=people.join('·')||episode+'회';
    const topic=scene||'방송 장면';
    const subject='나는 솔로 '+season+'기 '+focus;
    return {
        id:clip.url.slice(-11),focus:focus+' · '+topic,terms:scene?[...people,scene]:people,
        title:subject+' · '+(facts[0]||topic),
        seo:'나는솔로 '+season+'기 '+episode+'회 '+people.join(' ')+' '+topic+' 방송 순서',
        thumb:focus+' '+topic,
        reason:facts.length?'회차 소개에서 같은 인물이 나오는 대목을 찾았습니다. 클립과 같은 장면인지 확인하세요.':
            '공식 클립 제목만으로는 장면의 전후 관계를 알 수 없습니다.',
        lead:'발언과 행동의 순서를 확인한 뒤 첫 문단을 작성하세요.',
        steps:['본방에서 누가 먼저 무엇을 말하거나 했는지 확인한다.',
            '그 뒤 실제로 달라진 행동이나 직접 밝힌 반응을 찾는다. 확인하지 못하면 제목에 넣지 않는다.',
            '독자가 가질 질문을 하나 고르고 첫 두 문장에 구체적으로 답할 수 있을 때만 제목을 제안한다.'],
        shots:[{image:clip.image,url:clip.url,credit:'SBS Plus · 공식 클립',caption:'공식 표지 「'+clip.title+'」. 원본에서 인물과 장면을 대조한 뒤 사용하세요.'}],
        source:clip.url,facts,...matched,
    };
}
