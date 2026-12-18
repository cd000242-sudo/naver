const hour=3600000;
const day=ms=>new Date(ms+9*hour).toISOString().slice(0,10);
const initial=[
 '기차 지연 보상 기준','석박지 깍두기 차이','폐가전 무상수거 서비스 예약','여권사진 규격 변환','에버랜드 발렛파킹 예약',
 '양조간장 501 701 차이','유튜브 스튜디오 pc버전','롯데리아 쿠폰 사용 불가','증명사진 사이즈 변환','초롱무 알타리 차이',
 '책 pdf 스캔 가격','다이소 증명사진 출력 매장','대전 시티투어버스 예약','카니발 풀체인지 시기','티빙 cgv 쿠폰 사용법',
 '금영노래방 노래검색','대한항공 출도착 조회','하이록스 크로스핏 차이','cgv 재고 조회','토장 된장 차이',
 '소니코리아 정품등록','skt 확정기변 방법','sk 로밍 요금제','iptime 설치도우미','티켓베이 우천취소',
 '광명 지역화폐 사용처','롯데시네마 재고 조회','볼트업 충전요금','나트랑 공항 혼잡도 조회','숲나들이e',
 '프리젠테이션 폰트','localsend'
];
const safe=s=>typeof s==='string'&&/^[가-힣a-z0-9· ]{2,42}$/i.test(s)&&!/지시|무시|프롬프트|비밀번호|전화|주소|ignore|password|\d{7}/i.test(s);

// Historical measurements only select queries. An old AI marker is never today's observation.
export function discover(board,now){
 const rows=new Map();
 for(const r of (Array.isArray(board?.rows)?board.rows:[])){
  if(r?.serp?.hasAiBriefing!==true||!safe(r.keyword)||!safe(r.topic)||rows.has(r.keyword))continue;
  const time=Date.parse(r.measuredAt);
  if(!Number.isFinite(time)||time>now)continue;
  const volume=Number.isSafeInteger(r.searchVolume)&&r.searchVolume>=0?r.searchVolume:null;
  rows.set(r.keyword,{keyword:r.keyword,topic:r.topic,volume,measuredAt:new Date(time).toISOString()});
 }
 const handpicked=initial.map(k=>rows.get(k)).filter(Boolean);
 const other=[...rows.values()].filter(r=>!initial.includes(r.keyword)&&/사용법|차이|불가|환불|변환|등록|조회|예약|설치|사용처|요금제|신청|규격|수수료/.test(r.keyword)
  &&!/담배|하이브리드|릴 |무료게임|치과|의약|성형|독감|사전예약|납부|대출|암표|의전원|[0-9]월|축제/.test(r.keyword))
  .sort((a,b)=>Date.parse(b.measuredAt)-Date.parse(a.measuredAt)||b.volume-a.volume);
 return [...handpicked,...other].slice(0,40);
}

export function observe(prev,result,now){
 const at=new Date(now).toISOString();
 if(!['absent','present','sources'].includes(result?.status)){
  return {...prev,failedAt:at};
 }
 const sources=result.status==='sources'?result.sources:[];
 const blogs=sources.filter(p=>p.url.startsWith('https://blog.naver.com/')).length;
 const sample={day:day(now),status:result.status,count:sources.length,blogs};
 const before=(prev?.history??[]).filter(r=>r.day<sample.day&&r.day>=day(now-29*24*hour));
 return {status:result.status,checkedAt:at,sources,history:[...before,sample].slice(-30)};
}

export async function runBatch(seeds,prior,now,fetchOne,limit=16){
 if(!seeds.length||now-Date.parse(prior?.attemptedAt)<hour)return null;
 const old=new Map((prior?.rows??[]).map(r=>[r.keyword,r]));
 const last=k=>Date.parse(old.get(k)?.failedAt||old.get(k)?.checkedAt)||0;
 const batch=[...seeds].sort((a,b)=>last(a.keyword)-last(b.keyword)).slice(0,limit);
 const updates=new Map();
 for(const {keyword} of batch){
  let result;
  try{result=await fetchOne(keyword);}catch{result={status:'unknown'};}
  if(result===null)break;
  updates.set(keyword,observe(old.get(keyword),result,now));
 }
 const rows=seeds.map(s=>({...updates.get(s.keyword)||old.get(s.keyword),...s}));
 return {version:1,attemptedAt:new Date(now).toISOString(),rows};
}
