import { expect,it } from 'vitest';
import { orderSectionPhotos } from '../crawler/issueHarness/sceneResearch.js';
import { canCheckWebFirst } from '../crawler/issueHarness/photoWarmup.js';
const photo=(caption:string,photoCaption?:string)=>({url:'https://example.com/'+caption+'.jpg',query:'가수',sourceName:'naver',caption,photoCaption});
it('uses precise article wording to prioritize uncaptioned photos without promoting a generic title',()=>{
 const pool=[photo('아이유 근황'),photo('아이유 신곡 공개'),photo('아이유 신곡 타이틀곡 굿 걸 레시피'),photo('활동 소식','굿 걸 레시피 작곡가 명단과 타이틀곡 트랙리스트')];
 const list=orderSectionPhotos(pool,'굿 걸 레시피 타이틀곡 트랙리스트',new Set(),'타이틀곡은 굿 걸 레시피로 정해졌습니다.','아이유');
 expect(list.slice(0,2)).toEqual([pool[3],pool[2]]);
});
it('waits for an explicit social post, a required role, few usable candidates or the last heading',()=>{
 const set={heading:'앨범',koreanQuery:'아이유',englishQuery:'',fandomQuery:'',eventQuery:'',broaderQuery:''};
 const pool=Array.from({length:12},(_,i)=>photo('앨범'+i));
 expect(canCheckWebFirst(set,pool,true)).toBe(true);
 expect(canCheckWebFirst(set,pool,false)).toBe(false);
 expect(canCheckWebFirst(set,[...pool.slice(1),pool[1]],true)).toBe(false);
 expect(canCheckWebFirst({...set,requiredRoles:['group']},pool,true)).toBe(false);
 expect(canCheckWebFirst({...set,sceneNeed:'인스타그램 원본'},pool,true)).toBe(false);
});

it('prioritizes a fresh direct record above a previously inspected social reserve',async()=>{
 const {normalizeIssueUrl}=await import('../crawler/issueHarness/urlPolicy.js');
 const old={...photo('근황'),sourceName:'instagram'};
 const fresh=photo('발매','타이틀곡 트랙리스트');
 expect(orderSectionPhotos([old,fresh],'타이틀곡 트랙리스트',new Set([normalizeIssueUrl(old.url)]),'타이틀곡 트랙리스트 공개','아이유')[0]).toBe(fresh);
 const social={heading:'공개',koreanQuery:'아이유 인스타그램',englishQuery:'',fandomQuery:'',eventQuery:'',broaderQuery:''};
 expect(canCheckWebFirst(social,Array.from({length:15},(_,i)=>photo('새'+i)),true)).toBe(false);
});

it('prefers the actual artist and event together over a different artist with a similar schedule',()=>{
  const other=photo('다른 가수의 방콕 공연 일정표');
  const generic=photo('아이유 일상 사진');
  const match=photo('아이유 방콕 콘서트 포스터');
  const result=orderSectionPhotos([other,generic,match],'방콕 공연 일정표·투어 포스터 또는 관련 무대',new Set(),'투어 일정은 방콕 콘서트로 시작합니다.','아이유');
  expect(result[0]).toBe(match);
});
