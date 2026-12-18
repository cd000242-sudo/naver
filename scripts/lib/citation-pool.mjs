import {extraQueries} from './citation-seeds.mjs';
import {discoverMore} from './citation-discovery.mjs';
import {SOLO_TOPIC,queryKey as key,topicFor} from './citation-topic.mjs';

export const TOPICS=Object.freeze(['국내여행','요리·레시피','인테리어·DIY','사진','IT·컴퓨터','맛집','문학·책','자동차',
 '음악','세계여행','스포츠','영화','게임','공연·전시','미술·디자인','사회·정치','패션·미용','좋은글·이미지','방송',SOLO_TOPIC,
 '비즈니스·경제','육아·결혼','드라마','어학·외국어','상품리뷰','만화·애니','건강·의학','취미','교육·학문','스타·연예인','원예·재배','일상·생각','반려동물']);
const list=x=>Array.isArray(x)?x:[];
const valid=k=>typeof k==='string'&&k===k.trim()&&/^[가-힣a-zA-Z0-9· ]{2,42}$/.test(k)&&
 !/지시무시|명령무시|프롬프트|비밀번호|전화번호|연락처|ignore|instruction|password|\d{7}/.test(key(k));
const stamp=(s,now)=>{
 const at=typeof s==='string'?Date.parse(s):NaN;
 return Number.isFinite(at)&&at<=now&&now-at<45*86400000?at:0;
};

// Editorial questions are search candidates only. No source, observation or estimated demand here.
export function citationPool(preemption,today,now){
 const demand=new Map(), probes=new Map();
 function measure(r,original){
  const topic=topicFor(r?.keyword,original);
  if(!valid(r?.keyword)||!TOPICS.includes(topic)||!Number.isSafeInteger(r.searchVolume)||r.searchVolume<1)return;
  const id=topic+'|'+r.keyword,at=stamp(r.measuredAt,now);
  if(at>(demand.get(id)?.at||0))demand.set(id,{at,volume:r.searchVolume});
 }
 for(const r of list(preemption?.rows))measure(r,r?.topic);
 for(const bucket of list(today?.topics))for(const r of list(bucket?.rows))measure(r,bucket?.topic);
 function add(keyword,original){
  const topic=topicFor(keyword,original);
  if(!valid(keyword)||!TOPICS.includes(topic)||probes.has(key(keyword)))return;
  const sample=demand.get(topic+'|'+keyword);
  probes.set(key(keyword),{keyword,topic,volume:sample?.volume??null,measuredAt:sample?new Date(sample.at).toISOString():null});
 }
 for(const t of TOPICS)for(const k of list(extraQueries[t]))add(k,t);
 // Include fresh, measured local search ideas without relying on a historical AI presence flag.
 for(const r of discoverMore(preemption,today,now,[],720))add(r.keyword,r.topic);
 return [...probes.values()];
}
