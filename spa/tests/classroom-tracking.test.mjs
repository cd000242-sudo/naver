import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {lessons} from '../src/lib/classroom.mjs';
import {createLoader} from './helpers/load-ts.mjs';
const {createVisit,listenPlayer,canMeasure,observeListings}=createLoader()('../../src/lib/classroomTracking.ts');
const [a,b]=lessons;
const visit='c_'+'1'.repeat(32);
function setup(){
 const sent=[];
 const tracker=createVisit(visit,(payload,urgent)=>sent.push({payload,urgent}));
 const last=()=>sent.at(-1)?.payload.items.at(-1);
 return {tracker,sent,last};
}
test('impression is unique across duplicate placements; opening an iframe alone never counts as play',()=>{
 const {tracker,sent}=setup();
 tracker.see(a.id);tracker.see(a.id);tracker.see('other');tracker.see(b.id);tracker.flush();tracker.see(a.id);tracker.flush();
 assert.equal(sent.length,1);assert.equal(sent[0].payload.items.length,2);
 assert.ok(sent[0].payload.items.every(x=>!x.played));
 assert.deepEqual(Object.keys(sent[0].payload).sort(),['action','items','seq','visit']);
 assert.equal(sent[0].payload.action,'classroom-events');
});
test('samples update only on actual play, pause, resume, switching and completion',()=>{
 const {tracker,sent,last}=setup();
 tracker.see(a.id);tracker.flush();
 tracker.sample(a.id,0,1,1000,1);assert.equal(last().played,true);
 for(let i=1;i<=43;i++)tracker.sample(a.id,i,1,1000+i*1000,1);
 tracker.sample(a.id,44,2,45000,1);tracker.flush();
 assert.equal(last().position,44);assert.equal(last().watched,44);
 tracker.sample(a.id,4,1,48000,1);tracker.sample(a.id,5,1,49000,1);tracker.close(a.id);
 assert.equal(last().watched,44);assert.equal(last().position,5);assert.equal(last().closed,true);
 tracker.sample(b.id,12,1,50000,1);tracker.close(b.id);assert.equal(last().id,b.id);
 assert.ok(sent.length<12);
 assert.deepEqual(sent.map(x=>x.payload.seq),sent.map((_,i)=>i+1));
});
test('seeking straight to the end cannot produce a completion and the exit is the video position',()=>{
 const {tracker,last}=setup();
 tracker.sample(a.id,0,1,0,1);tracker.sample(a.id,a.seconds-1,1,1000,1);tracker.sample(a.id,a.seconds,0,2000,1);
 assert.equal(last().watched,1);assert.equal(last().closed,true);assert.equal(last().position,a.seconds);
});
test('scrubbing paused or buffering frames does not move the last played second or flood the log',()=>{
 const {tracker,last,sent}=setup();
 tracker.sample(a.id,39,1,0,1);
 tracker.sample(a.id,40,2,1000,1);
 for(let i=0;i<15;i++)tracker.sample(a.id,200,i%2?3:2,2000+i*100,1);
 tracker.close(a.id);
 assert.equal(last().position,40);assert.equal(last().watched,1);
 assert.ok(sent.length<=3);
 tracker.sample(a.id,82,1,3500,1);
 tracker.sample(a.id,302,3,4000,1);
 tracker.close(a.id);
 assert.equal(last().position,82);
});
test('impressions require 1s at >=50% visibility, are cancellable and unique',()=>{
 let notify,timeout;
 const card={dataset:{lessonOffer:a.id}};
 const observed=[];
 const saved={};
 const globals={IntersectionObserver:class {
   constructor(fn){notify=ratio=>fn([{target:card,intersectionRatio:ratio}]);}
   observe(){} disconnect(){} unobserve(){}
 },document:{hidden:false},setTimeout:(fn,ms)=>{assert.equal(ms,1000);timeout=fn;return 1;},clearTimeout:id=>{if(id)timeout=null;}};
 for(const [key,value] of Object.entries(globals)){saved[key]=globalThis[key];globalThis[key]=value;}
 try{
  const view=observeListings({querySelectorAll:()=>[card],contains:()=>true},{see:id=>observed.push(id)});
  notify(.49);assert.ok(!timeout);notify(.5);assert.ok(timeout);notify(.2);assert.ok(!timeout);
  notify(1);timeout();notify(1);assert.ok(!timeout);
  assert.deepEqual(observed,[a.id]);view.reset();
 }finally{for(const [key,value] of Object.entries(saved)){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}}
});
test('progress is delivered while playback continues and 90 percent sends an immediate update',()=>{
 const {tracker,last,sent}=setup();
 for(let i=0;i<=Math.ceil(a.seconds*.9);i++)tracker.sample(a.id,i,1,i*1000,1);
 assert.ok(last().watched>=a.seconds*.9);
 assert.ok(sent.length<50);
});
test('site admins, internal opt-outs, development and Global Privacy Control are excluded',()=>{
 const store={getItem:()=>null};
 const env={location:{hostname:'leaderspro.kr'},navigator:{},sessionStorage:store,localStorage:store};
 assert.equal(canMeasure(env),true);
 assert.equal(canMeasure({...env,navigator:{globalPrivacyControl:true}}),false);
 assert.equal(canMeasure({...env,location:{hostname:'localhost'}}),false);
 for(const flag of ['admin_auth','lp_admin_logged_in','lp_analytics_exclude']){
    const blocked={getItem:k=>k===flag?'1':null};
    assert.equal(canMeasure({...env,sessionStorage:blocked,localStorage:blocked}),false);
 }
 assert.equal(canMeasure({...env,get localStorage(){throw Error('private');}}),false);
});
test('player adapts pause, play, end, teardown, ignores events after close',async()=>{
 const {tracker,last}=setup();
 let options,position=0,state=-1,destroyed=0;
 const api={Player:class {
   constructor(frame,opts){options=opts;}
   getCurrentTime(){return position;} getPlayerState(){return state;} getPlaybackRate(){return 1;}
   destroy(){destroyed++;}
 }};
 const stop=listenPlayer({dataset:{lessonFrame:a.id}},tracker,async()=>api);
 await Promise.resolve();options.events.onReady();tracker.flush();
 assert.equal(last().played,false);
 state=1;position=39.8;options.events.onStateChange({data:state});
 state=2;position=40;options.events.onStateChange({data:state});tracker.flush();assert.equal(last().position,40);
 stop();assert.equal(last().closed,true);assert.equal(destroyed,1);
 state=1;position=99;options.events.onStateChange({data:state});tracker.flush();assert.equal(last().position,40);
});
test('only player controls and visible cards are eligible, manual completion never emits playback',()=>{
 const file=readFileSync(new URL('../src/pages/ClassroomPage.tsx',import.meta.url),'utf8');
 assert.ok(file.includes('data-lesson-frame={lesson.id}'));
 assert.equal((file.match(/data-lesson-offer=/g)||[]).length,3);
 assert.ok(!file.slice(file.indexOf('function complete()'),file.indexOf('const shared={selection')).includes('sample('));
 assert.equal(typeof observeListings,'function');
});
