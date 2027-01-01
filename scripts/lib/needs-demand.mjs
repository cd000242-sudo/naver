// Only observed wording may qualify a topic. No synthetic searches and no conversion-rate predictions.
const compact = s => s.normalize('NFKC').toLowerCase().replace(/\s/g, '');
const identity = s => compact(s).replace(/[^가-힣a-z0-9]/g, '');
const day = 86400000;
const reject = /@|(?:\d[ .-]*){7}|https?:|카톡|오픈채팅|전화번호|연락주세요|무료나눔|광고문의|보장합니다|팔아요|판매합니다|대리구매|인증번호|불법|사기|신고방법|직원모집|알바|구인|구직|중고판매|취업|자격증|채용|면접|창업|모집글|사장님들|노하우공유|지원금신청|경찰|고소|고발|배상청구|환불거부|무단|해킹|비밀번호|정품크랙|병역|자살|성인용|개인회생|급전|재택부업|사진첨부|<\/?/i;
const patterns = [
  ['quote', /견적(?!서자동|서만들)|출장비|추가비용|추가금|단가|공임비|시공비|제작비|수리비|설치비|수강료|진료비|수수료/],
  ['booking', /예약|당일가능|빈자리|대관|입실시간|단체석|방문가능|야간진료|주말진료/],
  ['trial', /무료체험|체험수업|체험신청|시범수업|시연(?!결)|데모신청|샘플제작|샘플주문|체험권/],
  ['buy', /구매|구입|주문(?!관리)|납품|발주|도입|가입비|정기구독|구독료|이용권|계약전|결제전|요금제|대량구매|렌탈|대여/],
  ['quote', /비용|가격|얼마(?:예요|죠|나요|정도|인가|일까|면|에|쯤|인지|나오|$)|금액|요금|최저가|총액|비싸|비싼|저렴/],
  ['ask', /업체추천|상담|문의|의뢰|맡기|맡길|찾습니다|찾고있|잘하는곳|어디서|어디가|어디에|업체선정|소개좀|출장가능/],
  ['buy', /비교|추천|고르는법|선택기준|어떤게좋|어느게좋|어떤걸|괜찮은곳/],
];
const afterSale = /(?:구매|구입|주문|예약|결제|계약|신청|체험|의뢰|맡김)(?:한?후|한뒤|하고나서|했|완료|내역|실패|오류|문제|불가|안됨|변경|정정|중복)|중복예약|예약성공|보상|예약금환급|맡겼는데|반품|오류|구매자변심|취소|해지|환불|위약금/;
const seller = /용도변경|얼마(?:정도|를|나|씩)?받|견적.{0,6}받아야|판매자|판매중|판매하려|판매하고|사업자등록|사업시작|사업자업종|업태문의|세금처리|세무처리|종합소득세에|알바|만드는법|자체개발|부가가치세면세|수익인증|중고거래|미성년|미자혼자/;
const unsafe = /[<>\p{Cc}\p{Cs}\p{Cf}\u2028\u2029]|www\.|오픈톡|계좌번호|텔레그램|상세주소|주민등록|이전지시|ignoreprevious|(?:아이디|연락처|주문번호|인증코드|주소|이름|성명)[:=]|(?:동|읍|면|리)\d+-\d+번지|동\d+호|번길\d+/iu;
export const unsuitable = s => /[ᄊᄉ]ᄇ|씨발|시발(?!점|역|행)|개새끼|병신|좆/.test(compact(s).replace(/[^\p{L}]/gu,''));
const safe = (s, max) => typeof s==='string' && s.length>0 && s.length<=max && !unsuitable(s) &&
  !unsafe.test(s) && !unsafe.test(compact(s)) && compact(s).replace(/\D/g,'').length<7 && !reject.test(compact(s));
