// Prepare a fresh, isolated clasp pull. Never pushes, deploys, or edits settings.
import { readFile, writeFile, copyFile, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { Script } from 'node:vm';

const here=fileURLToPath(new URL('.',import.meta.url));
if(!process.argv[2])throw Error('Specify an isolated clasp pull directory');
const dir=resolve(process.argv[2]);
await stat(join(dir,'.clasp.json'));
function insertOnce(source, before, after){
    if(source.includes(after))return source;
    if(source.split(before).length!==2)throw Error('Check current Apps Script integration hooks');
    return source.replace(before,after);
}
let main=await readFile(join(dir,'Code.js'),'utf8');
main=insertOnce(main,"'community-accept-answer', 'ebook-shelf'","'community-accept-answer', 'ebook-shelf', 'community-leword-trial'");
const route="case 'ebook-shelf': return handleEbookShelf(data);";
main=insertOnce(main,route,route+"\n      case 'community-leword-trial': return handleLewordTrial_(data);");
const leave=await readFile(join(dir,'CommunityLeave.js'),'utf8');
const erase='function communityLeaveForget_(userId) {';
const files=['TrialLedger','TrialBlog','TrialDaily','TrialService'];
for(const name of files){
    const file=name+'.js';
    const input=join(here,'trial-server',file);
    new Script(await readFile(input,'utf8'));
    await copyFile(input,join(dir,file));
}
const built=await build({entryPoints:[join(here,'../src/lib/trialRecommendations.mjs')],platform:'neutral',target:'es2020',
    write:false,format:'iife',globalName:'TrialSignals',bundle:true,legalComments:'none',charset:'utf8'});
const signals=built.outputFiles[0].text;
new Script(signals);
await writeFile(join(dir,'TrialSignals.js'),signals);
await writeFile(join(dir,'Code.js'),main);
await writeFile(join(dir,'CommunityLeave.js'),insertOnce(leave,erase,erase+'\n  trialForget_(userId);'));
console.log('Prepared community trial router, account erasure, trial services, and recommendation engine.');
