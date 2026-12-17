import test from 'node:test';
import assert from 'node:assert/strict';
import { publicMatches, rankKey } from '../scripts/build-daily.mjs';
const day='2026-12-16', now=Date.parse('2026-12-17T16:05:00Z');
const url='https://blog.naver.com/test/567', hash=rankKey(url);
const row={hash,day,rank:3,title:'private',token:'private'};
const entry={k:'seen',t:day+'T03:00:00Z',u:url,ti:'겨울 나들이',s:'not-in-result',p:day+'T00:00:00Z'};
test('a public URL must independently appear in both the general ranking and the public capture',()=>{
 const hits=publicMatches([row,row,{...row,day:'2026-12-15'}],[entry,entry],now);
 assert.deepEqual(hits,[{url,title:'겨울 나들이',rank:3,day}]);
 const other={...entry,u:url+'0'};
 assert.deepEqual(publicMatches([row,{...row,hash:rankKey(other.u)}],[entry,other],now),hits);
 assert.deepEqual(publicMatches([row],[{...entry,u:url+'0'},{...entry,k:'m'}],now),[]);
 assert.equal(rankKey(url.replace('blog.', 'm.blog.')),hash);
 assert.equal(rankKey('https://blog.naver.com.evil.com/test/567'),null);
});
test('reject stale ranks, impossible dates, invalid addresses and future captures',()=>{
 for (const patch of [{day:'2026-12-18'},{day:'2026-10-11'},{day:'2026-13-12'},{rank:0},{rank:21},{rank:'1'}, {hash:'abc'}])
   assert.deepEqual(publicMatches([{...row,...patch}],[entry],now),[]);
 for (const patch of [{p:'2026-12-17T01:01Z'},{t:'2026-12-21T03:13Z'},{ti:' '},{ti:'<script>do</script>'},{ti:'mail@example.org'},{ti:'문의 010-1234-5678'}])
    assert.deepEqual(publicMatches([row],[{...entry,...patch}],now),[]);
 assert.deepEqual(publicMatches(null,[],now),[]);
});