const unrelated = /치앙마이|노쇼|뜻$|가챠|무료나눔|재판매|일할때|법적대응|과다청구|입금받은|누가(?:책임|부담|내야)|비용은누가|수리비부담|신청했|변경문의|미사용.{0,8}이용권|과외교습|자체제작|배선문의|설치법문의|고수님들|책정방법|고지안함|출고안되|연말정산/;
const blocked = s => afterSale.test(s) || seller.test(s) || unrelated.test(s);
export function intentOf(value) {
  const text = compact(value);
  if (blocked(text) || unsuitable(text)) return null;
  if (reject.test(text) || /취소|해지|위약금|결제오류|구독취소|환불|폐업|분쟁|오류해결|예약변경|결제취소|중고거래|내역조회|수익인증|변경가능|예약금반환|뜻$|청소년|미성년|미납|신고해야|고객관리|관련법률상담|취소수수료|세액공제|소득공제|회계처리|대리납부|구매팀|저작권|영수증발급|얼마로받|배상책임|강제집행|개인간거래/.test(text)) return null;
  for (const [intent, pattern] of patterns) {
    const signal = text.match(pattern)?.[0];
    if (signal) return {intent, signal};
  }
  return null;
}

const safeUrl = /^https:\/\/kin\.naver\.com\/qna\/detail\.naver\?(?:dirId=\d{1,16}&)?docId=([1-9]\d{0,15})$/;
const noise = {
    software: /닌텐도|스위치게임|플레이스테이션|플스|게임기|스팀게임|ps[45]|조립컴|소프트웨어학|대학생|크랙|정품키공유|현질|교육비/,
    development: /개발자|개발공부|훈련|진로|학습|수강|진학|비전공|관련법률/,
    automation: /구매통합|게임|인강|교육수강|유튜브강의/,
    window: /앞유리|차유리|뒷유리|전면유리|자동차|아우디|현대차|모델[3ys]/,
    boiler: /집주인|세입자|연결선|배선방법/,
    fitness: /철거|시공|중고|양도|임대|청소|간판|매매|창업|기구구매|신고|끊었는데|공제/,
    beauty: /쌍수|수술|성형|부작용|창업|취직/,
    stay: /일본|대만|도쿄|해외|오사카|항공권|여권|태국|베트남|치앙마이|방콕|지브리|가르다호수|유럽|싱가포르|하노이|다낭|후쿠오카|홍콩|필리핀|중복예약/,
    dental: /발치후|복용|치료후|먹어|통증|의료사고|의학적|실비|과잉진료/,
    estate: /특수관계|계약이후|퇴거|퇴실|중도해지|이사|방빼|집빼|가등기|매매예약|전입신고|계약전용|집주인|임대인|내용증명|미납|분쟁|이자율|연체|대출|소송|반환|손해배상/,
    photo: /카메라대여|카메라추천|렌즈추천/,
    cafe: /보관|유통기한|구매후|소비기한/,
};
const relevant = (trade, text) => trade.match.test(compact(text)) && !trade.exclude.test(compact(text)) &&
  !blocked(compact(text)) && !reject.test(compact(text)) && !noise[trade.id]?.test(compact(text));
function buyingIntent(trade, raw) {
  const direct=intentOf(raw);
  if(direct)return direct;
  const normalized=compact(raw);
  // Require a concrete task or product descriptor, even for early comparison signals.
  const signals={
    blogtool:/분석프로그램|분석도구|분석사이트|자동화프로그램|글쓰기프로그램|쓰기좋은/,
    online:/사이즈표|배송비|실측사이즈|당일출고|선물포장가능|도착예정/,
    estate:/매물찾|방문전|집보러|관리비포함|중개보수|월세시세|전세시세|집구하기/,
    software:/기업용|사용인원|기기변경|동시사용|라이선스이전/,
    automation:/엑셀외주|매크로외주|자동화프로그램|주문관리프로그램|외주제작/,
  };
  if(!signals[trade.id]||/해지|환불|오류|취소|사기|불가|변경가능|중고|알바|지원금/.test(normalized))return null;
  const signal=normalized.match(signals[trade.id])?.[0];
  return signal ? {intent:'ask',signal} : null;
}
// Match the actual product or task. A broad industry match alone does not support the seed.
const concept = s => identity(s).replace(/소프트웨어/g,'프로그램').replace(/라이센스/g,'라이선스')
  .replace(/자동차/g,'차량').replace(/컴퓨터/g,'pc').replace(/어플/g,'앱').replace(/웹사이트/g,'홈페이지')
  .replace(/화장실/g,'욕실').replace(/샷시/g,'샤시').replace(/음식점/g,'식당').replace(/헤어샵/g,'미용실')
  .replace(/피티/g,'pt').replace(/교환/g,'교체').replace(/가격|견적|요금/g,'비용').replace(/막힘|막혀|막힌/g,'막')
  .replace(/뚫는|뚫기/g,'뚫').replace(/자동화/g,'자동').replace(/교체|수리/g,'수리');
