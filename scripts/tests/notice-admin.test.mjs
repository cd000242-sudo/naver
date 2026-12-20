import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
const admin=readFileSync(new URL('../../admin/index.html',import.meta.url),'utf8');
test('관리자 첨부는 선택 후 발행 때만 전송하고 재편집 시 ID로 유지한다',async()=>{
    const listeners={};
    const node=()=>({append(){},replaceChildren(){},addEventListener(){},setAttribute(){},style:{}});
    const input={...node(),addEventListener:(name,fn)=>listeners[name]=fn};
    const status=node(), window={};
    const document={createElement:node,getElementById:id=>id==='notice-upload'?input:id==='notice-file-info'?status:node()};
    class FileReader {
        readAsDataURL(file){this.result='data:text/plain;base64,'+Buffer.from(file.name).toString('base64');this.onload();}
    }
    vm.runInNewContext(readFileSync(new URL('../../admin/notice-files.js',import.meta.url),'utf8'),{document,window,FileReader,crypto:webcrypto});
    const editor=window.noticeFiles;
    const key=editor.requestId(['제목','본문']);
    assert.equal(editor.requestId(['제목','본문']),key);
    assert.notEqual(editor.requestId(['다른 제목','본문']),key);
    const item={id:'nf_'+'1'.repeat(32),name:'기초.pdf',size:3};
    editor.reset([item]);
    const select=files=>{input.files=files;listeners.change();};
    select([{name:'x.exe',size:10}]);
    assert.equal(editor.list().length,1);
    const before=editor.requestId(['저장']);
    select([{name:'x.txt',size:10485760}]);
    assert.equal(editor.list().length,1);
    select([{name:'x.txt',size:5}]);
    assert.equal(editor.list().length,2);
    assert.notEqual(editor.requestId(['저장']),before);
    assert.equal(input.value,'');
    assert.equal(JSON.stringify(await editor.payload()),JSON.stringify([{id:item.id},{name:'x.txt',size:5,data:Buffer.from('x.txt').toString('base64')}]));
    editor.reset();
    assert.equal(editor.list().length,0);
});
test('어드민은 변경한 공지만 전송하고 서버의 실제 첨부 목록을 확인한다',()=>{
    assert.match(admin,/id="notice-upload"[^>]*multiple/);
    assert.match(admin,/noticeFiles\.reset\(n.attachments\)/);
    assert.match(admin,/noticeFiles\.payload\(/);
    assert.match(admin,/expectedFiles/);
    assert.doesNotMatch(admin,/for \(const notice of next\)/);
    assert.match(admin,/noticeFiles\.verify\(/);
});
