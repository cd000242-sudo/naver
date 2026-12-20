import type {HomeAngle} from './homeAngle';
import type {LeaderInput} from './leaderScore';
import type {SoloPick} from './soloBoard';
import {examples} from './leaderExamples';

export type VisualHint={order:number;labels:string[]};
export type ReadingPlan={
    links:string[];lead:string;action:string;next:string;frames:string[];hints:string[];
    before:string;turn:string;discussion:string;ready:boolean;
};
export function leaderInput(a:HomeAngle,scene=false):LeaderInput{
    const reviewed=a.ready?examples[a.url]:undefined;
    return {id:a.url+'|'+a.title,now:a.now,ready:a.ready,body:!!a.paragraphs,
        proof:a.comparison.match==='same',related:a.comparison.match==='topic',rise:a.rise,
        verifiedDiscovery:a.ready&&a.turn!==a.before?true:undefined,question:a.ready&&a.discussion.endsWith('?')?true:undefined,
        practical:reviewed?.[1]?true:undefined,followup:reviewed?.[2]?true:undefined,visual:scene||undefined};
}
export function readerPlan(a:HomeAngle,other=false):ReadingPlan{
    const example=!other&&a.photo?.ai?[a.photo.ai.opening,'원문 사진 '+a.photo.ai.order+'에서 제목이 가리키는 부분과 주변 장면을 대조하세요.',a.discussion]:a.ready?examples[a.url]:undefined;
    const [lead,action,next]=example??[
        a.question+' '+(a.ready?a.payoff:'원문에서 답이 확인된 문장을 인용 출처와 함께 첫 단락에 넣으세요.'),
        a.payoff,'‘'+a.keyword+'’에서 지금 확인한 조건을 한 가지 바꾸면 답이 달라질까?',
    ];
    const details=(a.visualHints??[]).map(({order,labels})=>'사진 '+order+' 부근 · '+labels.join(' / '));
    const title=other?a.alternative:a.title;
    const frames=a.photo?.reviewed?[...a.photo.photos.map(p=>'원문 사진 '+p.order+' · '+p.heading+' — '+p.caption),
        '썸네일로 돌아가 답이 보이는 두 부분을 짚어 주세요. '+action]:[
        a.visual,
        a.ready?'전체 상황을 보여 주는 원본 한 컷 · '+a.before:'먼저 대상과 시점이 맞는 원본을 찾으세요.',
        details.length?details.join('  ·  ')+' 부근에서 제목의 단서를 실제로 확인하세요.':'차이를 보여 주는 부분을 원본과 대조하세요. '+a.turn,
        '독자도 비교할 수 있게 같은 구도로 보여 주세요. '+action,
        '첫 장면으로 돌아가 ‘'+title+'’의 답을 짚을 수 있는 마무리 컷',
    ];
    const compared=(other?a.alternativeComparison:a.comparison).reference?.url;
    return {lead,action,next,frames,links:(a.links??[]).filter(u=>u!==compared),hints:details,before:a.before,turn:a.turn,discussion:a.discussion,ready:a.ready};
}
export function soloPlan(item:SoloPick):ReadingPlan|null{
    const h=item.hook;
    if(!h)return null;
    const photos=item.shots.map(s=>s.caption);
    const action='같은 입장이라면 어떻게 답할지 생각한 뒤 앞뒤 대화와 인터뷰를 대조해 보세요.';
    return {lead:item.lead,action,links:[],next:'다음 회차에서 ‘'+item.focus+'’의 해석을 바꿀 말이나 행동이 새로 나올까?',
        frames:[photos[0]||item.focus,photos[1]||h.before,photos[2]||h.turn,'두 장면을 시간순으로 배치하고 질문을 붙이세요.','처음 표정을 다시 보여 주되 속마음을 단정하지 마세요.'],
        hints:[],before:h.before,turn:h.turn,discussion:h.discussion,ready:true};
}
export function soloInput(item:SoloPick):LeaderInput{
    // A reaction on a related post is not a measurement of a clip or scene.
    return {id:item.id,related:!!item.signals.proofs.length,ready:!!item.hook,
        verifiedDiscovery:item.hook?true:undefined,question:item.hook?.discussion?true:undefined,
        visual:item.shots.some(s=>s.url&&s.image)?true:undefined,followup:item.hook?true:undefined};
}
export const frameLabels=['썸네일','처음 보이는 모습','확대할 단서','내 상황과 비교','마무리'];
export function planText(p:ReadingPlan){
    return ['【리더남의 두 번째 이야기】',p.ready?'첫 문단 예시　'+p.lead:'원문 확인 전 구성안　'+p.lead,
        '독자가 해 볼 일　'+p.action,'후속 글 질문　'+p.next,
        '사진과 영상은 원본의 사용 범위를 확인하세요. 주변 문장의 단서는 사진을 열어 실제 장면과 대조하세요.',
        ...p.frames.map((f,i)=>frameLabels[i]+'　'+f),
        ...(p.links.length?['추가 확인용 원문 후보 · 같은 사실을 다루는지 각각 확인하고 무관한 자료는 빼세요.',...p.links]:[]),
        '주어진 예시는 참고만 하고 선택한 제목에 맞게 새로 쓰세요. 확인되지 않은 장면과 체험은 제외하세요.',
    ].join('\n');
}
