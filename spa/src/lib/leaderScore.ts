/** Editorial checklist only. Placement and growth require independent public observations. */
export type LeaderChecks = Partial<Record<'verifiedDiscovery'|'question'|'visual'|'practical'|'followup',boolean>>;
export type LeaderInput = LeaderChecks & {
    id:string;
    now?:number;
    proof?:boolean;
    related?:boolean;
    rise?:{from:number;to:number;fromAt:number;toAt:number;label?:string}|null;
    ready?:boolean;
    body?:boolean;
};
type State='yes'|'no'|'unknown';
type Key='proof'|'rise'|keyof LeaderChecks;
type Criterion={key:keyof LeaderChecks;name:string;weight:number;ask:string};
const criteria:readonly Criterion[]=[
    {key:'verifiedDiscovery',name:'새로운 발견',weight:20,ask:'이미 알려진 이야기에서 한 걸음 더 들어간 단서를 원문에서 확인했나요?'},
    {key:'question',name:'의견이 갈리는 지점',weight:15,ask:'확인된 사실을 바탕으로 독자가 서로 다른 선택을 할 수 있나요?'},
    {key:'visual',name:'실제 사진·영상',weight:15,ask:'제목에 나온 인물이나 장면을 보여 줄 수 있는 실제 사진이나 영상을 확보했나요?'},
    {key:'practical',name:'실용성',weight:10,ask:'독자가 자기 상황에 적용할 구체적인 기준이나 방법이 있나요?'},
    {key:'followup',name:'후속 글',weight:5,ask:'이번 글을 반복하지 않고 이어 쓸 다음 질문이 있나요?'},
];
export const LEADER_THRESHOLD=80;
const hour=3_600_000;
const observationLabels=new Set(['공감','좋아요','댓글','조회','조회수']);
const validCount=(n:number)=>Number.isSafeInteger(n)&&n>=0;
function row(key:Key,name:string,weight:number,state:State,reason:string){
    return {key,name,weight,state,reason,points:state==='yes'?weight:0};
}
function growth({rise,now=Date.now()}:LeaderInput){
    const missing=row('rise','최근 반응 증가',15,'unknown','최근 24시간에 끝난 유효한 두 시점의 측정이 필요합니다.');
    if(!rise)return missing;
    const {from,to,fromAt,toAt,label}=rise;
    if(![now,fromAt,toAt,from,to].every(validCount)||!fromAt||toAt>now||now-toAt>24*hour||
        toAt-fromAt<hour/6||toAt-fromAt>24*hour)return missing;
    const metric=label&&observationLabels.has(label)?label:'반응';
    const counts=metric+' '+from.toLocaleString('ko-KR')+' → '+to.toLocaleString('ko-KR');
    return row('rise','최근 반응 증가',15,to>from?'yes':'no',counts+(to>from?' · 증가 확인':' · 증가 없음'));
}
function editorial(input:LeaderInput,checks:LeaderChecks,{key,name,weight,ask}:Criterion){
    const own=typeof checks[key]==='boolean';
    const answer=own?checks[key]:input[key];
    const state=answer===true?'yes':answer===false?'no':'unknown';
    const basis=own?'직접 판단':state==='unknown'?'':key==='verifiedDiscovery'&&input.ready?'원문 검토':'편집 자료';
    const help=(!basis&&key==='verifiedDiscovery'&&input.body)?'본문 단서만으로 새로움을 확정할 수 없습니다. ':'';
    return row(key,name,weight,state,(basis?basis+' · ':help)+ask);
}
export function leaderScore(input:LeaderInput,checks:LeaderChecks={}){
    const same=input.proof===true;
    const evidence=same?'홈판 상위 기록과 이 글의 원문 주소가 일치합니다.':
        input.related?'같은 소재의 다른 글이 홈판에 올랐습니다. 이 원문의 노출은 미확인입니다.':'이 글과 주소가 일치하는 홈판 기록이 없습니다.';
    const rows=[
        row('proof','실제 홈판 노출',20,same?'yes':'unknown',evidence),
        growth(input),
        ...criteria.map(c=>editorial(input,checks,c)),
    ];
    const score=rows.reduce((sum,r)=>sum+r.points,0);
    const unknown=rows.filter(r=>r.state==='unknown').length;
    const priority=score>=LEADER_THRESHOLD;
    const label=priority?'우선 작성 후보':unknown?'근거 확인':'보류';
    return {score,unknown,rows,priority,label};
}
