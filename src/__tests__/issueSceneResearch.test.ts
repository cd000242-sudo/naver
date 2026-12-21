import { it, expect, vi } from 'vitest';
import { createSceneResearch, sceneLookup, orderSectionPhotos } from '../crawler/issueHarness/sceneResearch';
const heading = '영자와 옥순의 손도장은 영수에게';
const sceneNeed = '영자와 옥순이 영수의 흰 티셔츠에 손도장을 남긴 장면';
const query = {heading, sceneNeed, koreanQuery:'영수 35기 첫인상', eventQuery:'첫인상 선택', englishQuery:'', broaderQuery:'', fandomQuery:''};
const topic = '나솔 35기 영수';
it('uses the people and activity in the paragraph instead of conversational endings',()=>{
 const set={...query,heading:'이동 중 관심의 변화',sceneNeed:'정숙이 영수나 상철을 알아보고 싶다고 밝힌 장면',headingBody:'정숙은 영식과 이동하면서 말투에 아쉬움을 느꼈어요.'};
 const text=sceneLookup(topic,set,1);
 expect(text).toContain('정숙');expect(text).toContain('말투');expect(text).not.toMatch(/영수나|싶다고|알아보고/);
 const c={url:'https://example.com/1',sourceName:'naver',query:topic,photoCaption:'영수와 상철이 정숙의 취향을 알아보고 싶다고 했다.'};
 const d={...c,url:'https://example.com/2',photoCaption:'영식과 이동하면서 말투에 아쉬움을 드러낸 정숙'};
 expect(orderSectionPhotos([c,d],set.sceneNeed,new Set([d.url]),set.headingBody)[0]).toBe(d);
});
it('searches for garment details, not filler like 출국길 or generic thumbnail labels',()=>{
 const topic='장원영 공항패션';
 const section={...query,heading:'이날의 포인트',sceneNeed:'장원영이 출국길에 레이스 스커트와 검은 양말, 털 부츠를 신은 모습'};
 const queries = [0,1,2].map(r=>sceneLookup(topic,section,r));
 expect(queries[0]).toMatch(/스커트/);
 expect(queries.join(' ')).toContain('부츠');
 expect(new Set(queries).size).toBe(3);
 expect(queries.join(' ')).not.toContain('출국길');
 const cover={...query,heading:'🖼️ 썸네일',sceneNeed:'장원영이 아이보리 퍼 재킷과 바라클라바를 착용한 김포국제공항 출국 장면'};
 expect(sceneLookup(topic,cover,0)).toContain('바라클라바');
 expect(sceneLookup(topic,cover,2)).not.toContain('썸네일');
});
it('keeps garment evidence with the right event ahead of unrelated portraits and catalogue pages',()=>{
 const scene='장원영이 김포공항에서 아이보리 퍼 재킷을 입은 모습';
 const c={sourceName:'instagram',url:'https://img.example/1',query:topic,caption:'무대 사진'};
 const d={...c,url:'https://img.example/2',sourceName:'naver',caption:'장원영 공항패션 아이보리 퍼 재킷 출국'};
 const e={...d,url:'https://img.example/3',caption:'장원영이 김포공항에서 입은 아이보리 퍼 재킷 최저가 쇼핑몰 상품 상세'};
 expect(orderSectionPhotos([c,e,d],scene,new Set(),'', '장원영 공항패션')[0]).toBe(d);
});
const post = (n:number) => ({link:'https://blog.naver.com/abc/'+n,title:'나는솔로 35기 첫인상'});
it('avoids spending a query on programme boilerplate and finds the actual quote',()=>{
 const set={...query,sceneNeed:'정숙이 나는 SOLO에서 영수의 외모와 태도에 호감을 말하는 장면',headingBody:'정숙은 영수의 태도에 호감을 보였다. 정숙은 "가까이서 보니 생각보다 외모가 좋더라"고 말했다.'};
 expect(sceneLookup(topic,set,0)).not.toMatch(/\bsolo\b/i);
 expect(sceneLookup(topic,set,2)).toContain('정숙 영수 가까이서 보니');
});
it('uses the paragraph participants and action even when the main subject is elsewhere',()=>{
 const set={...query,heading:'마음이 움직였어요',headingBody:'정숙은 영식과 함께 이동하면서 말투가 아쉬웠어요. 영수에게 관심을 보였어요.'};
 expect(sceneLookup(topic,set,2)).toBe('나는솔로 35기 정숙 영식 말투');
});
const load = async (_id:string, n:string) => {
  const url='https://blogfiles.pstatic.net/photo'+n+'.jpg';
  return {images:[url],imageContexts:{[url]:'영자와 옥순이 남긴 물감 손도장'}};
};
it('varies search with event terms without losing the episode', () => {
  const a = sceneLookup(topic,query,0);
  expect(a).toContain('35기'); expect(a).toContain('손도장'); expect(a).not.toContain('손도장을');
  expect(sceneLookup(topic,query,1)).not.toBe(a);
  expect(sceneLookup(topic,query,2)).not.toBe(a);
});
it('reuses public scene evidence across headings but never fetches a page twice or another season',async()=>{
 const search=vi.fn(async()=>[post(123456789),post(123456789),{...post(223456789),title:'나는솔로 34기 영수'}, {link:'https://example.com/a'}]);
 const read=vi.fn(load);
 const run=createSceneResearch({search,read});
 const a=await run(topic,[query],0);
 expect(a).toHaveLength(1); expect(a[0].photoCaption).toContain('손도장');
 expect(await run(topic,[query],1)).toEqual(a);
 expect(read).toHaveBeenCalledTimes(1);
 const c=new AbortController();c.abort();expect(await run(topic,[query],2,c.signal)).toEqual([]);
 expect(search).toHaveBeenCalledTimes(2);
});
it('isolates a failed search and ignores a failed blog fetch',async()=>{
 const run=createSceneResearch({search:vi.fn().mockRejectedValueOnce(Error('offline')).mockResolvedValue([post(123456789)]),read:vi.fn().mockRejectedValue(Error('offline'))});
 expect(await run(topic,[query],0)).toEqual([]);expect(await run(topic,[query],1)).toEqual([]);
});
it('fresh scene actions beat repeated names and old duplicate shots',()=>{
 const c={sourceName:'naver',url:'https://img.example/1',query:topic,photoCaption:'영자와 옥순이 영수와 대화'};
 const d={...c,url:'https://img.example/2',photoCaption:'흰 티셔츠에 손도장이 찍혔다'};
 const e={...d,url:'https://img.example/3'};
 expect(orderSectionPhotos([c,d,e],sceneNeed,new Set([d.url]))[0]).toBe(e);
});
