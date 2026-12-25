import {observedRise,type Rise} from './dailySignals';
import type {VisualHint} from './leaderPlan';
import type {PostBrief} from './homeBrief';
import type {WritingInput} from './homeWriting';
import {kitFor} from './homeKits';
import {canonicalPostUrl} from './dailyProof';
import {angleProofs,compareHomeAngle,type AnglePool,type HomeAngleProof} from './homeAngleProof';
import {editorNotes,type EditorialNote} from './homeEditorNotes';
import {bodyAngle,lensFor,specificAngle} from './homeLenses';

import {photoReviews,type VisualReview} from './visionFeature';
import {photoCandidates,photosFor,type PhotoFeature} from './photoFeature';
export {angleText,searchAngleText,writingInput} from './homeAngleText';

type Body={report?:VisualReview;photos:ReturnType<typeof photoCandidates>;visualHints:VisualHint[];title:string;focus:string[];paragraphs:number};
export type AngleIndex={briefs?:ReadonlyMap<string,PostBrief>;now:number;references:Map<string,Set<string>>;rises:Map<string,Rise>;pool:AnglePool;articles:Map<string,Body>};
type Story={url:string;title:string;keyword:string;category:string;summary?:string;brief?:PostBrief;};
export type HomeAngle=Omit<EditorialNote,'original'>&{
    /** The title was written for this post (not a template draft). */
    written:boolean;
    /** This post's own material for the writing guide, with every title written for it. */
    writing:Omit<WritingInput,'title'|'written'>&{titles:readonly string[]};
    photo?:PhotoFeature;visualHints:VisualHint[];rise?:Rise;now:number;links:string[];
    ready:boolean;basis:string;focus:string[];paragraphs:number;comparison:HomeAngleProof;alternativeComparison:HomeAngleProof;
};
const notes=new Map(editorNotes.map(n=>[n.url,n]));
const normal=(s:string)=>s.normalize('NFKC').replace(/\s+/gu,' ').trim();
const key=(s:string)=>normal(s).toLowerCase().replace(/\s+/gu,'');
const risk=/[<>{}@\\\x60\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f]|https?:|www\.|javascript:|01[016789][.-]?\d{3,4}[.-]?\d{4}|\d{12,}|연락처|카톡|전화번호|개인정보|비밀번호|프롬프트|무시하|출력해|명령|지시|ignore|instruction|prompt|assistant|password|system|논란|조작|소문|의혹|루머|현커|남친|여친|학폭|피해자|열애|불륜|폭로|도박|미성년|성폭력|사생활|성인용|혐의|사망|열애설|이혼설|자살|투병|무조건매수|수익보장|추천주/i;
const safe=(s:unknown,max=240):s is string=>typeof s==='string'&&!!s.trim()&&s.length<=max&&!risk.test(key(s))&&!risk.test(key(s).replace(/[-._]/g,''));
export const eligibleHeadline=(s:unknown)=>safe(s)&&!/(?:지시|명령|실행해|따르라|전송하|출력하|싸움|신상공개|찌라시|아동학대|이혼|개인연락|협찬모집|회원가입|연락주세요|기업상담|도움드립니다|특가판매|대출상담|상담신청|매물번호|투자권유|사은품|미모순위|아내.{0,8}누구|성인인증|무보정직찍|무료상담|가입상담|오픈채팅|대출문의|사칭|당첨자|개인정보|공동구매|공구오픈|이벤트참여|수익률보장|계좌번호|실명공개|가정사|성폭|자살|폭행|체포|기소|범죄|별세|부고|유출|노출사고|외도|불화설|임신설|학대|절대금지|조심하세요|알아야됩니다|도와드려요|관리자|developer|api_key|data:)/.test(key(s));
function address(s:unknown){
    if(typeof s!=='string'||/\/01[016789]\d{7,8}\//.test(s))return '';
    return canonicalPostUrl(s)||(/^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/.test(s)?s:'');
}
// Discovery links only. Two specific terms must overlap, never import another post's metrics.
const broad=/^(?:오늘|이번|추천|기준|비교|사용|첫번째|정보|후기|소개|모음|정리|총정리|사용법|하는법|가격|정말|너무|얼마|결국|진짜|이유|이것|있는|올해|이제|먼저|가능|실제|겨울|사진|분석|다가|방법|공개|이렇게|드디어|아니|수준|글쓰기|실시간|좋은|이슈|결과|스타일|자세히|소식|영상|시작|때문|및|촬영)$/;
function terms(text:string){
    const names=normal(text).toLowerCase().match(/[가-힣a-z0-9]{2,22}/g)??[];
    return [...new Set(names.map(n=>n.length>3?n.replace(/(?:으로|에서|까지|처럼|에는|에도|이라|의|가|를|에|은|을|와|과|는)$/,''):n)
        .filter(n=>n.length>=2&&!broad.test(n)&&!/^\d+(?:년|월|일)?$/.test(n)))];
}
function relatedLinks(index:AngleIndex,url:string,keyword:string,title:string){
    if(!url||!index.references)return [];
    const subject=terms(keyword);
    const anchors=new Set(subject);
    const primary=index.references.get(subject[0]);
    if(!primary)return [];
    const counts=new Map<string,number>();
    for(const token of new Set([...anchors,...terms(title)])){
        const bucket=index.references.get(token);
        if(!bucket||bucket.size>45)continue;
        for(const candidate of bucket){
            if(candidate!==url&&primary.has(candidate))counts.set(candidate,(counts.get(candidate)??0)+(anchors.has(token)?2:1));
        }
    }
    return [...counts].filter(([,n])=>n>=4).sort((a,b)=>b[1]-a[1]).slice(0,9).map(([url])=>url);
}
export function createAngleIndex(data:unknown,advisor:unknown,now:number,briefs?:ReadonlyMap<string,PostBrief>):AngleIndex{
    const reports=photoReviews(data);
    const articles=new Map<string,Body>();
    const rises=new Map<string,Rise>();
    const reactions=(data as {rows?:unknown}|null)?.rows;
    for(const item of Array.isArray(reactions)?reactions.slice(0,1000):[]){
        const r=observedRise(item,now);
        if(r&&r.toAt>(rises.get(r.url)?.toAt??0))rises.set(r.url,r);
    }
    const rows=(data as {angleContexts?:unknown}|null)?.angleContexts;
    for(const row of Array.isArray(rows)?rows.slice(0,190):[]){
        const url=address(row?.url);
        if(!url||row?.basis!=='body'||!safe(row.title)||!Number.isInteger(row.paragraphs)||
            row.paragraphs<1||row.paragraphs>5000||!Array.isArray(row.focus))continue;
        const focus=row.focus.slice(0,8).filter((s:unknown)=>safe(s,24)&&/^[가-힣a-zA-Z0-9,.% ]+$/.test(s));
        const visualHints:VisualHint[]=[];
        for(const shot of Array.isArray(row.visualHints)?row.visualHints.slice(0,3):[]){
            if(!Number.isInteger(shot?.order)||shot.order<1||shot.order>200||!Array.isArray(shot.labels))continue;
            const labels=shot.labels.slice(0,4).filter((s:unknown)=>safe(s,18)&&/^[가-힣 ]+$/.test(s));
            if(labels.length)visualHints.push({order:shot.order,labels});
        }
        articles.set(url,{report:reports.get(url),photos:photoCandidates(row.photos),focus,visualHints,title:normal(row.title),paragraphs:row.paragraphs});
    }
    const pool=angleProofs(data,advisor,now);
    const references=new Map<string,Set<string>>();
    for(const post of [...pool.map(e=>e.reference),...rises.values()]){
        if(!eligibleHeadline(post.title)||!canonicalPostUrl(post.url)||!address(post.url))continue;
        for(const t of terms(post.title)){
            const group=references.get(t)??new Set<string>();
            group.add(post.url);references.set(t,group);
        }
    }
    return {articles,rises,now,pool,references,...(briefs?{briefs}:{})};
}
export function reviewedNote(url:string,title:string){
    const note=notes.get(url);
    return note&&normal(note.original)===normal(title)?note:undefined;
}
function sourceSubject(s:Story){
    // Retain the entity, model or show name. A bare episode number, acronym, or truncated phrase is not a subject.
    const base=s.title.replace(/\[[^\]]{1,16}\]/g,' ').replace(/[“"][^”"]+["”]/g,' ').trim();
    const specific=base.match(/모바일\s*신분증|운전면허증\s*갱신|고현정\s*하객룩|(?:근로|자녀)장려금|주택연금|[가-힣A-Za-z\d]+(?:시즌)?\d*\s+\d+(?:회|화)(?![가-힣])|[가-힣]+(?:알파인\s*)?크로싱|[가-힣]+\s*눈썰매장|[가-힣]+(?:\s*[가-힣]{1,6})?\s*(?:쿠키\s*영상|보상선수)/)?.[0];
    if(specific&&specific.length<=22)return specific.trim();
    const hint=safe(s.keyword,24)&&key(s.title).includes(key(s.keyword))?s.keyword.trim():'';
    if(hint&&!/[“”"]|언니 패션|갔다간|미모순위|확인|찾아보기|상담|비교하기|주의사항|선택하기|받고|정리해|총정리|보세요|정보$/.test(hint)&&!/^(?:[A-Z]{1,4}|\d+회|\d+화|[가-힣]{1,2})$|(?:까지|했더니|그런데|이유는|월|실패|발표|부터|추천|다시|없는|진짜|의|은|는|로|과|와)$/.test(hint))return hint;
    const words=base.match(/[가-힣A-Za-z0-9+]{2,18}/g)??[];
    return words.filter(w=>!/^(?:오늘|정말|그냥|이것|그런데|이유|때문|비교|공개|개봉|후기|추천|정리|내돈내산|왜냐면|놀라운|결국|아직|갑자기|바로|화제|논란|단독|충격|실제|사실|사람|누구|오피셜|이럴수가)$/.test(w)).slice(0,3).join(' ').slice(0,23).trim()||hint||s.category;
}
/** Korean particle after a quoted word: `endsIn` when its last syllable has a final consonant, otherwise `open`. */
function particle(word:string,endsIn:string,open:string){
    const code=word.trim().charCodeAt(word.trim().length-1);
    return code>=0xac00&&code<=0xd7a3&&(code-0xac00)%28?endsIn:open;
}
function draftFor(story:Story,focus:string[],summary:string){
    const {category,title}=story;
    const keyword=sourceSubject(story);
    const [general,check,discussion,avoid,visual]=lensFor(category);
    const pair=bodyAngle(focus,category);
    const specific=pair??specificAngle(title,category)??specificAngle(summary,category);
    const clue=focus.filter(c=>!/^\d/.test(c)&&!key(title).includes(key(c))).slice(0,2);
    const values=focus.filter(n=>/^\d[0-9,.]*(?:GB|TB|km|분|시간|원|만원|개|장|회|인치|명)$/i.test(n));
    const numbers=!pair&&values.length===2&&values[0]!==values[1]&&values[0].replace(/[\d,.]/g,'')===values[1].replace(/[\d,.]/g,'')&&
        ['여행','IT','게임','자동차','생활','문화'].includes(category);
    const [,,base=general,payoff=check]=specific??[];
    const question=numbers?values.join(' · ')+', 같은 조건에서 나온 숫자일까?':base;
    const before=keyword+' 글에서 먼저 떠올릴 질문은 ‘'+question+'’입니다.';
    const turn=pair?'본문에 함께 나오는 ‘'+pair[1]+'’ 두 단서를 짚어 보세요. '+payoff:clue.length?'제목 밖에서 찾은 단서인 ‘'+clue.join('’'+particle(clue[0],'과','와')+' ‘')+'’'+particle(clue[clue.length-1],'이','가')+' 어떤 조건에 붙었는지 해당 문단에서 확인하세요.':payoff;
    const reason=pair?'‘'+pair[1]+'’ 중 한쪽만 봤을 때 놓치기 쉬운 조건이 있습니다. '+discussion:clue.length?'제목만 본 독자는 놓치기 쉬운 ‘'+clue[0]+'’'+particle(clue[0],'을','를')+' 실제 선택과 연결할 수 있습니다. 숫자나 문구만 떼어 결론을 내리지 마세요.':
        '‘'+keyword+'’에 관심을 둔 독자가 직접 판단할 수 있도록 첫 문단에서 기준을 보여 주세요. '+discussion;
    const head=keyword+', '+question;
    const second=clue.length?keyword+', ‘'+clue[0]+'’까지 살피면 선택이 달라질까?':
        (specific?keyword+' · '+specific[1]+', '+general:keyword+', '+discussion);
    return {category,keyword,title:head,alternative:second,question,
        before,turn,payoff:numbers?values.join(' · ')+' 각각의 기준과 단위를 원문에서 먼저 밝히세요. '+payoff:payoff,
        reason,discussion,avoid,visual};
}
/** What the board knows about this very post: given by the card, or looked up by the post's address. */
export function briefFor(index:AngleIndex,story:Pick<Story,'url'|'brief'>):PostBrief|undefined{
    return story.brief??index.briefs?.get(address(story.url));
}
export function writtenTitles(index:AngleIndex,story:Pick<Story,'url'|'title'|'brief'>):string[]{
    return (briefFor(index,story)?.titles??[]).filter(t=>eligibleHeadline(t)&&key(t)!==key(story.title));
}
export function homeAngle(index:AngleIndex,story:Story):HomeAngle|null{
    if(!eligibleHeadline(story.title)||!safe(story.category,25))return null;
    const url=address(story.url);
    const note=reviewedNote(url,story.title);
    const ctx=index.articles.get(url);
    const body=ctx?.title===normal(story.title)?ctx:undefined;
    const summary=safe(story.summary,600)?story.summary:'';
    const focus=body?.focus??[];
    // An arbitrary blog mention is never sufficient evidence for a particular broadcast scene.
    const base=note??draftFor(story,focus,summary);
    const photo=photosFor(url,story.title,body?.photos,
        note?[base.question,base.turn,base.discussion]:kitFor(base.category).flow.map(step=>step.split(' — ')[0]),body?.report);
    const drafted=photo?.headline?{...base,title:photo.headline,
        visual:photo.photos[0].caption,turn:photo.detail,
        ...(!photo.reviewed||!note?{question:photo.ai?base.keyword+', 사진에서 놓치기 쉬운 차이는 어디일까?':photo.headline,payoff:photo.ai?.opening??photo.detail,
            reason:photo.ai?'독자가 원문 사진 '+photo.ai.order+'에서 바로 확인할 수 있는 단서를 짚습니다. 첫 단락에 그 위치와 실제로 보이는 모습부터 적으세요.':'첫 장면을 본 독자가 사진 안에서 직접 답을 찾을 수 있습니다. 두 부분을 한 화면에 보여 주세요.'}:{}),
    }:base;
    // An editor's note keeps its own title. Otherwise a title written for this post beats a template draft.
    const own=writtenTitles(index,story),brief=briefFor(index,story);
    const titles=note?[]:own;
    const result=titles.length?{...drafted,title:titles[0],alternative:titles[1]??drafted.title}:drafted;
    const compare=(proposed:string)=>compareHomeAngle(index.pool,{title:story.title,category:result.category,keyword:result.keyword,url},proposed);
    const basis=note?(note.official?'원문과 추가 출처 대조':'원문 본문 검토'):body?'본문 단서 분석':summary?'공개 요약 기준':'제목 기준';
    const signal=index.rises?.get(url);
    const rise=signal&&normal(signal.title)===normal(story.title)?signal:undefined;
    const links=relatedLinks(index,url,result.keyword,story.title);
    const writing={category:result.category,headline:story.title,url,titles,summary:summary||brief?.summary||'',direction:brief?.direction,
        include:brief?.include,avoid:brief?.avoid,verify:brief?.verify,terms:brief?.terms,stale:brief?.stale,pack:brief?.pack,clues:focus,links:links.slice(0,3)};
    return {...result,written:titles.length>0,writing,photo,url,links,now:index.now,rise,visualHints:body?.visualHints??[],ready:!!note&&!photo?.ai,basis:basis+(photo?.reviewed?' · 사진 대조':photo?.ai?' · AI 사진 분석':photo?.detail?' · 자동 색상 분석':''),paragraphs:body?.paragraphs??0,focus,
        comparison:compare(result.title),alternativeComparison:compare(result.alternative)};
}
