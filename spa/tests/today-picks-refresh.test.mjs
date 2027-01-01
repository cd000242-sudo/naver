import { test } from 'node:test';
import assert from 'node:assert/strict';
import { watchPickEdition } from '../src/lib/todayPicksRefresh.mjs';

const edition = (builtAt) => ({ builtAt, topics: [{topic:'자동차',rows:[{keyword:'중고차'}]}] });
const one=edition('2027-01-01T01:00:00Z');
const two=edition('2027-01-01T05:00:00Z');
const response = (data,tag) => ({ok:true, status:200, headers:new Headers({ETag:tag}), json:async()=>data});
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function setup(queue, archive=null) {
    const doc=new EventTarget(), received=[], errors=[], calls=[];
    let time=Date.parse('2027-01-01T05:05:00Z'), tick, stopped=false;
    const stop=watchPickEdition({
        day: archive, receive:item=>received.push(item), fail:reason=>errors.push(reason),
        doc, now:()=>time, every:fn=>{tick=fn;return()=>{stopped=true;};},
        request:async(url,options)=>{calls.push([url,options]);return queue.shift()();},
    });
    return { doc,received,errors,calls,stop,stopped:()=>stopped, next:async()=>{time+=600000;tick?.();await flush();} };
}
test('오늘 판은 10분마다 변경 여부만 확인하고 같은 판·과거 판·실패로 최신 결과를 지우지 않는다',async()=>{
    const run=setup([()=>response(one,'v1'),()=>({status:304}),()=>response(two,'v2'),
        ()=>response(one,'old'),()=>({ok:false,status:503}),()=>response({...two,topics:[]},'bad')]);
    await flush();
    for(let i=0;i<5;i++)await run.next();
    assert.equal(run.calls.length,6);
    assert.equal(run.calls[1][1].headers['If-None-Match'],'v1');
    assert.equal(run.calls[5][1].headers['If-None-Match'],'v2');
    assert.deepEqual(run.received,[one,two]);
    assert.equal(run.errors.length,0);
    run.stop();
    assert.ok(run.stopped());
});
test('첫 요청이 실패해도 복귀 시 재시도하고 다른 날짜로 옮긴 뒤 도착한 결과를 무시한다',async()=>{
    let finish;
    const run=setup([()=>Promise.reject(Error('offline')),()=>response(one,'v1'),()=>new Promise(r=>{finish=r;})]);
    await flush();
    assert.equal(run.errors.length,1);
    run.doc.hidden=true;
    await run.next();
    assert.equal(run.calls.length,1);
    run.doc.hidden=false;
    run.doc.dispatchEvent(new Event('visibilitychange'));
    await flush();
    assert.deepEqual(run.received,[one]);
    await run.next();
    run.stop();
    finish(response(two,'v2'));
    await flush();
    assert.deepEqual(run.received,[one]);
    assert.equal(run.calls.at(-1)[1].signal.aborted,true);
});
test('지난 날짜 보관본은 한 번만 가져오고 최신판으로 교체하지 않는다',async()=>{
    const run=setup([()=>response(one,'aaa')],'2026-12-31');
    await flush();
    await run.next();
    run.doc.dispatchEvent(new Event('visibilitychange'));
    run.stop();
    assert.equal(run.calls.length,1);
    assert.equal(run.calls[0][0],'/data/today-picks-archive/2026-12-31.json');
});
