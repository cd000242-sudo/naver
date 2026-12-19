import { canonicalPostUrl, dailyProofs, type DailyProof } from './dailyProof';
import { benchmarkTopic, SOLO_TOPIC } from './homefeedTopic.mjs';
import { groupTokens } from './homefeedLive.mjs';

type Story = {title:string;keyword:string;category:string;url?:string;urls?:readonly string[]};
type Match = 'same'|'topic'|'category'|'structure'|'none';
export type HomeAngleProof = {
    match:Match; reference?:DailyProof; pattern:string; lesson:string; difference:string;
};
type Shape = {label:string;cue:string;lesson:string;use:string};
type Subject = {category:string;words:string[];details:string[];seasons:string[];cast:string[];models:string[]};
type Example = {reference:DailyProof;subject:Subject;shapes:Shape[]};
export type AnglePool = readonly Example[];

const unsafe=/[<>{}@\\\x60\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f]|(?:https?|javascript|data):|www\.|ignore|instruction|password|assistant|system|prompt|명령|지시|무시하|프롬프트|비밀번호|카톡|오픈채팅|텔레그램|연락처|대출상담|무조건매수|수익보장|추천주|사망|성폭|폭행|피해자|자살|미성년|투병|불륜|루머|열애설|결별설|사생활|동거설|가정사|소문|이혼|폭로|의혹|논란|도박|성인용|혐의|탈세|학폭|여친|남친|사칭|현커|실명공개|사적대화|찌라시|개인정보|아동학대|몰카|학대의심|성희롱|성추행|신상공개|강력범죄/i;
function safe(text:string){
    const flat=text.normalize('NFKC').replace(/\s+/gu,'');
    const tight=flat.replace(/[^\p{L}\p{N}]/gu,'');
    return flat.length>=4&&!unsafe.test(flat)&&!unsafe.test(tight)&&!/01[016789]\d{7,8}|\d{12}/.test(tight);
}
const key=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');

