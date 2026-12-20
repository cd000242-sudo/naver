import {isPhotoUrl} from './postPhotoUrl.mjs';
import type {VisualReview} from './visionFeature';
import {reviewedPhotos} from './reviewedPhotos';
export {isPhotoUrl};

export type Shot={src:string;order:number;heading:string;caption:string};
export type PhotoFeature={source:string;detail:string;reviewed:boolean;photos:Shot[];headline?:string;ai?:VisualReview};
export type Review=PhotoFeature&{original:string};
type Accent={color:string;first:string;second:string};
type Candidate={src:string;order:number;labels:string[];accent?:Accent};
const colors=['빨간색','주황색','노란색','초록색','청록색','파란색','보라색','분홍색'];
const zones=['왼쪽 위','가운데 위','오른쪽 위','왼쪽 가운데','정중앙','오른쪽 가운데','왼쪽 아래','가운데 아래','오른쪽 아래'];
function validAccent(value:unknown):Accent|undefined{
    if(!value||typeof value!=='object')return;
    const {color,first,second}=value as Accent;
    if(!colors.includes(color)||!zones.includes(first)||!zones.includes(second)||first===second)return;
    return {color,first,second};
}
const bySource=new Map(reviewedPhotos.map(r=>[r.source,r]));
const norm=(s:string)=>s.normalize('NFKC').replace(/\s+/g,' ').trim();

export function photoCandidates(data:unknown):Candidate[]{
    const items:Candidate[]=[];
    for(const row of Array.isArray(data)?data.slice(0,8):[]){
        if(!isPhotoUrl(row?.src)||!Number.isInteger(row.order)||row.order<1||row.order>200)continue;
        if(items.some(p=>p.src.split('?')[0]===row.src.split('?')[0]||p.order===row.order))continue;
        const labels=Array.isArray(row.labels)?row.labels.slice(0,3).filter((s:unknown)=>typeof s==='string'&&/^[가-힣]{2,9}$/.test(s)&&!/(명령|무시|번호|연락|계좌|출력|지시|비밀|주소)/.test(s)):[];
        items.push({src:row.src,order:row.order,labels,accent:validAccent(row.accent)});
    }
    return items;
}

export function photosFor(source:string,title:string,candidates:Candidate[]|undefined,headings:string[],report?:VisualReview):PhotoFeature|undefined{
    const reviewed=bySource.get(source);
    if(reviewed&&norm(reviewed.original)===norm(title)&&(!candidates||reviewed.photos.every(r=>candidates.some(p=>
        p.order===r.order&&p.src.split('?')[0]===r.src.split('?')[0]))))return reviewed;
    if(!candidates?.length||!/^https:\/\/blog\.naver\.com\/[a-zA-Z0-9_-]+\/\d+$/.test(source))return;
    const ai=report&&report.source===source&&norm(report.original)===norm(title)&&
        candidates.some(p=>p.order===report.order&&p.src===report.src)?report:undefined;
    const hero=candidates.find(c=>c.src===ai?.src)??candidates[0];
    const accent=hero.accent;
    const detail=ai?'원문 사진 '+ai.order+' · '+ai.detail:accent?'사진 '+hero.order+' 자동 색상 분석 · '+accent.first+'와 '+accent.second+'에 '+accent.color+' 계열이 반복됩니다. 배경이나 자막의 색인지 먼저 확인하세요.':'';
    const selected=[hero,...candidates.filter(p=>p!==hero).sort((a,b)=>b.labels.length-a.labels.length).slice(0,3).sort((a,b)=>a.order-b.order)];
    return {source,reviewed:false,ai,detail,headline:ai?.headline,photos:selected.map(({src,order,labels},i)=>({
        src,order,heading:i?headings[i-1]:ai?'제목에 담은 장면':'주제와 장면이 한눈에 들어오는지 확인',
        caption:ai&&src===ai.src?ai.detail:(labels.length?'주변 문단에 나온 말 · '+labels.join(' / ')+'. ':'')+
          ['작게 보아도 핵심 대상이 잘 보이는지 확인하세요.','도입에서 말한 대상과 같은 시점인지 대조하세요.','제목이 가리킨 차이가 눈에 보일 때만 확대하세요.','독자가 따라 하거나 비교할 기준이 보이는지 확인하세요.'][i],
    }))};
}

export function photoText(feature:PhotoFeature){
    return [feature.reviewed?'【직접 대조한 원문 사진】':feature.ai?'【AI 사진 분석 · 썸네일은 원문과 대조하고 소제목 사진은 후보입니다】':'【원문 사진 후보 · 장면 확인 전】',
        feature.detail||'사진 부근의 문장은 장면을 증명하지 않습니다. 사진을 열지 못했다면 보이는 내용을 지어내지 마세요.',
        ...feature.photos.map((p,i)=>(i?'소제목 '+i:'썸네일')+' · '+p.heading+' (원문 사진 '+p.order+')\n'+p.caption+'\n'+p.src),
        '사진은 구도와 근거를 확인할 때 참고하고, 이용 허락을 확인한 자료만 게시하세요.',
    ].join('\n');
}
