import { readerPlan } from './goldenReader.mjs';
import { enrichKey } from './keywordEnrich.mjs';
const compact=s=>enrichKey(s).replace(/[^\p{L}\p{N}]/gu,'');
const has=(s,word)=>compact(s).includes(compact(word));
export const validText=s=>typeof s==='string'&&s.trim().length>=2&&s.length<=80&&!/[<>\n\r]|https?:|010[-. ]?\d{4}/i.test(s);
const suggestions=a=>Array.isArray(a)?a.filter(validText):[];
function proposal(niche,title,need,terms,lead,sections,origin){
  return {niche,origin,angle:{title,need,terms:terms.join(' · '),lead,headings:sections.map(x=>x[0]),steps:sections.map(x=>x[1])},matches:terms};
}
const regionNames='서울 부산 대구 대전 인천 울산 광주 제주 제주도 경기 강원 강릉 정동진 속초 양양 논산 포천 양평 여수 당진 수원 경주 창원 전주 춘천 천안 고양 대부도'.split(' ');
export const localTarget=(k,niche)=>regionNames.find(p=>niche.includes(p)&&!k.includes(p));
function placeQuery(keyword,options,source=''){
  return suggestions(options).find(s=>has(s,keyword)&&regionNames.some(place=>s.includes(place)&&(!source||source.includes(place))));
}
function cue(s){return '자동완성에 나온 검색어 ‘'+s+'’';}
function futureTip(k){return '‘'+k+'’ 일정에서 예상한 질문';}
function onsite(niche,label,origin){
  return proposal(niche,niche+' '+label+', 어디에 주차할까? 입구부터 귀가 동선까지',
    '차를 가져가도 될까? 줄을 서는 시간까지 감안해 어디로 몇 시까지 가야 할까?',
    ['주차','입장 마감','막차','귀가','교통 통제'],
    '시작 시간에 맞춰 도착하면 주차장에서 입구까지 걸어갈 시간이 빠집니다. 이동 수단별로 도착할 입구부터 짚어볼게요.',
    [['내 표에 적힌 장소와 시각','예매처와 주최 측 공지에서 날짜·회차·장소를 대조하고 변경 공지를 먼저 적습니다.'],
    ['주차장에서 입구까지','공식 주차장 위치·요금과 실제 입장 게이트를 지도에서 짝지어 보여 줍니다.'],
    ['끝난 뒤 돌아오는 길','마지막 대중교통과 혼잡 시 대안을 확인합니다. 종료 시각이 미정이면 막차 탑승을 장담하지 않습니다.']],origin);
}
export function eventIdea(card,watch,label){
  const k=watch.name;
  const text=[card.title,watch.signal,watch.quote,...card.articles.map(a=>a.title)].join(' ');
  const phrases=suggestions(watch.suggestions).filter(s=>has(s,k)&&compact(s)!==compact(k));
  if(card.kind==='sports'){
    const niche=card.league && !k.includes(card.league)?k+' '+card.league:k+' 경기';
    return proposal(niche,k+', '+label+' 경기 중계와 선발 명단은 어디서 확인할까?',
      '몇 시에 어디서 볼 수 있고, 응원하는 선수가 실제로 나오는지 알고 싶어요.',
      ['선발','명단','중계','출전 여부'],
      '경기 일정과 선발 명단은 발표 시점이 다릅니다. 시작 전까지 확인할 곳을 나눠 볼게요.',
      [['경기 일정','리그 일정표에서 대진과 한국 시각을 확인합니다.'],['시청 경로','공식 중계 편성과 유료 여부를 대조합니다.'],['선발 발표 뒤 바꿀 문장','공식 명단이 나온 뒤에만 출전을 표시하고 확인 시각을 붙입니다.']],futureTip(k));
  }
  if(!/새 코너|첫 방송|방송 직후|예능|드라마/.test(watch.signal+watch.publishAt)&&/공연|콘서트|페스티벌|축제|전시회/.test(watch.signal+watch.quote)){
    const place=placeQuery(k,phrases,text);
    const phrase=place||phrases.find(s=>/콘서트|공연|축제/.test(s));
    const event=/콘서트/.test(text)?'콘서트':/축제/.test(text)?'축제':'공연';
    return {...onsite(phrase||k+' '+event,label+(place?' '+event:''),phrase?cue(phrase):futureTip(k)),venue:true};
  }
  if(/방송|드라마|예능|출연|편성|첫선/.test(watch.signal+watch.quote)){
    const phrase=phrases.find(s=>compact(s).length>compact(k).length+1&&has(text,compact(s).replace(compact(k),'')));
    const show=card.title.match(/['‘“「]([^'’”」]{2,16})['’”」]/)?.[1];
    const niche=phrase||k+' 방송시간';
    const title=niche+(show&&!has(niche,show)?' ‘'+show+'’':'')+', '+label+' 본방 시간과 다시보기 확인법';
    return proposal(niche,title,'예고에 나온 장면이 어느 회차인지, 본방을 놓치면 어디서 볼지 궁금해요.',
      ['방송 시간','본방','다시보기','재방송','회차'],
      '예고를 보고 찾아왔는데 같은 프로그램의 지난 회차만 보이나요? 이번 방송과 지난 영상을 날짜로 구분해 볼게요.',
      [['예고에서 확인된 장면','방송사 공식 예고와 기사 원문에서 등장인물과 예고 내용을 한 문장으로 대조합니다. 결말과 반응은 미리 쓰지 않습니다.'],
      ['방송일과 회차 찾기','방송사 편성표에서 채널·한국 시각·회차를 확인하고 편성 변경 여부를 표시합니다.'],
      ['본방을 놓쳤다면','공식 다시보기와 재방송 경로를 구분합니다. 공개 뒤 해당 회차 링크와 확인한 장면만 갱신합니다.']],phrase?cue(phrase):futureTip(k));
  }
  if(/개봉|컴백|데뷔|발매|출시|공개/.test(watch.signal)){
    const subject=/개봉/.test(watch.signal)?'상영관':/컴백|데뷔|발매/.test(watch.signal)?'발매 시간':'공개 시간';
    const niche=k+' '+subject;
    return proposal(niche,k+', '+label+' '+subject+' 확인법과 공식 공지 보는 곳','예고와 실제로 볼 수 있는 시점을 구분하고 싶어요.',
      [subject,'공식 일정','변경 공지'], '기다리던 소식이 예고된 날입니다. 지금 확인되는 일정과 당일에 열리는 화면을 구분해 보겠습니다.',
      [['무엇이 공개되나','공식 공지와 기사에서 정확한 작품명과 공개 범위를 확인합니다.'],['언제 어디서 보나','한국 시각과 이용 가능한 채널, 예약 필요 여부를 나눕니다.'],['당일 바뀔 수 있는 부분','발표 전에는 미정으로 남기고 실제 이용 링크와 변경 시각을 확인한 뒤 보강합니다.']],futureTip(k));
  }
  return null;
}

// Split only unambiguous, observed place + outing completions. A location
// inside a different query (e.g. cancellation) cannot stand for a new visit.
export function seasonIdeas(row,label,fixed){
  const k=row.keyword;
  if(fixed||!/체험|꽃|단풍/.test(k))return [seasonIdea(row,label,fixed)];
  const places=new Map();
  for(const s of suggestions(row.suggestions)){
    const region=regionNames.find(p=>compact(s)===p+compact(k));
    const key=region==='제주도'?'제주':region;
    if(key&&!places.has(key))places.set(key,s);
    if(places.size===3)break;
  }
  if(!places.size)return [seasonIdea({...row,suggestions:[]},label,fixed)];
  return Array.from(places.values(),s=>seasonIdea({...row,suggestions:[s]},label,fixed));
}
export function seasonIdea(row,label,fixed=false){
  const k=row.keyword,place=placeQuery(k,row.suggestions);
  const origin=place?cue(place):'시즌 일정에서 예상한 질문';
  if(/해돋이|해넘이/.test(k)){
    const dawn=k.includes('해돋이'),sun=dawn?'일출':'일몰';
    const niche=place||k+' 시간';
    return proposal(niche,niche+', '+label+' '+sun+' 시각과 주차장부터 전망 지점까지',
      '몇 시까지 도착해야 해를 볼 수 있을까? 주차하고 걸어갈 시간도 필요해요.',
      [sun+' 시각','주차장','통제','도보','도착 시간'],
      '지도에 나오는 도착 시각은 주차장까지입니다. 해를 볼 지점까지 걸리는 시간도 따로 확인해 볼게요.',
      [['지역별 '+sun+' 시각','한국천문연구원에서 해당 날짜와 지역을 선택한 결과를 캡처하고 기준 지역을 적습니다.'],
      ['주차장부터 실제 조망 지점까지','지자체 공지에서 통제 구간과 셔틀을 확인합니다. 지도에 주차장과 도보 구간을 따로 표시합니다.'],
      ['출발 전 바뀌는 조건','기상 예보와 출입 공지의 확인 시각을 붙이고 통제가 바뀌면 첫 문단부터 수정합니다.']],origin);
  }
  if(/체험|축제|명소|여행|가볼만한곳|무료행사|공연|스키장|온천|나들이|물놀이|해수욕장|벚꽃|단풍/.test(k)){
    const niche=place||k+' 예약';
    if(/꽃|단풍/.test(k)){
      const state=/단풍/.test(k)?'단풍':'개화';
      return proposal((place||k)+' '+state+' 현황',(place||k)+', 이번 주말 '+state+' 상태는? 사진 날짜와 입장료 확인법',
        '지금 가도 볼 수 있을까? 작년 사진과 이번 주 모습을 구분하고 싶어요.',
        ['촬영일','사진 날짜','실시간','이번 주','오늘 상태',state+' 현황',state+' 상황',state+' 상태',state+'율'],
        '사진 속 풍경만으로 이번 주말 모습을 알기는 어렵습니다. 같은 장소에서 언제 찍은 사진인지 먼저 확인해 볼게요.',
        [['촬영일 확인','공식 소식에서 촬영 날짜와 게시 날짜를 구분해 최근 사진의 원문을 연결합니다.'],['어느 구간을 볼까','주요 관람 구간의 상태와 입구까지 동선을 비교합니다.'],['방문 전 점검','방문일 운영 시간, 입장료, 임시 휴무를 공식 안내에서 대조합니다.']],origin);
    }
    const when=fixed?label:'이번 주말';
    if(!fixed&&/체험/.test(k)&&place){
      return proposal(place+' 보호자 요금',place+', 아이와 갈 때 보호자 요금도 따로 낼까?',
        '아이 한 명을 예약하면 함께 들어가는 보호자 비용은 어떻게 계산하나요?',
        ['보호자','동반 요금','동반 비용','가족 요금','성인 요금','부모 입장료','가족 총액'],
        '아이만 체험할 때와 보호자도 참여할 때, 예약 화면에서 골라야 하는 인원부터 짚어볼게요.',
        [['이번 주말 예약이 가능한 곳','지역과 체험명을 확인하고 공식 예약표에 남은 회차와 확인 시각을 적습니다.'],
        ['동반과 참여는 어떻게 다를까','동반 입장과 직접 참여를 구분하고 나이별 보호자 동행 조건을 공식 안내와 대조합니다.'],
        ['두 가족의 총액 비교','같은 회차에 아이 한 명과 보호자 한 명 또는 두 명일 때를 표로 비교합니다. 요금 표기가 없으면 무료로 추정하지 않습니다.']],
        origin+' · 보호자 요금은 방문 전 확인할 질문');
    }
    return proposal(niche,(place||k)+', '+when+' 당일 예약이 될까? 아이와 갈 때 드는 총비용',
      '지금 예약할 수 있는지, 보호자까지 몇 명분을 결제해야 하는지 알고 싶어요.',
      ['당일 예약','현장 접수','보호자','총비용','동반 요금'],
      '아이 한 명 가격만 보고 정하기 전에 보호자 비용과 '+when+' 예약 가능 여부부터 확인해 볼게요.',
      [[when+' 운영 여부','공식 일정에서 행사 기간과 예약 가능한 회차를 대조합니다. 미개장이나 매진이면 먼저 밝힙니다.'],
      ['두 가족의 결제액 비교','어른 1명과 아이 1명, 어른 2명과 아이 1명의 요금을 비교하고 연령별 무료 조건을 적습니다.'],
      ['예약이 끝났다면','현장 접수와 취소표 공지, 주차비를 확인하고 예약 원문을 남깁니다.']],origin);
  }
  if(/선물|케이크/.test(k))return proposal(k+' 당일 구매',k+', 내일 받을 수 있을까? 매장 수령과 주문 마감 확인법',
    '하루 남았을 때 매장에서 직접 받을 수 있는지 알고 싶어요.',['당일 수령','매장 수령','주문 마감','재고 확인'],
    '주문 가능 표시와 실제로 받을 수 있는 시각을 구분해 보겠습니다.',
    [['필요한 시각','날짜와 수령할 지역을 정합니다.'],['매장별 차이','수령 지점, 주문 마감, 남은 선택지를 같은 시각에 확인합니다.'],['헛걸음 줄이기','재고 확인 메뉴와 취소 가능 시각을 공식 페이지에서 짚어 줍니다.']],origin);
  return null;
}

export function filmName(keyword){
  return /영화\s*ott$/i.test(keyword)?compact(keyword.replace(/영화\s*ott$/i,'')):'';
}
export function demandIdea(row){
  const a=readerPlan(row,[]);
  const k=row.keyword;
  const work=filmName(k);
  if(!a&&work&&Array.isArray(row.kinTop)){
    const queries=row.kinTop.map(q=>q?.title).filter(s=>validText(s)&&has(s,work));
    if(queries.some(s=>/극장판/.test(s))&&queries.some(s=>/애니|시리즈/.test(s))){
      return proposal(k+' 공개일',k.replace(/ott$/i,'OTT')+', 시리즈와 극장판 공개일은 어떻게 구분할까?',
        '검색하면 애니메이션이 뜨는데 극장에서 본 영화도 지금 볼 수 있을까요?',
        ['시리즈와','애니와','극장판 공개일','극장판 OTT 공개일','극장판 구분'],
        '검색 결과에 익숙한 그림이 보여도 찾던 영화가 맞는지 먼저 확인해 보세요. 회차가 있는 시리즈와 극장판을 구분해 공개 상태를 살펴볼게요.',
        [['시리즈와 영화 구별하기','작품 상세에서 부제, 제작 연도, 상영 시간, 회차 표시를 대조합니다.'],['극장판 공개일 확인','배급사 공지와 플랫폼의 영화 상세 주소를 따로 확인합니다. 일정이 없으면 예상 날짜를 쓰지 않습니다.'],['지금 볼 수 있는 방법','상영관, 개별 대여, 구독 포함 여부를 나눠 현재 이용 가능한 경로만 연결합니다.']],
        '같은 작품의 극장판과 애니메이션 시청에 관한 지식iN 질문');
    }
  }
  if(!a && /영화|드라마|방송/.test(row.topic)&&/ott|vod|다시보기/i.test(k)){
    return proposal(k+' 공개일',k+', 지금 볼 수 있을까? 공개일과 대여 조건 확인법',
      '오늘 바로 재생되는지, 공개 알림만 신청할 수 있는지 구분하고 싶어요.',
      ['재생 가능','알림 신청','대여 기간','구독 포함'],
      '검색 결과에 작품이 떠도 바로 볼 수 있는지는 재생 화면에서 확인해야 합니다. 같은 제목의 다른 작품을 먼저 걸러 볼게요.',
      [['어떤 버전인지','제작 연도와 출연진, 더빙·자막 지원 여부를 공식 작품 정보에서 확인합니다.'],['예정과 공개의 차이','공개 공지와 실제 재생 버튼을 구분하고 확인한 날짜를 붙입니다.'],['구독으로 볼 수 있나','공식 제공처의 구독 포함 여부와 별도 대여료를 표로 비교합니다.']],futureTip(k));
  }
  if(!a&&/쿠폰.*발급/.test(k)){
    return proposal(k+' 안됨',k.replace(/^cgv\b/i,'CGV')+', 쿠폰함에 안 보일 때 확인할 세 가지',
      '쿠폰을 받아야 하는데 앱에서 안 보여요. 대상에서 빠진 건지 직접 받아야 하는지 알고 싶어요.',
      ['안 보일','안 보이','안 뜨','안뜸','없을 때','미지급','발급 오류','재발급'],
      '쿠폰이 안 보일 때는 발급 대상과 실제로 담기는 위치를 차례로 살펴보세요.',
      [['누가 받을 수 있나','공식 혜택 페이지의 대상과 날짜부터 확인합니다.'],['어디에서 받나','자동 지급과 직접 발급을 구분하고 로그인 후 메뉴를 순서대로 보여 줍니다.'],['그래도 보이지 않는다면','계정과 사용 이력을 확인하는 위치, 공식 문의처를 안내합니다.']],'발급 검색어에서 예상한 질문');
  }
  if(!a)return null;
  const niche=a.word||row.keyword+' '+a.terms.split(' · ')[0];
  return {niche,origin:a.question?'실제 질문 · '+a.question.title:'관련 검색 수요',angle:a,matches:a.terms.split(' · ')};
}
