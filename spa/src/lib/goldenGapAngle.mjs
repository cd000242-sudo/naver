import { readerPlan, readerSources, evidenceFor } from './goldenReader.mjs';
/** A writing suggestion is a question to research, never a claim about an unseen article. */
const themes = [
  [/서류|증빙|발급/, '필요 서류와 발급처, 제출 전 확인할 것', '어떤 서류를 어디서 받는가', ['공고에서 공통 서류와 대상별 추가 서류를 나눕니다.','발급처와 제출처를 한 줄씩 짝지어 표로 만듭니다.','유효기간·원본 제출 여부를 확인하고 공고 날짜와 원문을 붙입니다.']],
  [/신청|지원금|환급|대상|자격|지원사업|공제/, '신청 대상과 제외 조건, 어디서 갈릴까', '내가 신청 가능한지 판단하는 기준', ['시행 기관의 최신 공고에서 지역·기간·대상을 확인합니다.','조건 한 가지가 다른 두 사례로 해당 여부를 비교합니다.','신청 경로와 준비물을 적고 예외 조항의 원문을 연결합니다.']],
  [/주차|교통|가는법|가는 길|소요시간/, '주차할 곳과 대중교통 동선 비교', '어떤 이동 방법이 편한가', ['목적지의 정확한 입구와 출발점을 지도에 표시합니다.','같은 출발지에서 차와 대중교통으로 가는 경로를 비교합니다.','요금과 운영 시간의 확인일, 혼잡할 때 대안을 덧붙입니다.']],
  [/예매|티켓|좌석|예약|입장/, '예약 방법부터 취소 조건까지', '예약 전 놓치기 쉬운 조건', ['공식 예매처와 오픈 일시를 확인합니다.','선택 화면 순서대로 옵션과 추가 비용을 정리합니다.','변경·취소 기한은 규정 원문과 함께 보여 줍니다.']],
  [/가격|요금|비용|할인|구매처|구독|결제/, '가격 비교 전에 확인할 추가 비용과 조건', '실제로 지불할 금액의 차이', ['비교할 옵션과 기준일을 먼저 고정합니다.','동일한 수량이나 기간으로 환산해 총액을 비교합니다.','할인 종료와 제외 조건을 원문에서 확인합니다.']],
  [/설정|오류|설치|연결|업데이트|안됨|안 돼/, '설정 순서와 막힐 때 먼저 볼 곳', '어느 단계에서 막히는가', ['기기·버전과 증상을 첫 줄에 적습니다.','재현한 절차를 화면 순서대로 정리합니다.','같은 문제가 남을 때 확인할 공식 도움말을 연결합니다.']],
  [/공략|게임|스킬|조합|육성/, '처음 시작할 때 선택 순서와 흔한 실수', '초반 선택에 따라 달라지는 점', ['게임 버전과 시작 조건을 명시합니다.','초반에 자주 갈리는 선택 두 가지를 비교합니다.','선택을 바꾸는 시점과 근거가 된 화면을 보여 줍니다.']],
  [/방송|출연|몇부작|다시보기|공개일|결말|편성|OTT|예고편/i, '공개 일정과 시청 방법, 어디서 확인할까', '언제 어디서 볼 수 있는가', ['제작사·방송사의 공지에서 공개 여부를 확인합니다.','플랫폼별 공개일과 시청 가능 범위를 나눕니다.','예정과 확정 일정을 구분하고 확인일을 남깁니다.']],
  [/성분|증상|질환|건강|치료|부작용/, '공식 자료를 읽을 때 확인할 기준', '공식 안내의 적용 범위', ['공공 의료기관의 최신 안내에서 대상과 범위를 확인합니다.','비슷한 용어의 차이를 원문과 함께 설명합니다.','개인 진단·처방을 피하고 전문 상담이 필요한 경우를 안내합니다.']],
  [/비교|차이|장단점|사이즈|옵션|추천|모델/, '어떤 차이가 선택을 바꿀까', '조건별 선택 기준', ['비교 대상을 정확한 명칭과 함께 고정합니다.','같은 항목을 기준으로 차이점을 표로 보여 줍니다.','사용 조건별로 선택이 바뀌는 이유를 사례로 설명합니다.']],
];
// The lines correspond to the reader tasks above. Specific words beyond the
// base query are required before attaching the evidence to an editorial idea.
const frames=[
  [/서류|증빙|발급/, '서류를 준비하기 전에 공통으로 내는 것과 내 상황에만 필요한 것을 나눠 볼게요.', ['누구에게 필요한 서류인가','어디서 발급받아 어디에 내나','유효기간과 원본 제출 여부']],
  [/대상|자격|조건|제외|중복/, '내가 대상인지 헷갈린다면 조건이 하나만 다른 두 경우를 비교해 보세요.', ['대상 판정 기준일','신청할 수 있는 경우와 제외되는 경우','신청 경로와 준비물']],
  [/주차|동선|대중교통|가는길|가는법/, '차를 가져가도 될까요? 주차장에서 입구까지 걷는 시간도 포함해 대중교통과 비교해 봅니다.', ['주차장에서 실제 입구까지','같은 출발지에서 대중교통으로 가면','만차일 때 대안과 요금']],
  [/취소|환불|변경/, '예매 후 일정이 바뀌면 언제까지 취소할 수 있을까요? 결제 전에 확인할 기준을 정리합니다.', ['예약처와 예매 일정','좌석과 결제 조건','취소 시점별 환불 조건']],
  [/추가비|총액|할인|가격차|요금비교|계산/, '표시된 금액과 실제 지출이 같을까요? 같은 조건에서 추가 비용까지 합쳐 봅니다.', ['같은 조건으로 맞추기','선택지별 최종 결제액','할인 종료 후 달라지는 금액']],
  [/오류|실패|안될|안됨|해결/, '어느 화면에서 막히는지에 따라 먼저 확인할 항목이 달라집니다. 증상별로 순서를 나눴습니다.', ['문제가 생긴 기기와 버전','막히는 화면부터 따라 하기','해결되지 않을 때 확인할 곳']],
  [/초보|초반|입문|처음/, '처음 시작할 때 무엇부터 선택해야 할까요? 두 가지 경로에서 달라지는 점을 살펴봅니다.', ['시작 조건과 버전','초반 선택지 비교','선택을 바꿀 시점']],
  [/방영일|공개일|시청|편성|일정|다시보기/, '언제 어디에서 볼 수 있을까요? 공개 예고와 실제 시청이 가능한 경로를 나눠 봅니다.', ['공식 공개 공지','플랫폼별 시청 방법','예정과 확정 구분']],
  [/공식|출처|기준|적용범위/, '같은 표현을 보고도 적용 범위를 다르게 이해할 수 있습니다. 공식 자료에서 확인할 문구를 짚어 봅니다.', ['안내의 대상','용어와 적용 범위','개별 확인이 필요한 경우']],
  [/차이|비교|용도|선택|장단점/, '내게 맞는 쪽은 무엇일까요? 같은 조건에서 비교한 뒤 사용 상황에 따라 선택이 바뀌는 지점을 살펴봅니다.', ['비교할 두 가지 선택지','같은 기준으로 맞춘 차이점','어떤 경우에 선택이 달라지나']],
];
const groups=[
  [/맛집|여행/,/동선|휴무|영업시간/,'방문 전 확인할 시간과 이동 동선','어느 시간대에 어떻게 가야 할까'],
  [/영화|드라마|공연|방송|만화|책|음악/,/순서|시리즈|입문/,'처음 접한다면 어디서부터 볼까','입문자가 먼저 알아야 할 배경과 순서'],
  [/패션|뷰티|상품|디자인|인테리어|자동차|IT|요리|육아|반려/,/용도|선택|주의점/,'용도에 따라 달라지는 선택 기준','상황에 따라 달라지는 선택'],
  [/경제|사회|연예|스포츠|이슈/,/경과|일정|발표/,'무엇이 달라졌나, 날짜별 핵심 정리','시점별 변화와 아직 정해지지 않은 점'],
];
const clean=s=>typeof s==='string'?s.trim().replace(/\s+/g,' ').slice(0,140):'';
const list=v=>Array.isArray(v)?v:[];
const key=s=>clean(s).toLowerCase().replace(/\s/g,'');
const matches=(titles,re)=>titles.filter(t=>re.test(t)).length;
const terms=re=>re.source.split('|').join(' · ');
const safe=t=>t.length>=8 && t.length<=75 && !/무조건|확정 수익|보장|최고|내돈내산|직접|써봤|해봤|완치|100%|\d+원|[<>]|https?:/.test(t);
const plainWord=w=>w.replace(/[^가-힣a-zA-Z0-9]/g,'').replace(/(하는|부터|까지|에서|으로|과|와|을|를|의|도|이|가)$/,'');
const skip=/^(필요|안내|정리|비교|무엇|어디|관련|대해|확인|먼저|가능|모음|핵심|정확|기준|위한|보는|방법|실제|알아|제시|제공|해야|절차|내용|소개|추천|보여)$/;
// Only propose a saved title when its concrete wording also appears in a reader problem.
function matchedBrief(kw,solves,suggestions,titles) {
  const needs=solves.map(s=>s.split(/\s*→\s*/)).filter(parts=>parts.length===2 && parts.every(p=>p.length>=4 && safe('작성 제안 내용 '+p)));
  for(const title of suggestions){
    if(!safe(title) || !key(title).includes(key(kw)) || titles.some(t=>key(t)===key(title))) continue;
    for(const [problem,answer] of needs){
      const words=[...new Set(title.split(/\s+/).map(plainWord).filter(w=>w.length>=2 && !skip.test(w) &&
        !key(kw).includes(key(w)) && key(answer).includes(key(w))))].slice(0,4);
      if(words.length<2)continue;
      const mentions=titles.filter(t=>words.some(w=>key(t).includes(key(w)))).length;
      if(mentions>2)continue;
      const second=needs.find(([other])=>other!==problem);
      return {title,angle:words.join(' · '),terms:words.join(' · '),mentions,signal:'검색 의도 분석',
        steps:['첫 문단에서 독자의 고민에 바로 답합니다. “'+problem+'”',
          '본문에서 확인할 내용은 ‘'+answer+'’입니다. 공식 안내나 구체적인 예시를 덧붙입니다.',
          second?'마지막으로 ‘'+second[1]+'’까지 다루고 자료의 확인 날짜를 적습니다.':'적용되지 않는 경우와 확인 날짜를 남기고 원문으로 연결합니다.']};
    }
  }
  return null;
}
const researchRules=[
 [/vod|ott|다시보기/i,/대여|구매|구독/, '구독으로 볼 수 있을까? 대여·구매 조건 비교', '시청 가능한 곳과 별도 결제 여부', ['동명 작품을 구분할 수 있게 작품명과 공개 연도를 적습니다.','공식 제공처에서 구독 포함 여부, 대여료와 시청 기간, 구매 조건을 같은 날짜 기준으로 비교합니다.','공개가 예정된 곳과 지금 재생할 수 있는 곳을 나누고 원문 링크를 붙입니다.']],
 [/사전예약|게임/,/사양|기기|호환/, '내 기기에서 될까? 최소·권장 사양 확인법', '기기별 지원 여부', ['공식 출시 공지에서 지원 플랫폼과 기준일을 확인합니다.','기기별 최소·권장 사양을 나란히 놓고 내 기기의 사양 확인 경로를 표시합니다.','예약 보상 수령 조건과 실제 플레이 가능 조건을 구분합니다.'],true],
 [/렌터카|렌트카|카셰어링/,/주행요금|주행료|주행거리|거리별/, '대여료에 주행요금을 합치면 얼마일까', '이동 거리에 따른 총비용', ['차종·시간·보험 조건을 동일하게 맞춥니다.','공식 요금표로 짧은 거리와 장거리의 예상 금액을 따로 계산합니다.','결제 때 내는 돈과 반납 후 정산하는 항목을 구분합니다.']],
 [/와이퍼/,/차종|규격|호환|어댑터/, '내 차에 맞을까? 교체 전 볼 규격과 호환표', '차종별 호환 조건', ['차종과 연식을 먼저 적습니다.','운전석과 조수석 길이, 연결부 규격을 제조사 표와 대조합니다.','장착이 어려운 조건과 반품 전 확인할 사항을 나눕니다.']],
 [/사전예약/,/보상|지급|수령/, '보상은 언제 어떻게 받을까', '보상 지급과 수령 조건', ['공식 공지의 사전예약 기간을 확인합니다.','플랫폼별로 신청부터 보상 확인까지 순서를 나눕니다.','수령 기한과 계정 제한은 공지에 적힌 범위만 설명합니다.']],
 [/49제|49재/,/문의|항목|포함|별도/, '사찰에 문의할 때 먼저 물어볼 항목', '비용에 포함되는 항목과 별도 준비물', ['공식 안내나 실제 답변으로 확인한 범위를 먼저 밝힙니다.','횟수와 준비물, 포함 비용을 같은 기준으로 비교합니다.','사찰별 차이가 있는 부분은 문의용 질문으로 정리합니다.']],
 [/단점|장단점|후기/,/제약|불편|단점|주의점/, '어떤 상황에서 불편할까', '조건에 따른 불편과 대안', ['어떤 사용 조건을 비교할지 구체적으로 적습니다.','반복해서 언급되는 불편과 특정 조건에서만 생기는 불편을 구분합니다.','직접 확인한 사실과 출처가 있는 사용자 평가를 구별합니다.']],
];
function researched(item,titles) {
  const kw=item.keyword;
  const solves=list(item.enrich?.solves).map(clean);
  const suggestions=list(item.enrich?.actionTitles).map(clean);
  for(const [context,re,text,angle,steps,gameOnly] of researchRules){
    if(!context.test(kw) || matches(titles,re)>2)continue;
    const source=solves.find(s=>re.test(s));
    if(gameOnly && (!source || !/게임/.test(item.topic+' '+kw)))continue;
    if(text.startsWith('보상') && !source && !/게임|보상|혜택/.test(item.topic+' '+kw))continue;
    const title=kw+', '+text;
    if(titles.some(v=>key(v)===key(title)))continue;
    return {title,angle,steps,mentions:matches(titles,re),terms:terms(re),signal:source?'검색 의도 분석':'검색어의 의도'};
  }
  return matchedBrief(kw,solves,suggestions,titles);
}
const standard=(kw,angle)=>[
  '첫 문단에서 ‘'+kw+'’을 찾는 사람이 궁금해할 ‘'+angle+'’에 먼저 답합니다.',
  '확인한 사례 두 개를 같은 기준으로 나란히 설명하고 차이가 나는 지점을 표시합니다.',
  '예외 한 가지와 확인 날짜를 적고 공식 원문이나 직접 확인한 자료를 연결합니다.',
];
export function planAngle(item,titles) {
  const kw=item.keyword;
  const supported=readerPlan(item,titles);
  if(supported)return supported;
  const sources=readerSources(item);
  // Count the proposed angle, not every mention of the base query (e.g. 지원금).
  const detail=[/서류|증빙|발급/,/대상|예외|제외|자격/,/주차|동선|대중교통/,/취소|환불|변경/,/추가 비용|총액|조건|할인 종료/,/막힐|해결|오류|안될/,/초반|초보|실수/,/공개일|시청|일정/,/공식|출처|기준/,/용도|선택|장단점/];
  const options=themes.flatMap(([re,text,angle,steps],index)=>{
    const [intent,intro,headings]=frames[index];
    // A sales or application schedule alone is not evidence of viewing intent.
    if(index===7&&!re.test(kw)&&!/방송|영화|드라마|애니|예능|중계|시리즈|다큐/.test(item.topic+' '+kw))return [];
    const evidence=evidenceFor(sources.filter(s=>intent.test(key(s.text).replace(key(kw),''))),intent);
    const {question,word}=evidence||{};
    const direct=re.test(kw);
    if(!question&&!direct&&!word)return [];
    // Cancellation or change alone is not evidence of a booking.
    if(index===3&&(/사전예약/.test(kw)||!re.test(kw)&&!/공연|콘서트|뮤지컬|연극|축제|전시회|박람회|관람권/.test(kw)))return [];
    return [{re,text,angle,steps,lead:kw+', '+intro,headings,...evidence,terms:terms(detail[index]),mentions:matches(titles,detail[index]),strength:evidence?.confidence||0}];
  });
  const best=options.filter(o=>o.mentions<=2).sort((a,b)=>b.strength-a.strength||a.mentions-b.mentions)[0];
  if(!best?.confidence){
    const custom=researched(item,titles);
    if(custom)return custom;
  }
  if(best)return {title:kw+', '+best.text,angle:best.angle,steps:best.steps,lead:best.lead,headings:best.headings,mentions:best.mentions,terms:best.terms,question:best.question,word:best.word,
    confidence:best.confidence,volume:best.volume,signal:best.question?'지식iN 질문':best.word?'연관 검색어':'검색어의 의도'};
  const [,re,text,angle]=groups.find(([topic])=>topic.test(item.topic)) || [null,/사례|예시|예외/,'실제 사례로 보는 핵심과 예외','실제 사례에서 달라지는 점'];
  return {title:kw+' '+text,angle,steps:standard(kw,angle),terms:terms(re),mentions:matches(titles,re),signal:'카테고리별 작성 제안'};
}