// Each cue is visible in the headline. A placement does not establish why anyone clicked.
function shapesOf(raw:string):Shape[]{
    const s=raw.normalize('NFKC');
    const shapes:Shape[]=[];
    const add=(label:string,cue:string,lesson:string,use:string)=>shapes.push({label,cue,lesson,use});
    const list=s.match(/\d{1,3}\s*(?:가지|종류|개(?!월|국|소|발)|곳|단계|선(?!수)|그루|벌|장(?!소))|[한두세네]\s*(?:가지|곳|단계)/)?.[0];
    if(list)add('개수로 좁힌 범위',list,'‘'+list+'’처럼 범위를 좁혀 독자가 끝까지 확인할 항목 수를 먼저 보여 줍니다.',
        '‘'+list+'’에 맞춰 본문에서 각 항목의 선택 기준을 하나씩 보여 주세요.');
    const amount=s.match(/\d[\d,]*(?:\.\d+)?\s*(?:만\s*원|억\s*원|원(?!인)|배(?!우|구)|퍼센트|%|km|kg|분(?!위기)|시간)/i)?.[0];
    const price=s.match(/수령액|부담액|납부액|월급|요금|인상액|금액|가격|구매가|환급액|환급금|보험료|비용/)?.[0];
    const money=amount?.endsWith('원')?amount:price;
    if(money)add('독자의 실제 부담',money,'‘'+money+'’처럼 돈과 연결된 단서를 보면 내게도 적용되는지 궁금해질 수 있습니다.',
        '‘'+money+'’의 적용 조건과 기준일을 먼저 밝히고, 다른 사람의 사례를 독자에게 그대로 적용하지 마세요.');
    if(amount&&amount!==money)add(/km|kg/i.test(amount)?'기록의 단위':/시간|분$/.test(amount)?'걸린 시간':'차이의 크기',
        amount,'‘'+amount+'’처럼 크기를 드러내면 무엇과 비교한 수치인지 궁금해집니다.',
        '‘'+amount+'’의 적용 대상과 비교 기준을 첫 문단에 함께 적으세요.');
    const choice=s.match(/(?:\bvs\.?\b|대결|둘\s*중|어느\s*쪽|더\s*(?:싼|비싼|작은|나은|큰)\s*쪽|양자택일|고른다면|하나만|차라리|비교|차이)/i)?.[0];
    if(choice)add('두 선택지 비교',choice,'‘'+choice+'’ 같은 비교 표현으로 독자가 어느 쪽을 고를지 생각하게 합니다.',
        '두 선택지를 같은 조건에 놓고 어떤 독자에게 어느 쪽이 맞는지 나눠 주세요.');
    const time=s.match(/(?:전과\s*후|전후|한때|예전엔|당시엔|처음엔|과거엔|그때는|그때와|처음과|이전과|(?:\d+|몇)\s*(?:년|개월|일)\s*(?:만에|뒤|후|전))/)?.[0];
    if(time)add('시간에 따른 변화',time,'‘'+time+'’ 같은 시간 단서로 두 시점 사이에 무엇이 달라졌는지 궁금하게 합니다.',
        '두 시점에서 같은 대상을 비교하고 바뀐 계기를 확인한 범위까지만 적으세요.');
    const contrast=s.match(/(?:[가-힣0-9]{1,6}(?:는데도|는데|지만|인데|였더니|더니)|막상|정작|오히려|반대로|의외로|그런데|알고\s*보니|대신|달리)/)?.[0];
    if(contrast)add('예상과 다른 결과',contrast,'‘'+contrast+'’ 앞뒤에서 예상과 결과가 어떻게 달라지는지 보세요.',
        '‘'+contrast+'’ 앞의 기대와 뒤의 결과를 나란히 보여 주고 이유가 밝혀졌는지 구분하세요.');
    const action=s.match(/신어버린|신어버렸다|입고|입었다|입었더니|걸치고|걸쳤다|걸친|갈아입|신었다|앉으면|걸으면|열어보니|꺼내니|찍자|나눠보니|가려질까/)?.[0];
    if(action)add('눈에 보이는 행동',action,'‘'+action+'’ 대목에서 인물의 동작이 보입니다. 사진에서 무엇과 무엇을 함께 볼 수 있는지 확인해 보세요.',
        '‘'+action+'’ 대목에 맞는 실제 장면을 고르고, 사진만으로 알 수 없는 의도는 덧붙이지 마세요.');
    const quote=s.match(/["“‘「][^"”’」]{3,55}["”’」]/);
    if(quote)add('한마디로 잡은 장면','인용','인용 부호 안의 한마디가 어떤 상황에서 나왔는지 궁금하게 합니다.',
        '실제 발언이라면 말한 사람과 직전 상황을 대조하고 글쓴이의 감상과 분리하세요.');
    const response=s.match(/칭찬|반발|반한|모두가|다들|남들|몰렸|웃음|박수|감탄|놀란|쏟아진/);
    if(response)add('다른 사람의 반응',response[0],'‘'+response[0]+'’ 같은 반응 표현으로 다른 사람이 무엇을 봤는지 묻게 합니다. 실제 여론의 크기는 알 수 없습니다.',
        '관찰한 행동이나 발언을 보여 주고 일부 반응을 전체 의견으로 넓히지 마세요.');
    const boundary=s.match(/누구까지|제외|예외|조건|해당|대상|마감|언제까지|가능할까|수\s*있을까/);
    if(boundary)add('조건에 따라 갈리는 답',boundary[0],'‘'+boundary[0]+'’ 같은 단서를 자기 상황에 적용해 볼 여지가 있습니다.',
        '기준에 드는 경우와 벗어나는 경우를 한 쌍으로 보여 주세요.');
    const trend=s.match(/요즘|최근에|올해|이번\s*시즌|올겨울|올여름/)?.[0];
    if(trend)add('달라진 시점',trend,'‘'+trend+'’처럼 시기를 좁혀 이전과 달라진 점을 찾게 합니다. 한 사례가 유행을 입증하지는 않습니다.',
        '예전과 지금을 같은 조건에서 대조할 자료를 보여 주고 변화가 확인된 범위까지만 적으세요.');
    const question=s.match(/어떻게|무엇|뭐가|왜|누구|어디|무슨|얼마|언제|어떤|어느|몇\s*(?:시|분|명|개)|[가-힣]{1,5}(?:을까|일까|할까|울까|릴까|를까)|\?/);
    if(question){
        const ask=question[0]==='?'?'제목의 질문':'‘'+question[0]+'’';
        add('답을 남긴 질문',ask,ask+'에서 독자가 직접 답을 예상할 여지를 남깁니다.',
            ask+'에 대한 첫 답을 도입에서 주고 그 답을 바꾸는 조건을 뒤에 붙이세요.');
    }
    return shapes;
}

const generic=/^(?:나는솔로|나는솔|나솔|솔로|나는|나솔사계|첫인상|선택|출연자|방송|공개|화제|직업|이상형|연예인|연예|배우|가수|인물|관심|공항패션|결혼식|하객룩|코디|패션|코트|운동화|드레스|원피스|카메라|설정|사용법|사진|스타일|게임|생활|건강|여행|추천|신상|할인|인상|반전|펼쳐진|차이|실제|같은|예상|결과|사용|대상|조건|신청|수령|인기|비교|정보|후기|방법|최신|확인|기준|정리|총정리|이유|사람|우리|금액|가격|기간|예정|출시|공식|방식|때문|이렇게|모두|가장|어느|같은|하는|있는|없는|얼마나|다른|달라진|주목|선수|지원금|대출|보상선수|세금|시즌|준비하|준비하는|관심받는|최저가|명품|이번에|앞두고|후회없는|미리|체크|인기있|사용하는|알아보|살펴보|\d+.*|[가-힣]+(?:는데|까|했다|했다가))$/;
const actors=/영수|영호|영식|영철|광수|상철|영숙|정숙|순자|영자|옥순|현숙/g;
function subjectOf(title:string,keyword='',category=''):Subject{
    const text=(title+' '+keyword).normalize('NFKC');
    const topic=benchmarkTopic({title,keyword,category});
    const tokens=groupTokens(text.replace(/[·♥→…]/g,' '));
    const details=tokens.filter(t=>/^(공항패션|하객룩|결혼식|공항룩|보상선수|시상식|기자회견|기자간담회|패션쇼|첫인상)$/.test(t));
    const words=tokens.filter(t=>!generic.test(t));
    const solo=topic===SOLO_TOPIC;
    return {
        category:topic,words,details,
        seasons:solo?[...new Set(text.match(/\d+\s*(?:기(?!사|준|간|록)|번지)/g)?.map(s=>s.replace(/\D/g,'')))]:[],
        cast:solo?[...new Set(text.match(actors)??[])]:[],
        models:key(text).match(/(?:아이폰|갤럭시[a-z]?|갤럭시북|맥북[가-힣]*m|아이오닉)\d+/g)??[]
    };
}

/** Combine only verified public ranking fields from completed KST days. Quarantine conflicting slots. */
export function angleProofs(index:unknown,advisor:unknown,now:number):AnglePool{
    const rows=[...dailyProofs(index,now),...dailyProofs(advisor,now)];
    const owners=new Map<string,string>(),ranks=new Map<string,number>();
    for(const r of rows){
        if(r.rank===null)continue;
        const slot=r.day+'/'+r.rank, post=r.day+'/'+r.url;
        owners.set(slot,owners.has(slot)&&owners.get(slot)!==r.url?'':r.url);
        ranks.set(post,ranks.has(post)&&ranks.get(post)!==r.rank?0:r.rank);
    }
    const unique=new Map<string,Example>();
    const sorted=rows.sort((a,b)=>b.day.localeCompare(a.day)||(a.rank??21)-(b.rank??21));
    for(const r of sorted){
        if(unique.has(r.url)||!safe(r.title)||/^01[016789]\d{7,8}$/.test(r.url.split('/')[3]))continue;
        if(r.rank!==null&&(owners.get(r.day+'/'+r.rank)!==r.url||ranks.get(r.day+'/'+r.url)!==r.rank))continue;
        unique.set(r.url,{reference:r,subject:subjectOf(r.title),shapes:shapesOf(r.title)});
    }
    return [...unique.values()];
}

function sameSubject(a:Subject,b:Subject,common:string[]){
    if(a.category===SOLO_TOPIC||b.category===SOLO_TOPIC){
        if(a.category!==b.category||a.seasons.length!==1||b.seasons.length!==1||a.seasons[0]!==b.seasons[0])return false;
        return a.cast.some(n=>b.cast.includes(n));
    }
    if(a.models.length&&b.models.length&&!a.models.some(m=>b.models.includes(m)))return false;
    const relatedDetail=a.details.some(t=>b.details.includes(t));
    return common.length>=2||common.some(t=>t.length>=3&&(relatedDetail||a.category===b.category&&
        !['기타','이슈','패션','연예','뷰티','스포츠'].includes(a.category)));
}

// If direct comparators are missing, choose a specific editorial contrast, not a random hit.
const contrasts:Record<string,readonly [RegExp,string]>={
    생활경제:[/체감|부담|차이의 크기|조건/,'금액이나 배수의 크기보다 독자의 실제 부담을 바꾸는 기준을 보여 주세요.'],
    주거:[/부담|차이의 크기|조건/,'같은 가격에서도 거주 조건별로 달라지는 비용을 나눠 보여 주세요.'],
    사회:[/조건|차이의 크기|시점/,'발표와 시행을 분리하고 영향을 받는 범위부터 밝히세요.'],
    건강:[/조건|범위|시점/,'일부 사례의 효과를 일반화하지 말고 공식 안내가 적용되는 범위를 밝히세요.'],
    연예:[/시간에 따른 변화|한마디/,'과거에 직접 한 말과 이번에 확인된 행동을 시간순으로 대조하세요.'],
    '나는 솔로':[/눈에 보이는 행동|한마디|다른 결과/,'출연자가 선택한 사람과 그 직후 반응을 같은 회차 안에서 연결하세요.'],
    문화:[/시간에 따른 변화|한마디/,'앞에서 본 장면의 의미가 달라지는 지점을 찾고 결말 공개 범위를 정하세요.'],
    생활:[/개수|행동/,'몇 개를 소개할지보다 독자가 집에서 따라 할 때 달라지는 한 단계를 고르세요.'],
    여행:[/걸린 시간|개수|시간에 따른 변화/,'방문 시간이나 이동 순서가 달라지면 생기는 차이를 확인하세요.'],
    패션:[/행동|다른 결과/,'같은 옷이라도 움직이면서 달라지는 부분을 실제 착장으로 보여 주세요.'],
    뷰티:[/행동|시간에 따른 변화/,'같은 조건에서 사용 전후를 직접 확인할 수 있는 부분만 남기세요.'],
    스포츠:[/기록의 단위|선택지/,'기록 하나를 당시 승부가 갈린 한 장면과 연결하세요.'],
    게임:[/선택지|조건/,'같은 상황에서 다른 선택을 했을 때 생기는 차이를 보여 주세요.'],
    IT:[/선택지|기록의 단위/,'기능이나 사양의 차이가 실제 사용 중 어느 단계에서 드러나는지 짚으세요.'],
    자동차:[/기록의 단위|부담|선택지/,'공식 수치와 실제 주행에서 비교할 조건을 각각 적으세요.'],
};
type Candidate={example:Example;match:Exclude<Match,'none'>;shared:Shape[];terms:string[];contrast?:Shape};
function classify(example:Example,urls:Set<string>,origin:Subject,target:Shape[]):Candidate{
    const {subject,reference,shapes}=example;
    const shared=shapes.filter(s=>s.label!=='답을 남긴 질문'&&target.some(t=>s.label===t.label));
    const terms=origin.words.filter(t=>subject.words.includes(t));
    const category=origin.category===subject.category&&!['기타','이슈'].includes(origin.category);
    const match=urls.has(reference.url)?'same':sameSubject(origin,subject,terms)?'topic':category?'category':'structure';
    const contrast=shapes.find(s=>contrasts[origin.category]?.[0].test(s.label));
    return {match,example,shared,terms,contrast};
}
const order={same:0,topic:1,category:2,structure:3};
function compare(a:Candidate,b:Candidate){
    return order[a.match]-order[b.match]||b.terms.length-a.terms.length||b.shared.length-a.shared.length||
        Number(!!b.contrast)-Number(!!a.contrast)||
        Number(!!b.example.shapes.length)-Number(!!a.example.shapes.length)||
        b.example.reference.day.localeCompare(a.example.reference.day)||(a.example.reference.rank??21)-(b.example.reference.rank??21);
}

export function compareHomeAngle(pool:AnglePool,story:Story,proposedTitle=''):HomeAngleProof{
    const urls=new Set([story.url,...(story.urls??[])].map(canonicalPostUrl).filter((s):s is string=>!!s));
    const origin=subjectOf(story.title,story.keyword,story.category);
    const proposed=proposedTitle||story.title;
    const target=safe(proposed)?shapesOf(proposed):[];
    const best=pool.map(ex=>classify(ex,urls,origin,target)).sort(compare)[0];
    if(!best)return {match:'none',pattern:'비교 사례 미확인',lesson:'최근 7일의 홈판 기록에서 비교할 만한 제목을 확인하지 못했습니다.',
        difference:'원문에서 독자의 예상이 바뀌는 행동이나 조건을 먼저 찾으세요.'};
    const {match,example:{reference,shapes},shared}=best;
    const frame=match==='structure'?shared[0]??best.contrast??shapes[0]:shapes[0];
    const opening={same:'원문 주소가 일치합니다.',topic:'소재가 겹치는 다른 글입니다.',category:'같은 분야의 다른 글입니다.',
        structure:'다른 분야 · 구성만 참고'+(shared.length?' — 닮은 구성입니다.':' — 대조 사례입니다.')}[match];
    const fresh=target.find(t=>t.label!=='답을 남긴 질문'&&!shapes.some(s=>s.label===t.label))??target[0];
    const contrast=match==='structure'&&!shared.length&&fresh?.label==='답을 남긴 질문'?contrasts[origin.category]?.[1]:undefined;
    const use=key(proposed)===key(reference.title)?'제목이 겹칩니다. 같은 사건의 다른 질문이나 조건을 고르세요.':
        contrast??fresh?.use??contrasts[origin.category]?.[1]??'첫 문단에서 제목에 나온 대상과 확인할 장면을 바로 연결하세요.';
    return {match,reference,pattern:frame?.label??'주제 중심 제목',
        lesson:frame?.lesson??'제목에서 확인되는 소재와 본문을 읽어야 알 수 있는 내용을 나눠 보세요. 제목만으로 반응 원인은 알 수 없습니다.',
        difference:opening+' '+use};
}