function supports(keyword, title) {
  const text=concept(title);
  if (text.includes(concept(keyword))) return true;
  return keyword.trim().split(/\s+/).filter(s=>!/^추천$/.test(s)).every(part=>text.includes(concept(part)));
}
const measurable = r => r.kind==='search' || identity(r.question).includes(identity(r.keyword));
export function measure(trade, seed, suggestions, questions, now) {
  const terms = new Map();
  for (const word of suggestions || []) {
    if (!safe(word,55)) continue;
    const key = identity(word);
    if (key.length >= 3 && word.length <= 55 && relevant(trade, word) && !terms.has(key)) terms.set(key, word);
  }
  const source = {seenAt:now, firstSeenAt:now};
  const searches = Array.from(terms, ([id, keyword]) => {
    const intent = buyingIntent(trade,keyword);
    return intent ? [{id:'search:'+id,kind:'search',keyword,autocomplete:keyword,...source,...intent}] : [];
  }).flat();
  const matches = (questions || []).flatMap(({title,url}) => {
    if (!safe(title,100) || typeof url!=='string' || !safe(seed,55)) return [];
    const docId = url.match(safeUrl)?.[1];
    if (!docId || !relevant(trade,title) || title.length < 6 || title.length > 100) return [];
    const intent = buyingIntent(trade,title);
    if (!intent) return [];
    const exact = [...terms.values()].filter(word=>identity(title).includes(identity(word)))
      .sort((a,b)=>b.length-a.length)[0];
    if (!exact && !supports(seed,title)) return [];
    const keyword = exact || seed;
    return [{id:'kin:'+docId,kind:'kin',keyword,question:title,url,...intent,...source,
      ...(exact ? {autocomplete:exact} : {})}];
  });
  return [...matches,...searches];
}

// Recent explicit requests beat generic browsing. Only compare search counts for the same evidence tier.
const strength = r => /견적|예약|시연|상담|의뢰|구매|주문|납품|도입|발주|업체추천|체험|대관|샘플|찾습니다/.test(r.signal)
  ? 3 : /추천|비교|어디|어떤|얼마|괜찮|선택/.test(r.signal) ? 1 : 2;
function prioritize(a,b,now) {
  const age = r => Math.max(0,(now-Date.parse(r.seenAt))/day);
  const tier = r => strength(r) - (age(r)>14 ? 2 : age(r)>7 ? 1 : 0);
  const level = r => r.kind==='kin' ? (r.autocomplete ? 3 : 2) : 1;
  return tier(b)-tier(a) || level(b)-level(a) || Math.floor(age(a))-Math.floor(age(b))
    || (b.volume||0)-(a.volume||0) || b.seenAt.localeCompare(a.seenAt) || a.id.localeCompare(b.id);
}

const validTime = s => typeof s==='string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(s) && Number.isFinite(Date.parse(s));
function recheck(trade, previous) {
  if (!Array.isArray(previous)) return [];
  return previous.flatMap(r=>{
    if (!r || !validTime(r.seenAt) || !validTime(r.firstSeenAt) || Date.parse(r.firstSeenAt)>Date.parse(r.seenAt)
        || !safe(r.keyword,55) || !relevant(trade,r.keyword)) return [];
    const search = r.kind==='search';
    if (!search && r.kind!=='kin') return [];
    const ac = r.autocomplete===r.keyword ? [r.keyword] : [];
    if (search && !ac.length) return [];
    const kin = search ? [] : [{title:r.question,url:r.url}];
    const fresh = measure(trade,r.keyword,ac,kin,r.seenAt).find(x=>x.id===r.id && x.kind===r.kind);
    if (!fresh || fresh.keyword!==r.keyword) return [];
    return [{...fresh,firstSeenAt:r.firstSeenAt,volume:r.volume,volumeAt:r.volumeAt}];
  });
}

