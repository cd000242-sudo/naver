import { compileBrief, readerSources } from './goldenReader.mjs';
import { planAngle } from './goldenGapAngle.mjs';

// Used only for stable display ordering, never for scores, grading or access.
// The account identifier stays inside the signed-in parent.
export function memberBucket(id){
  if(!id)return 0;
  let h=2166136261;
  for(const c of String(id))h=Math.imul(h^c.codePointAt(0),16777619);
  h=Math.imul(h^(h>>>16),0x85ebca6b);
  return ((h^(h>>>13))>>>0)||1;
}
const pick=(id,day,tag,n)=>memberBucket([id,day,tag].join('|'))%n;
function displayOrder(rows,id,day,group){
  if(!id||rows.length<2)return rows;
  return rows.map(row=>({row,slot:memberBucket([id,day,group,row.keyword,row.niche].join('|'))}))
    .sort((a,b)=>a.slot-b.slot).map(entry=>entry.row);
}
function withinBands(rows,id,day,band){
  const bands=new Map();
  for(const row of rows){
    const key=band(row);
    if(!bands.has(key))bands.set(key,[]);
    bands.get(key).push(row);
  }
  return [...bands].flatMap(([key,items])=>displayOrder(items,id,day,key));
}
const dated=r=>['calendar','event'].includes(r.kind)?r.kind:'demand';
export function arrange(rows,id,day){
  if(!id)return rows;
  return withinBands(rows,id,day,r=>r.state?r.state+':'+dated(r):r.tier+':'+r.source);
}
export function tomorrowOrder(pool,id,day,state=()=> 'unknown'){
  // Keep opening queries inside the published set, even on a different account.
  const deferred=[];
  const grouped=pool.slice(0,15).map(item=>({item,grade:state(item)})).filter(({item,grade},i)=>{
    if(i<10||grade!=='unknown')return true;
    deferred.push(item);
    return false;
  });
  const first=['open','busy','unknown','pending'].flatMap(grade=>
    withinBands(grouped.filter(x=>x.grade===grade).map(x=>x.item),id,day,dated));
  return [...first,...deferred,...pool.slice(15)];
}

