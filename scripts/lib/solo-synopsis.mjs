import {load} from 'cheerio';

const normalize=value=>(value||'').normalize('NFKC').replace(/\s+/g,' ').trim();
const exclude=/예고|선공개|미리보기|재방송|스페셜|사계|스핀오프|사랑은계속|스포일러|의혹|루머|사생활|프롬프트|지시무시|비밀번호|명령|https?:|www\.|javascript:|ignore|instruction|[<>{}@\\\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f]|\d{7}|01[016789]-?\d{3,4}-?\d{4}/i;

// The public VOD card identifies the full episode. No player, media or user-provided link is requested.
export function findVod(html,{season,episode,day}){
 const $=load(html),ids=new Set();
 for(const el of $('a.spml_cont').toArray()){
  const a=$(el);
  if(a.closest('[hidden],[aria-hidden=true],[style*="display:none"],[style*="display: none"]').length)continue;
  const id=/^https?:\/\/programs\.sbs\.co\.kr\/plus\/iamsolo\/vod\/69610\/(\d{11})$/.exec(a.attr('href')||'')?.[1];
  const label=normalize(a.find('.spml_progarm').text());
  if(!id||a.parent('.sbsmd_pml_w').find('.spml_rdate').text().trim().replaceAll('.','-')!==day||
    normalize(a.find('.spml_ep').text())!==episode+'회'||!label.startsWith(episode+'회 ['+season+'기]')||
    exclude.test(label.replaceAll(' ','')))continue;
  ids.add(id);
 }
 return ids.size===1?'https://programs.sbs.co.kr/plus/iamsolo/vod/69610/'+[...ids][0]:null;
}

// Emit only roles and actions from a closed vocabulary. A pair of names alone says nothing about their relationship.
const actor='(영수|영호|영식|영철|광수|상철|영숙|정숙|순자|영자|옥순|현숙)';
const rule=pattern=>new RegExp('(?:^|[^가-힣])'+pattern.replaceAll('#',actor));
const chose=rule('#(?:이|가|은|는)\\s*#(?:을|를)\\s*(?:최종\\s*)?선택(?:하자|했다|했고|한다|하며|한\\s*뒤|하게 된다)');
const response=rule('#(?:을|를) 선택하자 실망감을 드러낸 # 때문에 #(?:은|는) 심기가 불편해');
const asked=rule('#(?:이|가|은|는)\\s*#에게\\s*(?:1:1\\s*)?대화를?\\s*신청(?:했다|한다|하자|하는데|하며)');
const common=rule('#(?:과|와) #(?:은|는|이|가) 함께 이동하면서 (?:놀랍도록 )?(?:닮은 점|공통점)이 많');
const date=rule('#(?:와|과) #의 (슈퍼 데이트|첫 1:1 데이트|첫 데이트|랜덤 데이트|데이트)(?:가 |를 | 시간|에서|$)');
const praise=rule('#의 (?:거침없는 )?미모 극찬에 #의 얼굴은 굳어');
const reject=/과연|소문|설이|추측|추정|가정|보인다|했다는|한다는|않|아닌|거절|불발|취소|무산|실패|못하|없었|없다|없어|만약|예정|예상|상상|싶어|했다면|할까|진짜일까|일까|하려|다가올|지난주|지난 회|지난 방송|앞선 회|[?？]/;
function observations(sentence){
 if(!sentence||reject.test(sentence)||sentence.length>230)return [];
 const result=[];
 const choice=chose.exec(sentence);
 if(choice&&choice[1]!==choice[2]){
  result.push(choice[1]+' → '+choice[2]+' 선택');
  const turn=response.exec(choice[0]+' '+sentence.slice(choice.index+choice[0].length).trim());
  if(turn&&turn[1]===choice[2]&&turn[3]===choice[2]&&turn[2]!==turn[3]){
   result.push(choice[1]+' 선택 뒤 '+turn[2]+'의 실망과 '+turn[3]+'의 불편함');
  }
 }
 const talk=asked.exec(sentence);
 if(talk&&talk[1]!==talk[2])result.push(talk[1]+' → '+talk[2]+' 대화 신청');
 const trip=common.exec(sentence);
 if(trip&&trip[1]!==trip[2])result.push(trip[1]+'·'+trip[2]+' 이동 중 공통점 발견');
 const pair=date.exec(sentence);
 if(pair&&pair[1]!==pair[2])result.push(pair[1]+'·'+pair[2]+' '+pair[3]);
 const reaction=praise.exec(sentence);
 if(reaction&&reaction[1]!==reaction[2])result.push(reaction[1]+'의 칭찬에 굳어진 '+reaction[2]+'의 표정');
 return result;
}
export function extractScenes(html,{season,episode}){
 const $=load(html);
 const title=$('meta[property="og:title"]'),meta=$('meta[property="og:description"]');
 if(title.length!==1||meta.length!==1)return [];
 const heading=normalize(title.attr('content')),description=normalize(meta.attr('content'));
 if(!heading.startsWith('나는 SOLO '+episode+'회 다시보기 : ['+season+'기]')||
  !description||description.length>1800||exclude.test((heading+description).replaceAll(' ',''))||
  [...description.matchAll(/(\d+)\s*기(?!간|록|념)/g)].some(m=>Number(m[1])!==season)||
  [...description.matchAll(/(\d+)\s*회(?:\s|차|$)/g)].some(m=>Number(m[1])!==episode))return [];
 const parts=description.split(/(?:[.!…]+|(?<=\?)|한편,?)/u);
 return [...new Set(parts.flatMap(observations))].slice(0,6);
}
