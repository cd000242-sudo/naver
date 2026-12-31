// Apply to an isolated, freshly pulled copy of the live Apps Script. No credentials or publishing here.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {pathToFileURL} from 'node:url';
import {courses} from '../spa/src/lib/classroom.mjs';

export function classroomModule(){
    const lessons=courses.flatMap(c=>c.lessons.map(({id,title,seconds},index)=>({id,title,seconds,course:c.title,number:index+1})));
    const src=fs.readFileSync(new URL('./gas/classroom-events.js',import.meta.url),'utf8');
    if(!src.includes('/* CATALOG */[]'))throw Error('Missing catalog marker');
    const out=src.replace('/* CATALOG */[]',JSON.stringify(lessons));
    new vm.Script(out);
    return out;
}
export function prepareClassroomCode(source){
    let code=source;
    function before(marker,extra){
        if(code.split(marker).length!==2)throw Error('Expected exactly one marker: '+marker);
        code=code.replace(marker,extra+marker);
    }
    if(!code.includes('return classroomIngest_(data);')){
        before("'analytics-hit',","'classroom-events', ");
        const eol=code.includes('\r\n')?'\r\n':'\n';
        before("    const requestAppVersion = getReportedAppVersion(data, false);",[
            "    if (action === 'classroom-events') return classroomIngest_(data);",
            "    if (action === 'classroom-dashboard') return classroomReport_(data);",""].join(eol));
    }
    const allow=/const publicActions\s*=\s*\[[\s\S]*?\];/g;
    const lists=code.match(allow)||[];
    if(!lists.some(line=>line.includes("'classroom-events'"))||lists.some(line=>line.includes("'classroom-dashboard'"))
        ||code.indexOf('return classroomIngest_(data);')>=code.indexOf('const requestAppVersion = getReportedAppVersion(data, false);')
        ||!code.includes('return classroomReport_(data);'))throw Error('Invalid classroom routing');
    return code;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
    if(!process.argv[2])throw Error('Usage: node scripts/prepare-classroom-gas.mjs <clasp working copy>');
    const folder=path.resolve(process.argv[2]);
    const file=path.join(folder,'Code.js');
    const raw=fs.readFileSync(file,'utf8');
    const patched=prepareClassroomCode(raw);
    new vm.Script(patched);
    const code=classroomModule();
    fs.writeFileSync(path.join(folder,'ClassroomEvents.js'),code);
    if(patched!==raw)fs.writeFileSync(file,patched);
}
