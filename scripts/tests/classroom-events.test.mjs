import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {courses} from '../../spa/src/lib/classroom.mjs';
import {prepareClassroomCode,classroomModule} from '../prepare-classroom-gas.mjs';

const code=classroomModule();
const at=Date.parse('2026-12-31T06:00:00Z'),day=86400000;
const visit='c_'+'a'.repeat(32), second='c_'+'b'.repeat(32);
const lesson=courses[0].lessons[0];
const show={id:lesson.id,position:0,watched:0,played:false,closed:false};
const play={...show,played:true,position:81,watched:45};
const row=(seq,item,time=at,who=visit)=>[time,who,seq,JSON.stringify([item])];
function init(){
 const output=x=>JSON.parse(JSON.stringify(x));
 const ctx={lpAdminJson_:output,getAdminToken:()=> 'mock-admin',Date:class extends Date {static now(){return at;}}};
 vm.runInNewContext(code,ctx);
 return ctx;
}
test('wiring exposes only validated ingestion and leaves dashboard behind authorization',()=>{
 const sample="const publicActions = ['analytics-hit', 'keyword-analyze'];\n    const requestAppVersion = getReportedAppVersion(data, false);\n      case 'analytics-dashboard':\n        return handleAnalyticsDashboard(data);";
 const patched=prepareClassroomCode(sample);
 assert.equal(prepareClassroomCode(patched),patched);
 assert.ok(patched.includes('return classroomIngest_(data);')&&patched.indexOf('return classroomIngest_')<patched.indexOf('const requestAppVersion'));
 assert.match(patched.split(';')[0],/classroom-events/);
 assert.doesNotMatch(patched.split(';')[0],/classroom-dashboard/);
 assert.throws(()=>prepareClassroomCode('no router'));
 const api=init();
 for(const adminToken of [undefined,'','other',{},['mock-admin']])assert.equal(api.classroomReport_({adminToken}).ok,false);
});
test('ingress only stores whitelisted bounded event fields and server time',()=>{
 const api=init();
 const good={visit,seq:1,items:[show, {...show,id:courses[1].lessons[0].id}]};
 const converted=api.classroomValidate_(good);
 assert.ok(converted);assert.equal(converted[0],at);assert.equal(JSON.parse(converted[3]).length,2);
 for(const change of [{seq:0},{seq:1.5},{visit:'=WEBSERVICE(1)'},{items:[]},{items:[show,show]},{items:[null]},{items:'bad'}])assert.equal(api.classroomValidate_({...good,...change}),null);
 for(const change of [{id:'__proto__'},{watched:-2},{watched:1.4},{position:99999},{played:'true'},{closed:'yes'},{position:10},{watched:8}])assert.equal(api.classroomValidate_({...good,items:[{...show,...change}]}),null);
 const safe=api.classroomValidate_({...good,email:'unused',items:[{...play,token:'not-stored'}]});
 assert.doesNotMatch(JSON.stringify(safe),/unused|not-stored/);
});
test('report counts visits not events; idempotent, last sequence wins, completions stick and seeking alone does not count',()=>{
 const api=init();const data=[row(1,show),row(2,play),row(4,{...play,position:66,closed:true}),row(2,play),
 row(1,{...play,watched:Math.ceil(lesson.seconds*.9),position:lesson.seconds},at,second),row(2,{...play,closed:true},at,second)];
 const result=api.classroomAggregate_(data,7,at);
 assert.equal(result.lessons.length,14);
 const a=result.lessons[0];
 assert.deepEqual([a.impressions,a.plays,a.completed,a.active,a.dropouts],[2,2,1,0,1]);
 assert.equal(JSON.stringify(a.exits),JSON.stringify([{second:66,count:1}]));
 assert.equal(result.lessons[1].impressions,0);
 assert.ok(!JSON.stringify(result).includes(visit));
 assert.equal(api.classroomAggregate_([row(1,{...play,position:lesson.seconds,watched:1})],7,at).lessons[0].completed,0);
});
test('unclosed playback stays active for five minutes; new playback replaces a prior exit',()=>{
 const api=init();const data=[row(1,{...play,closed:true}),row(2,play)];
 const report=time=>api.classroomAggregate_(data,7,time).lessons[0];
 assert.equal(report(at+299999).active,1);assert.equal(report(at+300001).dropouts,1);
 assert.equal(report(at+300001).exits[0].second,81);
});
test('KST days, exact exit-second distribution, and safe empty state',()=>{
 const api=init();const midnight=Date.parse('2026-12-30T15:00:00Z');
 const rows=[row(1,show,midnight-1),row(1,play,midnight,second),row(1,play,midnight+7,'c_'+'d'.repeat(32))];
 const today=api.classroomAggregate_(rows,1,at);
 assert.equal(today.from,'2026-12-31');assert.equal(today.to,today.from);
 assert.equal(today.lessons[0].impressions,2);assert.equal(today.lessons[0].exits[0].count,2);
 assert.equal(api.classroomAggregate_(rows,7,at).lessons[0].impressions,3);
 const empty=api.classroomAggregate_([],30,at);assert.equal(empty.startedAt,null);
 assert.equal(empty.lessons.every(l=>l.impressions===0),true);
});
test('midnight retry cannot turn a completed visit yesterday into a new play today',()=>{
 const api=init(),midnight=Date.parse('2026-12-30T15:00:00Z');
 const data=[row(2,{...play,watched:lesson.seconds},midnight-1000),row(1,play,midnight+1000)];
 assert.equal(api.classroomAggregate_(data,1,at).lessons[0].plays,0);
 assert.equal(api.classroomAggregate_(data,7,at).lessons[0].completed,1);
});
test('only the dedicated telemetry sheet receives writes and anonymous admin access is blocked',()=>{
 const api=init(),rows=[];
 const sheet={appendRow:r=>rows.push(r),getLastRow:()=>rows.length,setFrozenRows(){},getRange:(start,col,n,w)=>({getValues:()=>rows.slice(start-1,start-1+n).map(r=>r.slice(col-1,col-1+w))})};
 api.SpreadsheetApp={openById:()=>({getSheetByName:name=>{assert.equal(name,'강의시청기록');return sheet;}})};
 api.SPREADSHEET_ID='test';
 const cached=new Map();
 api.CacheService={getScriptCache:()=>({get:key=>cached.get(key),put:(key,value)=>cached.set(key,value)})};
 rows.push(['timeMs','visit','seq','events']);
 assert.equal(api.classroomIngest_({visit,seq:1,items:[play]}).ok,true);
 assert.equal(api.classroomIngest_({visit,seq:1,items:[play]}).ok,true);
 assert.equal(rows.length,2);assert.equal(api.classroomIngest_({}).ok,false);
 assert.equal(api.classroomReport_({adminToken:'mock-admin',days:7}).lessons[0].plays,1);
 assert.equal(api.classroomReport_({adminToken:'wrong'}).ok,false);
});
