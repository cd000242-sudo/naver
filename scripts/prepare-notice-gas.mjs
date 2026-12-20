#!/usr/bin/env node
// Use an isolated, freshly pulled clasp copy. This tool never pushes or deploys.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {pathToFileURL} from 'node:url';

export function patchNoticeFiles(original){
    let code = original.replace(/\r\n/g,'\n');
    const patch=(before,after)=>{
        if(code.split(before).length!==2)throw Error('Unexpected notice code. Review the current GAS version before patching.');
        code=code.replace(before,after);
    };
    if(!code.includes("case 'submit-notice':")||!code.includes("function communityWithLock_("))throw Error('Missing admin notice backend');
    if(!code.includes("case 'notice-file':")){
        patch("      case 'get-notices':","      case 'notice-file':\n        return handleGetNoticeFile_(e.parameter);\n      case 'get-notices':");
        patch("body: String(data[i][6] || '')\n      });","body: String(data[i][6] || ''),\n        attachments: noticeListFiles_(data[i][8])\n      });");
        patch("success: true, notices: notices.slice(0, 50)","success: true, noticeFiles: true, notices: notices.slice(0, 50)");
        patch("badge: String(row[2] || 'update'), noticeDate: String(row[3] || '')","attachments: noticeListFiles_(row[8]),\n        badge: String(row[2] || 'update'), noticeDate: String(row[3] || '')");
        patch('    item.noticeDate = p.noticeDate;','    item.noticeDate = p.noticeDate;\n    item.attachments = p.attachments || [];');
        patch("'noticeDate', 'format', 'body', 'imageIds'","'noticeDate', 'attachments', 'format', 'body', 'imageIds'");
        const region=/function handleSubmitNotice\(data\) \{[\s\S]*?function handleDeleteNotice\(data\) \{[\s\S]*?\n\}\n/.exec(code)?.[0];
        if(!region||region.length>5500||region.match(/^function /gm)?.length!==3||!region.includes('function handleUpdateNotice(data)'))throw Error('Unexpected notice handlers');
        patch(region,'// Authenticated notice handlers and public download live in NoticeFiles.js.\n');
    }
    if(!code.includes('handleGetNoticeFile_(e.parameter)')||!code.includes('noticeListFiles_(row[8])')||code.includes('function handleUpdateNotice('))throw Error('Incomplete integration');
    new vm.Script(code);
    return code;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
    const dir=process.argv[2];
    if(!dir||!fs.existsSync(path.join(dir,'.clasp.json')))throw Error('Pass an isolated clasp pull directory.');
    const file=path.join(dir,'Code.js');
    const code=patchNoticeFiles(fs.readFileSync(file,'utf8'));
    const moduleSource=fs.readFileSync(new URL('./gas/notice-files.js',import.meta.url),'utf8');
    new vm.Script(code+'\n'+moduleSource);
    fs.writeFileSync(path.join(dir,'NoticeFiles.js'),moduleSource);
    fs.writeFileSync(file,code);
}
