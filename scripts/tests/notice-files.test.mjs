import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {randomUUID} from 'node:crypto';

const source=()=>readFileSync(new URL('../gas/notice-files.js',import.meta.url),'utf8');
const copy=obj=>JSON.parse(JSON.stringify(obj));
function sheet(rows=[]){
    return {rows,appendRow(r){rows.push(r)},getLastRow(){return rows.length},getMaxRows(){return 12},insertRowsAfter(){},
        getDataRange(){return {getValues:()=>rows.map(r=>r.slice())}},
        getRange(y,x,h=1,w=1){return {
            getValues(){return rows.slice(y-1,y+h-1).map(r=>r.slice(x-1,x+w-1))},
            setValues(values){values.forEach((r,i)=>{
                assert.equal(r.length,w);assert.ok(r.every(v=>String(v).length<50000));
                const row=rows[y+i-1]??=[]; r.forEach((v,j)=>{row[x+j-1]=v});
            })},
            setValue(v){this.setValues([[v]])}
        }},
        deleteRows(index,count){rows.splice(index-1,count)}
    };
}
function runner(){
    const notices=sheet([['id','timestamp','badge','date','title','preview','body','hidden']]);
    let data;
    const ss={getSheetByName:()=>data,insertSheet:()=>data=sheet()};
    const api={Utilities:{getUuid:randomUUID,base64Decode:v=>[...Buffer.from(v,'base64')]},
        getNoticesSheet_:()=>notices,communitySpreadsheet_:()=>ss,communityCacheBump_:()=>{},
        SpreadsheetApp:{flush(){}},communityWithLock_:fn=>fn(),jsonReply_:copy,
        communityBool_:v=>String(v).toLowerCase()==='true',Logger:{log(){}},
    };
    vm.runInNewContext(source(),api);
    return {notices,api,files:()=>data?.rows??[],meta:(n=1)=>copy(api.noticeListFiles_(notices.rows[n][8]))};
}
const asFile=(name,content)=>({name,data:content.toString('base64'),size:content.length});
const pdf=asFile('한글 자료.pdf',Buffer.from('%PDF-1.7\n'+'abcd'.repeat(740000)+'\n%%EOF'));
const text=asFile('자료.txt',Buffer.from('이 자료를 저장해 주세요.'));
const draft={title:'강의 자료',body:'본문',requestId:randomUUID(),attachments:[pdf,text]};
test('공지 2.96MB 분할 저장, 재시도, 수정과 삭제 시 노출 권한을 다시 확인한다',()=>{
    const r=runner(),a=r.api;
    const saved=a.handleSubmitNotice(draft); assert.equal(saved.success,true);
    const meta=r.meta();assert.equal(meta.length,2);assert.ok(r.files().length>50);
    assert.equal(a.handleSubmitNotice(draft).id,saved.id);assert.equal(r.notices.rows.length,2);
    assert.ok(!JSON.stringify(meta).includes('data'));assert.match(meta[0].id,/^nf_[a-f0-9]{32}$/);
    const get=index=>a.handleGetNoticeFile_({id:meta[index].id});
    assert.equal(get(0).file.data===pdf.data,true);
    assert.equal(a.handleUpdateNotice({id:saved.id,body:'수정'}).success,true);assert.deepEqual(r.meta(),meta);
    assert.equal(a.handleUpdateNotice({id:saved.id,attachments:[{id:meta[1].id}]}).success,true);
    assert.equal(get(0).success,false);assert.equal(get(1).file.data,text.data);
    assert.equal(a.handleDeleteNotice({id:saved.id}).success,true);assert.equal(get(1).success,false);
    assert.equal(a.handleUpdateNotice({id:saved.id,attachments:[text]}).success,false);
});
test('다른 공지의 첨부 ID, 잘못된 형식이나 크기, 손상된 데이터는 제공하지 않는다',()=>{
    const r=runner(),a=r.api;
    const {id}=a.handleSubmitNotice({...draft,attachments:[text]});
    const other=a.handleSubmitNotice({body:'b',title:'다른 글',attachments:[]});
    const ref=r.meta()[0].id;
    assert.equal(a.handleUpdateNotice({id:other.id,attachments:[{id:ref}]}).success,false);
    for(const item of [{...text,name:'x.pdf'},{...text,name:'a.exe'},{...text,name:'../x.txt'},{...text,size:0},{...text,size:11*1024*1024},{...text,data:'@'.repeat(text.data.length)}]){
        assert.equal(a.handleUpdateNotice({id,attachments:[item]}).success,false);
    }
    assert.equal(a.handleUpdateNotice({id,attachments:Array(6).fill(text)}).success,false);
    assert.equal(a.handleGetNoticeFile_({id:'../invalid'}).success,false);
    assert.equal(a.handleGetNoticeFile_({id:ref}).file.data,text.data);
    r.files().pop();assert.equal(a.handleGetNoticeFile_({id:ref}).success,false);
    assert.equal(a.handleUpdateNotice({id,attachments:[]}).success,true);assert.deepEqual(r.meta(),[]);
});
test('기존 공지를 파일 없는 상태로 읽고 저장하며 제목과 본문에 수식을 쓰지 않는다',()=>{
    const r=runner(),a=r.api;
    r.notices.rows.push(['legacy','2026','tip','오늘','제목','요약','본문',false]);
    assert.deepEqual(r.meta(),[]);
    assert.deepEqual(copy(a.noticeListFiles_('bad-json')),[]);
    assert.equal(a.handleUpdateNotice({id:'legacy',title:'=2+2',body:'=4'}).success,true);
    assert.ok(!r.notices.rows[1][4].startsWith('=')&&!r.notices.rows[1][6].startsWith('='));
    assert.equal(a.handleSubmitNotice({title:'비공개 자료',body:''}).success,false);
    assert.equal(r.files().length,0);
});