export function mergeRows(previous, additions, stamp) {
  const now=Date.parse(stamp);
  const byId = new Map();
  for (const r of [...previous,...additions]) {
    const seen=Date.parse(r.seenAt);
    if (!(seen<=now && now-seen<=30*day)) continue;
    const old=byId.get(r.id);
    if(old && old.seenAt>r.seenAt) continue;
    const priorVolume = old && old.keyword === r.keyword && old.volumeAt && measurable(r)
      ? {volume:old.volume,volumeAt:old.volumeAt} : {};
    const {volume,volumeAt,...rest}=r;
    const age=now-Date.parse(volumeAt);
    const current=measurable(r)&&Number.isSafeInteger(volume)&&volume>=0&&validTime(volumeAt)&&age>=0&&age<7*day ? {volume,volumeAt} : priorVolume;
    byId.set(r.id,{...rest,...current,firstSeenAt:old?.firstSeenAt||r.firstSeenAt});
  }
  const seenTitles=new Set();
  const ranked=[...byId.values()].sort((a,b)=>prioritize(a,b,now)).filter(r=>{
    const norm=identity(r.question||r.keyword);
    if(seenTitles.has(norm))return false;
    seenTitles.add(norm);
    return true;
  });
  // Spread the leading positions across choices instead of repeating the same keyword and intent.
  const groups=new Set();
  const leading=ranked.filter(r=>{
    const key=identity(r.keyword)+'/'+r.intent;
    if(groups.has(key))return false;
    groups.add(key);
    return true;
  });
  return [...leading,...ranked.filter(r=>!leading.includes(r))].slice(0,64);
}

export const sequence = (trade, slot, count) => Array.from({length:Math.min(count,trade.seeds.length)},
  (_,i)=>trade.seeds[(slot+i)%trade.seeds.length]);

async function collect(trade, old, io, count, now, stats) {
  const {id,context,ask,proof}=trade;
  const slot=Number.isSafeInteger(old?.nextSeed)&&old.nextSeed>=0?old.nextSeed%trade.seeds.length:0;
  const additions=[];
  for(const seed of sequence(trade,slot,count)){
    const [kin, ac]=await Promise.all([io.queryKin(seed),io.queryAutocomplete(seed)]);
    if (Array.isArray(kin)) stats.kin++;
    if (Array.isArray(ac)) stats.search++;
    additions.push(...measure(trade,seed,ac,kin,now));
    await io.pause();
  }
  const combined=mergeRows(recheck(trade,old?.rows),additions,now);
  // Low-volume phrases may never have exact figures. Rotate over the remaining terms every collection window.
  const pool=[...new Set(combined.filter(r=>measurable(r)&&!r.volumeAt).map(r=>r.keyword))].sort();
  const offset=pool.length>5 ? (Math.floor(Date.parse(now)/10_800_000)*5)%pool.length : 0;
  const words=[...pool.slice(offset),...pool.slice(0,offset)].slice(0,5);
  const counts=words.length ? await io.queryVolume(words) : null;
  const rows=combined.map(r=>{
    const value=measurable(r)?counts?.[r.keyword.replace(/\s/g,'')]:undefined;
    return Number.isSafeInteger(value)&&value>=0 ? {...r,volume:value,volumeAt:now} : r;
  });
  return {id,context,ask,proof,nextSeed:(slot+count)%trade.seeds.length,rows:mergeRows([],rows,now)};
}

export async function runBatch(industries, prior, io, count, now) {
  const stats={kin:0,search:0};
  const trades=[];
  for(const trade of industries) {
    trades.push(await collect(trade,prior.trades.find(t=>t?.id===trade.id),io,count,now,stats));
  }
  if(!stats.kin&&!stats.search) throw Error('수집 응답 없음. 이전 파일 유지');
  const all=trades.flatMap(t=>t.rows);
  if(!all.some(r=>r.seenAt===now)) throw Error('확인한 자료 없음. 이전 파일 유지');
  return {version:1, updatedAt:now, trades, stats};
}
