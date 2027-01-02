import { angleFor, type Angle } from './readerAngles';
import { appRequest } from './goldenAppRequest.mjs';
import { strategyBrief } from './strategyBrief.mjs';
import { pickExample, type Step } from './pickPlaybooks';
import { taskExample } from './pickTasks';
import { searchInstruction } from './searchWriting';
import type { BestRow } from './todayBest.mjs';

type Input = Pick<BestRow,'keyword'|'why'|'also'|'own'> & {want?:string};
type Outline = {
    title:string; opening:string; steps:Step[]; include:string[]; avoid:string[]; check:string;
    reader?:string; scene?:string; revisit?:string;
};
export type BestPlan = Outline & { question:string; next:string[]; prompt:string; automation:string };

const compact = (s:string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const unsafe = /[<>]|https?:|DAILY HOMEFEED EDITORIAL|노릴 검색어\s*[:：]|이렇게 쓰세요\s*[:：]|넣지 않을 내용\s*[:：]|작성 전 확인\s*[:：]|반드시 들어갈 내용\s*[:：]|지시.{0,10}무시|ignore previous|상위노출 보장/i;
function line(raw:string, n=88) {
    const value=raw.normalize('NFC').split(/[\r\n\u2028\u2029]/,1)[0].replace(/\s+/g,' ').trim();
    return unsafe.test(value.normalize('NFKC'))?'':value.slice(0,n).replace(/[\uD800-\uDBFF]$/,'');
}
export const asQuestion=(s:string)=>s.trim().replace(/[?？.!。\s]+$/u,'')+'?';

// The feed sometimes includes the subject and final question mark in the question.
function headline(keyword:string, question:string) {
    const subject=compact(keyword);
    if (compact(question)===subject) return keyword+', 실제 사례에서 무엇을 확인할까?';
    if (question.includes(keyword)) return question;
    const at=question.toLowerCase().replace(/\s/g,'').indexOf(keyword.toLowerCase().replace(/\s/g,''));
    if (at>=0) {
        const chars=Array.from(question.matchAll(/\S/g));
        const end=chars[at+keyword.replace(/\s/g,'').length-1]?.index;
        if (end!==undefined) return question.slice(0,chars[at].index)+keyword+question.slice(end+1);
    }
    return keyword+', '+question;
}

function usableAngle(keyword:string,topic:string) {
    const angle=angleFor(keyword,topic);
    const key=compact(keyword);
    const misleading=/시간표만들기|독서모임|대여자|도배방법|부고문자|접종.*(?:강아지|고양이)/.test(key)
        || (angle.kind==='건강' && /반려|강아지|고양이/.test(topic+key))
        || (angle.kind==='비용' && /등록금|병원|시술|수술|입원|보험료|이용요금|택시|버스|지하철|공공요금/.test(key));
    return angle.strength && !misleading ? angle : undefined;
}

// Reuse the strategy library only where the subject itself selects a specific example.
// Broad categories such as IT or finance are not evidence that the reader wants a price.
function specialist(keyword:string,key:string,want:string,next:string[]):Outline|undefined {
    if (want && !/적금|예금|금리|대출이자|공모주|실손청구|실비청구|실거래가|입주청소|하트특수|폰트변환|주휴수당|최저임금|인사말|새해덕담|아이돌음원|회원가입|티어표|와이퍼|기숙학원비|노래방|선발명단|득점|게임쿠폰|학자금대출|렌터카|렌트카/.test(key)) return;
    const plan=strategyBrief({keyword,questions:[keyword+' '+want],related:next});
    if (!plan.title.includes(keyword) || plan.steps.some(s=>s.heading==='같은 이름부터 구분')) return;
    const angle=usableAngle(keyword,'');
    return {
        title:plan.title, opening:plan.lead, check:plan.evidence, avoid:[plan.caution],
        revisit:angle?.revisit || plan.action, reader:angle?.reader,
        include:plan.steps.slice(0,2).map(s=>s.heading),
        steps:plan.steps.map(s=>({heading:s.heading,body:s.text})),
    };
}

function fromQuestion(keyword:string,question:string,next:string[],angle?:Angle):Outline {
    const focus=next[0] || angle?.question || question;
    const comparison=next[1] || angle?.revisit;
    const check=angle?.check || '자료를 공개한 곳과 작성일을 밝히고, 인용한 대목과 직접 관찰한 내용을 구분하세요.';
    const steps=[
        {heading:question,body:'첫 두 문장에 답과 그 답이 맞는 상황을 붙이세요. ‘'+keyword+'’의 뜻을 길게 설명하기보다 독자가 결정할 일부터 짚으세요.'},
        {heading:next[0] || '같은 상황에서 달라지는 한 가지',body:angle?.scene
            ? '사진이나 표로 보여 줄 내용은 ‘'+angle.scene+'’입니다. 설명에 비교 기준을 남기세요.'
            : '‘'+focus+'’에 답할 실제 사례를 고르세요. 조건 하나를 바꿨을 때 결과가 어떻게 달라졌는지 같은 기준으로 나란히 적으세요.'},
        {heading:next[1] || '다시 확인할 때 놓치기 쉬운 점',body:comparison
            ? '‘'+comparison+'’에 관해 가장 자주 헷갈리는 경우를 한 가지 짚고 확인할 자료와 다음 행동으로 끝내세요.'
            : '첫 사례의 답이 맞지 않는 예외를 한 가지 덧붙이고 독자가 자기 상황에 맞춰 확인할 곳을 알려 주세요.'},
    ];
    return {
        title:headline(keyword,question), opening:'“'+question+'” '+(next[0]?'먼저 ‘'+next[0]+'’부터 살펴볼게요. ':'')+
            '[해당 조건]이라면 [확인한 답]입니다. 다만 [예외 상황]에서는 [달라지는 점]을 따로 확인해 주세요.',
        steps, check, reader:angle?.reader, scene:angle?.scene, revisit:angle?.revisit,
        include:[next[0] || '질문에 대한 답과 적용 조건',comparison || '조건을 바꿔 비교한 사례', '출처와 확인 날짜'],
        avoid:['근거가 없는 수치와 효과 단정','한 사례를 모두에게 적용하는 설명','직접 확인하지 않은 후기'],
    };
}

function outlineFor(keyword:string,want:string,topic:string,next:string[]):Outline {
    const key=compact(keyword);
    const specific=pickExample(key,compact(want),topic);
    // Use a rental-specific mileage comparison before the general price template.
    if (/렌터카|렌트카/.test(key) && /주행|비용|요금|가격/.test(key+want)) {
        const rental=specialist(keyword,key,want,next);
        if (rental) return rental;
    }
    const example=specific ?? taskExample(key,compact(want));
    if (example) {
        const {hook,...body}=example;
        const title=(!want || (specific && /고지서|간소화|같은 차도|접수 전|신고 유형|인분별|방문 전|접수 시작/.test(hook)))
            ? keyword+', '+hook : headline(keyword,asQuestion(want));
        const reader=/자동차세.*연납/.test(key)?'신청 시점에 따른 공제액을 비교하는 운전자':undefined;
        return {...body,title,reader,revisit:reader?'내 신청일의 납부 기한과 납부 영수증 확인 경로':undefined};
    }
    const direct=specialist(keyword,key,want,next);
    if (direct) return direct;
    const angle=usableAngle(keyword,topic);
    return fromQuestion(keyword,asQuestion(want || angle?.question || '처음 알아볼 때 무엇부터 확인할까'),next,angle);
}

export function bestPlan(row:Input,topic:string):BestPlan {
    const keyword=line(row.keyword,72)||'검색어 확인';
    const rawWant=line(row.want||'',46);
    const want=/써보니|먹어보니|입혀보니|발라보니|다녀와보니|사용해보니/.test(compact(rawWant))?'':rawWant;
    const next=[...new Set(row.also.map(s=>line(s,50)).filter(s=>s && compact(s)!==compact(keyword)))].slice(0,6);
    const guide=outlineFor(keyword,want,topic,next);
    const question=asQuestion(want || (guide.scene && usableAngle(keyword,topic)?.question) || guide.title.split('?')[0]);
    const avoid=row.own ? [...guide.avoid.slice(0,2),'직접 경험하지 않은 사용·방문 후기'] : guide.avoid;
    const related=next.length ? '연관어 중 질문에 맞는 것만 자연스럽게 쓰세요. '+next.join(', ') : '';
    const task=['독자가 묻는 말은 “'+question+'”입니다.',related,
        row.own?'제공된 경험만 사용하고, 경험 자료가 없으면 후기 형식을 피하세요.':''].filter(Boolean).join(' ');
    const automation=appRequest({
        outline:guide.steps.map(({heading,body})=>({heading,text:body})),
        guide:{ task, opening:guide.opening.includes('[')?undefined:guide.opening, evidence:guide.check, include:guide.include, avoid },
    },guide.title,keyword);
    const prompt=searchInstruction({
        keyword, next, outline:guide.steps, source:[
            '분야: '+line(topic), ...(guide.reader?['읽는 사람: '+guide.reader]:[]),
            '첫 문단에서 답할 질문: '+question, '추천 제목: '+guide.title, '첫 문단 예시: '+guide.opening,
            ...(guide.scene?['대표 사진: '+guide.scene]:[]),
            ...(guide.revisit?['글 끝에 남길 것: '+guide.revisit]:[]),
            ...(row.own?['제 경험이 들어갈 자리를 [내 경험: 무엇을 적을지]로 비워 두세요.']:[]),
            '시점 참고: '+line(row.why,140)+' (본문에 검색 통계를 넣지 않습니다)',
        ],
        care:[guide.check,'반드시 넣을 내용: '+guide.include.join(' / '),'넣지 말아야 할 내용: '+avoid.join(' / ')],
    });
    return {...guide,avoid,question,next,prompt,automation};
}
