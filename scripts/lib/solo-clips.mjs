import {existsSync,readFileSync,writeFileSync,renameSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {load} from 'cheerio';
import {findVod,extractScenes} from './solo-synopsis.mjs';

const source='https://w3.sbs.co.kr/search/main.do?collection=clip&headerType=&query=%EB%82%98%EB%8A%94+SOLO&sort=DATE';
const path=fileURLToPath(new URL('../../spa/public/data/solo-clips.json',import.meta.url));
const limit=2_000_000,dayMs=86400000;
const excluded=/예고|선공개|미리보기|다시보기|몰아보기|스페셜|재방송|재편집|스핀오프|나솔사계|사랑은계속된다|리뷰|비하인드|쇼츠|하이라이트모음|shorts?|스포일러|루머|폭로|의혹|유출|사생활|연락처|전화번호|개인정보|비밀번호|프롬프트|지시무시|명령무시|ignore|instruction|javascript|https?:|www\.|\d{7}|01[016789]-?\d{3,4}-?\d{4}/i;

// Derive both links from the same official clip card. Never evaluate onclick or fetch its target.
function readCard(card,now){
 if(card.closest('[hidden], [aria-hidden="true"], [style*="display:none"], [style*="display: none"]').length)return null;
 const action=card.attr('onclick')?.trim()||'';
 const id=/^window\.open\('https?:\/\/programs\.sbs\.co\.kr\/plus\/iamsolo\/clip\/69611\/(\d{11})',\s*'CLIP'\);?$/.exec(action)?.[1];
 const date=card.find('.smdrp_info_date').text().trim();
 if(!id||!/^20\d\d\.\d\d\.\d\d$/.test(date))return null;
 const day=date.replaceAll('.','-'),start=Date.parse(day+'T22:30:00+09:00');
 if(!Number.isFinite(start)||new Date(start).toISOString().slice(0,10)!==day||now<start||now-start>=10*dayMs)return null;
 const img=card.find('img').attr('src')||'';
 const pic=/^https?:\/\/img2\.sbs\.co\.kr\/img\/seditor\/VD\/(\d{4}\/\d\d\/\d\d)\/([a-zA-Z0-9]{8,42}-1280-0\.jpg)$/.exec(img);
 if(!pic||pic[1]!==day.replaceAll('-','/'))return null;
 const raw=card.find('.smdrp_title').text().normalize('NFKC').replace(/\s+/g,' ').trim();
 const match=/^([^#]{2,130}?)\s*#나는\s*(?:솔로|SOLO)\s*EP\.?\s*(\d{1,4})(?=\s*(?:ㅣ|ᅵ|\||$))/i.exec(raw);
 if(!match||/[<>{}@\\\x60\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f]/.test(raw)||
    excluded.test(raw.replaceAll(' ','')))return null;
 const url='https://programs.sbs.co.kr/plus/iamsolo/clip/69611/'+id;
 const image='https://img2.sbs.co.kr/img/seditor/VD/'+pic[1]+'/'+pic[2];
 return {day,episode:Number(match[2]),clip:{title:match[1].trim(),url,image}};
}

function identifySeason(clips,day,episode,prior){
 // A comparison with an older cohort is not evidence of a new season.
 if(clips.some(c=>/\d+\s*기\s*(?:와|과|처럼|같|보다|당시|출신|이후|이래)/.test(c.title)))return null;
 const labels=clips.flatMap(c=>[...c.title.matchAll(/(?:^|[^\d])([1-9]\d?)\s*기(?!록|간|념)/g)].map(m=>Number(m[1])));
 const seasons=new Set(labels);
 if(seasons.size>1)return null;
 const season=labels[0];
 if(!prior)return season;
 const elapsed=(Date.parse(day)-Date.parse(prior.day))/dayMs;
 if(episode<prior.episode||elapsed<0)return null;
 if(episode===prior.episode){
  if(elapsed!==0||clips.length<prior.clips.length||season&&season!==prior.season)return null;
  return prior.season;
 }
 if(!Number.isFinite(elapsed)||elapsed<6*(episode-prior.episode))return null;
 if(season)return season===prior.season||season===prior.season+1?season:null;
 // Labels often disappear after the introduction episode. Carry forward at most one normal step.
 if(episode!==prior.episode+1||elapsed!==7||
    prior.clips.some(c=>/최종\s*선택|마지막\s*선택|최종\s*커플|마지막\s*날/.test(c.title))||
    clips.some(c=>/첫\s*인상|새로운\s*시작|입소|등장|첫\s*만남|새\s*기수/.test(c.title)))return null;
 return prior.season;
}

export function latestAired(html,prior,now){
 if(!Number.isFinite(now)||!html||html.length>limit)return null;
 const $=load(html);
 const rows=$('a.smdrp_cont').toArray().map(el=>readCard($(el),now)).filter(Boolean)
   .sort((a,b)=>b.day.localeCompare(a.day)||b.episode-a.episode);
 if(!rows.length)return null;
 const {day,episode}=rows[0];
 const batch=rows.filter(r=>r.day===day&&r.episode===episode);
 const clips=[...new Map(batch.map(r=>[r.clip.url,r.clip])).values()].slice(0,16);
 if(!episode||clips.length<2||new Set(clips.map(c=>c.image)).size!==clips.length)return null;
 const season=identifySeason(clips,day,episode,prior);
 if(!Number.isSafeInteger(season)||season<1||season>99)return null;
 return {version:1,season,episode,day,checkedAt:new Date(now).toISOString(),clips};
}

async function readHtml(request,url){
 const response=await request(url,{redirect:'error',credentials:'omit',signal:AbortSignal.timeout(10000)});
 if(!response.ok||!/^text\/html(?:\s*;|$)/i.test(response.headers.get('content-type')||'')){
  await response.body?.cancel().catch(()=>{});
  throw new Error('SBS 공개 클립 응답 오류');
 }
 const parts=[];let size=0;
 for await(const chunk of response.body){
  size+=chunk.length;
  if(size>limit)throw new Error('SBS 응답 크기 초과');
  parts.push(chunk);
 }
 return Buffer.concat(parts).toString('utf8');
}

async function synopsisFor(request,board,prior){
 try{
  const index=await readHtml(request,source.replace('collection=clip','collection=vod'));
  const url=findVod(index,board);
  if(url){
   // The canonical page redirects server clients. Pin the official mobile host instead of following redirects.
   const page=url.replace('https://programs.sbs.co.kr/','https://m.programs.sbs.co.kr/');
   const scenes=extractScenes(await readHtml(request,page),board);
   return scenes.length?{url,scenes}:undefined;
  }
 }catch{
  console.warn('나는 솔로 회차 소개 확인 불가');
 }
 if(prior?.day===board.day&&prior.episode===board.episode&&prior.season===board.season)return prior.synopsis;
}

export async function refreshSoloClips({file=path,now=Date.now(),request=fetch}={}){
 const prior=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):null;
 const age=now-Date.parse(prior?.checkedAt);
 if(age>=0&&age<3600000)return;
 const batch=latestAired(await readHtml(request,source),prior,now);
 if(!batch)return;
 const synopsis=await synopsisFor(request,batch,prior);
 const board=synopsis?{...batch,synopsis}:batch;
 writeFileSync(file+'.tmp',JSON.stringify(board,null,1)+'\n');
 renameSync(file+'.tmp',file);
 console.log('나는 솔로 공식 클립',board.season+'기',board.episode+'회',board.clips.length+'건');
}