// A second independently observed question can only replace the first if its
// evidence survives the same title checks. Never alter a narrower comparison
// that explicitly required two supporting signals.
const flat=s=>String(s||'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
function alternative(item,id,day){
  const a=item.angle;
  if(a.secondary||a.narrowed||item.state)return item;
  const sources=readerSources(item);
  if(sources.length<2)return item;
  const options=[item],seen=new Set([a.terms]);
  for(const s of sources.slice(0,8)){
    const only={keyword:item.keyword,topic:item.topic,kinTop:s.question?[s.question]:[],
      subKeywords:s.volume?[{keyword:s.text,searchVolume:s.volume}]:[]};
    const next=planAngle(only,item.titles);
    if(!next.confidence||next.mentions>(item.tier==='priority'?1:2)||seen.has(next.terms)||
       next.title===a.title||item.titles.some(t=>flat(t)===flat(next.title)))continue;
    seen.add(next.terms);
    options.push({...item,angle:next});
  }
  return options[pick(id,day,'question:'+item.keyword,options.length)];
}

// Writing assignments use only the topic already checked in both samples.
// The extra comparison is an instruction for the writer, never a factual claim.
const assignments=[
  [/취사.*조리.*버너/,[
    [/공용|취사장|조리실/,'자리에서 취사할 수 있을까? 공용 취사장과 비교하기','내 자리와 공용 시설에서 가능한 조리 방식은 어떻게 다를까요?',
      '배치도에서 내 자리와 공용 시설을 먼저 찾고, 각 구역의 취사 안내를 비교해 보겠습니다.',
      '자리에서 공용 시설까지','관리 주체의 배치도와 이용 수칙을 대조해 구역별 허용 범위를 나눠 적으세요.'],
    [/화기|일시 제한|금지 기간/,'취사 장비 챙기기 전, 방문일 공지 확인법','평소 이용 수칙 외에 예약한 날에만 적용되는 제한이 있을까요?',
      '평소 이용 안내와 방문할 날짜의 공지에 적힌 장비 제한을 함께 확인해 보겠습니다.',
      '방문 날짜와 적용 구역','최근 공지의 적용 기간과 대상 구역을 예약 내역에 대조하고, 불확실한 항목은 관리 사무소에 확인하도록 안내하세요.']]],
  [/보호자.*동반 비용.*가족 요금/,[
    [/동반 입장|참여 비용|동반만/,'같이 들어갈 때와 직접 딸 때 비용이 다를까?','아이 옆에서 지켜보기만 하는 어른도 체험권이 필요한가요?',
      '아이만 체험하는 경우와 가족이 같이 참여하는 경우를 예약 화면에서 비교해 볼게요.',
      '동반만 할 때의 비용','농장별로 단순 입장과 체험 참가를 구분하는지 살펴보고 실제로 판매하는 선택지만 비교하세요.',
      ['구경하는 어른이 고를 표','아이 표를 고정하고 동반 입장권과 체험권의 차액을 비교합니다. 별도 입장권이 없다면 대체 가능한지 확인할 연락처를 붙이세요.']],
    [/두 명|연령별|가족 구성/,'어른 한 명 더 가면 예약은 몇 명으로 할까?','아이 한 명에 어른 두 명이 가면 예약할 인원이 어떻게 달라지나요?',
      '아이의 나이와 보호자 수에 따라 예약 인원에 누구를 넣는지 한 칸씩 짚어 볼게요.',
      '보호자 한 명과 두 명 비교','같은 회차와 같은 연령으로 보호자 수만 바꿔 예약 가능 인원과 안내 금액을 비교하세요.',
      ['추가 인원 등록 방법','이미 예약한 경우 인원 변경이 가능한지 운영 안내를 확인하고, 별도 예약이 필요하면 그 절차를 짚어 주세요.']],
    [/아이 둘|형제|자매|다자녀/,'아이 둘에 어른 한 명이면 몇 명분을 끊을까?','어른 혼자 아이 둘을 데려가도 될까요? 보호자 요금은 어떻게 계산할까요?',
      '아이 둘을 데려갈 때는 체험권 개수보다 먼저 확인할 게 있습니다. 보호자 한 사람이 몇 명까지 동반할 수 있는지 살펴볼게요.',
      '아이 둘을 데려갈 때','같은 회차에서 나이가 다른 아이 두 명을 예로 들어 연령별 체험 조건과 보호자 동행 규정을 확인합니다.',
      ['한 사람이 동반할 수 있는 인원','안내에 적힌 인원 기준과 결제 단위를 대조하세요. 명시되지 않은 경우 이용 가능 여부와 요금 모두 확인할 질문으로 남기세요.']],
    [/수확량|포장비|한 팩|용기값/,'어른 표에도 딸기 한 팩이 포함될까?','보호자 요금에 직접 딴 딸기를 가져가는 비용도 들어 있나요?',
      '가격표의 인원과 가져갈 수 있는 딸기의 양을 따로 볼게요. 어느 쪽에 비용이 붙는지 알면 비교가 쉬워집니다.',
      '입장료와 수확 비용','농장의 공식 안내에서 어른 요금에 포함된 체험과 반출 조건을 구분하고 실제 공지한 단위를 그대로 적으세요.',
      ['추가로 가져갈 때의 비용','추가 수확이나 포장 비용이 있다면 안내 금액과 단위를 함께 적습니다. 명시되지 않은 수량이나 무료 제공을 추정하지 마세요.']]]],
  [/주행요금|거리별/,[
    [/반납|정산/,'반납 뒤 주행요금은 어디서 확인할까?','처음 결제한 금액과 반납 뒤 청구액을 어떻게 구분하나요?',
      '예약할 때 본 금액과 반납 뒤 내역을 두 칸에 놓고, 어느 항목에서 차이가 났는지 따라가 볼게요.',
      '앱에서 내 예약 찾기','반납한 예약을 다시 여는 메뉴와 주행요금이 표시된 위치를 화면 순서대로 적으세요.',
      ['처음 견적과 달라진 금액','예약 견적과 반납 명세에서 주행요금과 별도 청구 항목을 구분하세요. 실사용 자료가 없으면 공식 예시임을 밝히세요.']],
    [/근거리|장거리|왕복/,'근거리와 장거리, 왕복 주행료 비교','가까운 곳과 장거리 여행에 같은 차를 빌리면 얼마나 달라질까요?',
      '이번에는 같은 차를 같은 시간만큼 빌리고 왕복 거리만 바꿔 보겠습니다.',
      '거리만 바꾼 두 경로','차종과 대여 시간을 고정하고 짧은 왕복과 긴 왕복의 주행료 계산식을 나란히 적으세요. 구간별 단가와 적용일은 공식 요금표에서 확인하세요.']]],
  [/알레르기.*피부 테스트/,[
    [/피부 시험|피부 테스트/,'피부 테스트 안내는 설명서 어디에 있을까?','처음 개봉하면 피부 시험 안내를 어느 부분에서 찾나요?',
      '처음이라면 혼합 순서보다 설명서에서 피부 시험과 사용 제한 안내를 먼저 찾아보세요.',
      '설명서 사진으로 찾는 주의사항','제품명과 버전이 보이는 포장 사진에 제조사 주의사항 위치를 표시하세요. 시간과 방법은 해당 제품의 공식 설명서를 직접 연결하고 개인 경험으로 안전을 단정하지 마세요.'],
    [/혼합|도포/,'섞기 전 주의사항과 도포 순서 확인하기','섞기 전에 확인할 항목과 바를 때 필요한 준비물은 어떻게 구분하나요?',
      '재료를 꺼냈다면 지금 가진 제품 설명서와 구성품 이름부터 맞춰 보겠습니다.',
      '개봉 전과 사용 직전','구성품 사진과 제조사 설명서의 순서를 대조한 표를 만드세요. 사용 제한을 먼저 표시하고 확인되지 않은 배합법이나 시간을 보태지 마세요.']]],
  [/환불.*해지|자동결제/,[
    [/영수증|결제처/,'결제처별 환불 문의, 영수증에서 찾는 법','어느 곳에 환불을 요청해야 하나요?',
      '앱 이름만으로 결제처를 짐작하기 어렵다면 영수증에 찍힌 이름부터 확인해 보세요.',
      '결제처에 따라 달라지는 창구','개인정보를 가린 영수증 예시에서 결제처 위치를 짚고 각 공식 환불 안내로 연결하세요. 환불 가능 여부를 미리 단정하지 마세요.'],
    [/갱신일|다음 결제/,'다음 결제 전 자동 갱신과 해지 상태 확인법','해지한 뒤 다음 결제가 남아 있는지 어떻게 확인하나요?',
      '해지 버튼을 누른 뒤 어떤 문구가 남아야 하는지, 다음 결제일과 이용 종료일을 나눠 보겠습니다.',
      '해지 전후의 상태 문구','공식 구독 관리 화면에서 다음 결제일과 이용 종료일 위치를 찾아 전후로 비교하세요. 이미 결제된 건의 환불 신청은 따로 구분하세요.']]],
  [/구독.*대여.*구매/,[
    [/재생 버튼|결제 화면/,'구독 중에도 대여료가 붙을까? 재생 화면 확인법','결제하기 전에 구독에 포함되는지 어떻게 확인하나요?',
      '제목을 찾았다면 재생 버튼 옆의 대여·구매 문구부터 함께 읽어볼게요.',
      '재생 직전 확인할 화면','같은 작품과 연도를 기준으로 재생과 별도 결제 표기를 비교하세요. 국내 공식 페이지 주소와 확인일을 붙이세요.'],
    [/대여 기간|시청 기한/,'대여와 구매, 시청 기한은 어떻게 다를까?','주말에 다시 보려면 결제 전에 어떤 조건을 확인해야 하나요?',
      '오늘 결제하고 나중에 재생할 계획이라면 대여 기간과 재생을 시작한 뒤의 시청 기한을 구분해 보세요.',
      '같은 작품의 이용 조건','공식 작품 페이지에서 실제 제공하는 방식만 골라 결제 시점과 재생 시작 시점에 따른 이용 조건을 대조하세요. 표시가 없으면 미확인으로 남기세요.']]],
  [/견적.*문의.*항목/,[
    [/상차림|추가 비용/,'상차림까지 포함될까? 상담 전 확인할 비용','안내받은 금액에 어떤 준비가 포함돼 있나요?',
      '비용을 문의할 때는 총액만 적기보다 어떤 준비가 포함되는지 한 줄씩 나눠 보세요.',
      '포함 항목을 묻는 질문지','공식 안내를 기준으로 포함·별도·직접 준비 세 칸을 만들고 확인하지 못한 항목은 질문으로 남기세요.'],
    [/회당|한 번|전체 비용/,'한 번 비용과 전체 견적을 구분하는 법','서로 다른 견적이 같은 횟수를 기준으로 한 금액인가요?',
      '한 번의 비용인지 전체 일정의 금액인지부터 확인하면 견적을 비교하기 쉬워집니다.',
      '횟수를 맞춘 비교표','공개된 안내에서 기준 횟수와 포함 범위를 확인하고 동일 조건의 비교만 남기세요. 단순 곱셈으로 전체 비용을 추정하지 마세요.']]],
  [/동반 요금|현장 접수.*총비용/,[
    [/현장 접수|매진/,'온라인 예약이 끝났다면 현장 접수도 가능할까?','예약이 마감된 날에도 방문할 방법이 있나요?',
      '예약 달력이 닫힌 날이라면 현장 접수와 취소분 안내가 따로 있는지부터 확인해 보세요.',
      '매진일에 확인할 곳','운영 주체의 공지와 예약 페이지에서 당일 접수, 취소분, 회차별 마감 조건을 찾으세요. 확인되지 않은 입장은 보장하지 마세요.'],
    [/보호자|동반 요금/,'아이와 갈 때 보호자 요금까지 얼마일까?','아이와 보호자가 함께 가면 어떤 비용을 더 확인해야 하나요?',
      '아이 한 명과 보호자 한 명이 방문하는 상황으로 예약 화면의 선택 항목을 짚어 보겠습니다.',
      '가족 구성별 총액','연령 기준과 동반 조건을 공식 요금표에서 확인한 뒤 가족 수를 달리한 예시 두 개를 쓰세요. 체험과 입장 비용을 분리하세요.']]],
  [/촬영일.*사진 날짜|이번 주.*오늘 상태/,[
    [/촬영일|사진 날짜/,'이번 주 모습일까? 사진 촬영일 확인법','지금 보고 있는 사진이 최근 모습인지 알고 싶어요.',
      '오늘 올라온 사진도 찍은 날은 다를 수 있습니다. 촬영일이 적힌 자료부터 살펴볼게요.',
      '사진을 날짜순으로 대조하기','공식 소식의 게시일과 명시된 촬영일을 따로 적고 같은 장소의 최근 모습만 비교하세요.'],
    [/구간|동선/,'방문 전 어느 구간의 사진부터 볼까?','같은 명소 안에서도 어디까지 가야 사진 속 풍경을 볼 수 있나요?',
      '사진에 나온 장소와 실제 입구가 얼마나 떨어져 있는지부터 확인해 보겠습니다.',
      '입구에서 촬영 지점까지','공식 안내도에서 입구와 촬영 위치를 표시하고 촬영일과 개방 여부가 확인된 구간만 소개하세요.']]],
];

const foodComparisons=[
  [/원재료|재료표|재료 차이/,'원재료를 나란히 놓고 비교하는 법','이름이 비슷한 두 음식은 들어가는 재료가 어떻게 다른가요?',
   '이름보다 먼저 두 음식에 실제로 들어간 재료를 나란히 놓고 비교해 볼게요.',
   '두 가지 조리법으로 확인하기','출처를 밝힐 수 있는 조리법을 하나씩 골라 공통 재료와 달라지는 재료를 나눠 적으세요. 특정 가게나 제품의 조리법을 모든 경우로 일반화하지 마세요.'],
  [/식감|맛의 차이|맛 비교/,'맛과 식감은 어떻게 다를까?','어떤 맛과 식감을 원할 때 각각을 고르면 될까요?',
   '두 음식을 고를 때 헷갈리는 맛과 식감을 재료와 만드는 과정에 맞춰 비교해 볼게요.',
   '식감이 달라지는 과정','조리 과정에서 달라지는 단계를 사진이나 설명으로 대조하세요. 직접 먹어본 경험과 조리 자료의 설명을 구분하고, 자료가 없는 맛은 단정하지 마세요.']
];
export function personalize(item,id,day){
  if(!id||item.checkedBy||item.overlap||item.state==='pending'||item.source==='saved'||
    (!item.state&&!item.angle.confidence))return item;
  const row=alternative(item,id,day),a=row.angle;
  const food=/요리|레시피|음식/.test(row.topic)&&/차이$/.test(row.keyword)&&a.terms==='용도 · 선택 · 장단점';
  const options=food?foodComparisons:assignments.find(([pattern])=>pattern.test(a.terms))?.[1];
  if(!options||!a.headings?.length||!a.steps?.length)return row;
  const samples=row.state?[row.base?.titles||[],row.tight?.titles||[]]:[row.titles];
  const key=row.niche||row.keyword;
  const choices=[row];
  for(const [match,suffix,need,lead,heading,instruction,closing] of options){
    if(/동반 비용.*가족 요금/.test(a.terms)&&!/딸기/.test(key))continue;
    const title=key+', '+suffix;
    const limit=row.tier==='priority'?1:2;
    if(title.length>68||samples.some(titles=>titles.filter(t=>match.test(t)).length>limit||
      titles.some(t=>flat(t)===flat(title))))continue;
    const mentions=samples.map(titles=>titles.filter(t=>match.test(t)).length);
    const angle={...a,title,need,lead,
      headings:closing?[a.headings[0],heading,closing[0]]:[heading,...a.headings],
      steps:closing?[a.steps[0],instruction,closing[1]]:[instruction,...a.steps],
      writingFocus:match.source.split('|').join(' · '),focusHits:mentions};
    const updated={...row,angle};
    choices.push(row.state?{...updated,brief:compileBrief({...updated,titles:samples[0]})}:updated);
  }
  return choices[pick(id,day,'writing:'+key,choices.length)];
}
