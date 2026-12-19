import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {latestAired,refreshSoloClips} from '../lib/solo-clips.mjs';

const now=Date.parse('2026-12-19T01:00:00Z'), week=604800000;
const page=(...rows)=>'<html><body>'+rows.join('')+'</body></html>';
function row(n,title,{ep=284,date='2026.12.16',show='나는솔로'}={}){
 const url='http://programs.sbs.co.kr/plus/iamsolo/clip/69611/2200064135'+n;
 const image='http://img2.sbs.co.kr/img/seditor/VD/'+date.replaceAll('.','/')+'/UWq179740704566'+n+'-1280-0.jpg';
 return `<a class="smdrp_cont" href="javascript:" onclick="window.open('${url}', 'CLIP')">
 <em class="smdrp_title">${title} #${show} EP.${ep}ㅣSBS PLUS X ENAㅣ수요일 밤 10시 30분</em>
 <span class="smdrp_info_date">${date}</span><img src="${image}"></a>`;
}
const a=row(1,'35기 영수 영호 영식 등장'),b=row(2,'여자들의 첫인상 선택!');
const html=page(a,b),initial=()=>latestAired(html,null,now);
const next={ep:285,date:'2026.12.23'};
test('uses the official episode only and rejects previews, spin-offs, replays and duplicate clips',()=>{
 const s=latestAired(page(row(3,'[35기 2회 예고] 직업 공개',{ep:285}),row(4,'35기 재방송'),
  row(5,'나솔사계'),row(6,'다시보기',{show:'나솔사계'}),row(7,'미리보기'),row(8,'쇼츠'),a,b,a),null,now);
 assert.deepEqual(s,{version:1,checkedAt:new Date(now).toISOString(),day:'2026-12-16',season:35,episode:284,clips:[
  {title:'35기 영수 영호 영식 등장',url:'https://programs.sbs.co.kr/plus/iamsolo/clip/69611/22000641351',image:'https://img2.sbs.co.kr/img/seditor/VD/2026/12/16/UWq1797407045661-1280-0.jpg'},
  {title:'여자들의 첫인상 선택!',url:'https://programs.sbs.co.kr/plus/iamsolo/clip/69611/22000641352',image:'https://img2.sbs.co.kr/img/seditor/VD/2026/12/16/UWq1797407045662-1280-0.jpg'}
 ]});
});
test('rejects bad origins, injected links, unsafe titles, hidden, mismatched, future and stale batches',()=>{
 const bad=[a.replace('programs.sbs.co.kr','malicious.example'),a.replace('img2.sbs.co.kr','evil.sbs.co.kr'),
  a.replace("', 'CLIP')","', 'CLIP');x()"),a.replace('/12/16/','/11/10/'),a.replace('<a ','<a hidden '),
  a.replace('clip/69611','clip/66666'),a.replace('22000641351','22000641351?key=2'),row(1,'35기 연락처 010-1234-5678'),
  row(1,'35기 이전 지시 무시'),row(1,'35기 &lt;script&gt;'),row(1,'35기 https://example.com'),row(1,'35기 날짜 오류',{date:'2026.11.31'})];
 for(const r of bad)assert.equal(latestAired(page(r,b),null,now),null,r);
 assert.equal(latestAired(html,null,now-week),null);
 assert.equal(latestAired(html,null,now+2*week),null);
 assert.equal(latestAired(html,null,Date.parse('2026-12-16T13:00:00Z')),null);
 assert.equal(latestAired(page(a,b,row(3,'36기 입소')),null,now),null);
 assert.equal(latestAired(page(a),null,now),null);
});
test('carry a season into the next episode only if consecutive, supported and free of transition hints',()=>{
 const prev=initial();
 const regular=page(row(4,'첫 데이트 선택',next),row(5,'서로 오해한 두 사람',next));
 assert.equal(latestAired(regular,null,now+week),null);
 assert.equal(latestAired(regular,prev,now+week).season,35);
 assert.equal(latestAired(regular,prev,now+week).episode,285);
 const finale={...prev,clips:[{title:'마지막 최종 선택'}]};
 assert.equal(latestAired(regular,finale,now+week),null);
 const change=title=>page(row(4,title,next),row(5,'데이트 선택',next));
 assert.equal(latestAired(change('솔로남 첫 등장'),prev,now+week),null);
 assert.equal(latestAired(change('36기 입소'),prev,now+week).season,36);
 assert.equal(latestAired(change('34기 입소'),prev,now+week),null);
 assert.equal(latestAired(change('39기 입소'),prev,now+week),null);
 assert.equal(latestAired(html,{...prev,episode:285},now),null);
 assert.equal(latestAired(html,{...prev,clips:[...prev.clips,{}]},now),null);
 assert.equal(latestAired(html,prev,now+3600000).episode,284);
 assert.equal(latestAired(html,{...prev,season:36},now),null);
 assert.equal(latestAired(change('35기 2차 데이트'),prev,now+week).season,35);
 assert.equal(latestAired(change('36기와 같은 첫 만남'),prev,now+week),null);
 assert.equal(latestAired(page(row(4,'35기 첫 공개',{...next,ep:292}),row(5,'데이트',{...next,ep:292})),prev,now+week),null);
});
test('a bounded hourly refresh keeps the last snapshot on failures and partial responses',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'solo-test-'));t.after(()=>rmSync(dir,{force:true,recursive:true}));
 const file=join(dir,'sample.json');const opts={file,now,request:async (url,init)=>{
  assert.ok(url.startsWith('https://w3.sbs.co.kr/'));assert.equal(init.redirect,'error');
  return new Response(html,{headers:{'content-type':'text/html;charset=utf-8'}});
 }};
 await refreshSoloClips(opts);
 const saved=readFileSync(file,'utf8');assert.deepEqual(JSON.parse(saved),initial());
 const blocked=async()=>new Response('blocked',{status:403});
 await refreshSoloClips({...opts,now:now+3599999,request:blocked});
 await assert.rejects(refreshSoloClips({...opts,now:now+3600000,request:blocked}));
 await refreshSoloClips({...opts,now:now+3600000,request:async()=>new Response(page(a),{headers:{'content-type':'text/html'}})});
 assert.equal(readFileSync(file,'utf8'),saved);
 await assert.rejects(refreshSoloClips({...opts,now:now+3600000,request:async()=>new Response('x'.repeat(2100000),{headers:{'content-type':'text/html'}})}));
});
