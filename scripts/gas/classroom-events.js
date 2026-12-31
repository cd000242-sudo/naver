// Bound to the same spreadsheet as the site. The public write can only append bounded snapshots.
// The generated catalog contains published titles and durations, never member details.
const CLASSROOM_CATALOG_ = /* CATALOG */[];
const CLASSROOM_HEADERS_ = ['timeMs','visit','seq','events'];
const CLASSROOM_DAY_=86400000;
const CLASSROOM_KST_=9*3600000;
const CLASSROOM_MAX_ROWS_=100000;

function classroomValidate_(data){
    if(!data||typeof data.visit!=='string'||!/^c_[0-9a-f]{32}$/.test(data.visit)||
       !Number.isSafeInteger(data.seq)||data.seq<1||data.seq>1000000||
       !Array.isArray(data.items)||!data.items.length||data.items.length>CLASSROOM_CATALOG_.length)return null;
    const seen=new Set();
    const items=[];
    for(const item of data.items){
        if(!item||seen.has(item.id))return null;
        const lesson=CLASSROOM_CATALOG_.find(x=>x.id===item.id);
        if(!lesson||typeof item.played!=='boolean'||typeof item.closed!=='boolean')return null;
        if(![item.position,item.watched].every(v=>Number.isInteger(v)&&v>=0&&v<=lesson.seconds))return null;
        if(!item.played&&(item.watched||item.position))return null;
        seen.add(item.id);
        items.push({id:item.id,position:item.position,played:item.played,watched:item.watched,closed:item.closed});
    }
    return [Date.now(),data.visit,data.seq,JSON.stringify(items)];
}

function classroomSheet_(create){
    const ss=SpreadsheetApp.openById(SPREADSHEET_ID);
    const name='강의시청기록';
    let sheet=ss.getSheetByName(name);
    if(!sheet&&create){
        const lock=LockService.getScriptLock();
        if(!lock.tryLock(2000))throw Error('Sheet creation busy');
        try{
            sheet=ss.getSheetByName(name);
            if(!sheet){
                sheet=ss.insertSheet(name);
                if(sheet.getMaxColumns()>4)sheet.deleteColumns(5,sheet.getMaxColumns()-4);
                sheet.appendRow(CLASSROOM_HEADERS_);
                sheet.setFrozenRows(1);
                SpreadsheetApp.flush();
            }
        }finally{lock.releaseLock();}
    }
    if(sheet&&sheet.getRange(1,1,1,4).getValues()[0].join('|')!==CLASSROOM_HEADERS_.join('|'))throw Error('Unexpected sheet');
    return sheet;
}

// Prune only the expired prefix of our own append-only log. No account or payment sheet is touched.
function classroomPrune_(sheet,count){
    try{
        const cache=CacheService.getScriptCache();
        const key='classroom-trim-v1';
        if(count<CLASSROOM_MAX_ROWS_&&cache.get(key))return;
        if(count<1)return;
        const cutoff=Date.now()-30*CLASSROOM_DAY_;
        const first=Number(sheet.getRange(2,1,1,1).getValues()[0][0]);
        if(count>=CLASSROOM_MAX_ROWS_||(first>0&&first<cutoff)){
            const lock=LockService.getScriptLock();
            if(!lock.tryLock(100))return;
            try{
                const capacity=sheet.getLastRow()-1>=CLASSROOM_MAX_ROWS_;
                if(!capacity&&cache.get(key))return;
                const dates=sheet.getRange(2,1,Math.min(2000,count),1).getValues();
                let n=capacity?2000:0;
                while(n<dates.length&&Number(dates[n][0])>0&&Number(dates[n][0])<cutoff)n++;
                if(n)sheet.deleteRows(2,n);
                if(n===2000)return;
            }finally{lock.releaseLock();}
        }
        cache.put(key,'1',21600);
    }catch(e){console.warn('Classroom log rotation deferred');}
}

function classroomIngest_(data){
    const row=classroomValidate_(data);
    if(!row)return lpAdminJson_({ok:false,error:'Invalid classroom event'});
    try{
        const cache=CacheService.getScriptCache();
        const key='cr:'+row[1]+':'+row[2];
        if(cache.get(key))return lpAdminJson_({ok:true,success:true});
        const sheet=classroomSheet_(true);
        const count=sheet.getLastRow()-1;
        classroomPrune_(sheet,count);
        if(count>=CLASSROOM_MAX_ROWS_&&sheet.getLastRow()-1>=CLASSROOM_MAX_ROWS_)throw Error('Storage busy');
        sheet.appendRow(row);
        cache.put(key,'1',600);
        return lpAdminJson_({ok:true,success:true});
    }catch(e){return lpAdminJson_({ok:false,error:'Classroom storage unavailable'});}
}

function classroomStart_(days,now){
    return Math.floor((now+CLASSROOM_KST_)/CLASSROOM_DAY_)*CLASSROOM_DAY_-CLASSROOM_KST_-(days-1)*CLASSROOM_DAY_;
}

// Read backwards in bounded batches. Include a grace period for delayed / retried deliveries near midnight.
function* classroomRecent_(sheet,end,start){
    for(let last=end;last>1;last-=1500){
        const first=Math.max(2,last-1499);
        const rows=sheet.getRange(first,1,last-first+1,4).getValues();
        let recent=false;
        for(const row of rows){
            if(Number(row[0])<start-600000)continue;
            recent=true;
            yield row;
        }
        if(!recent)break;
    }
}

function classroomAggregate_(rows,days,now,earliest=null){
    const start=classroomStart_(days,now);
    const iso=ms=>new Date(ms).toISOString();
    const date=ms=>iso(ms+CLASSROOM_KST_).slice(0,10);
    const stats=CLASSROOM_CATALOG_.map(lesson=>Object.assign({},lesson,{
        impressions:0,plays:0,completed:0,active:0,dropouts:0,exits:[]
    }));
    const byId=new Map(stats.map(x=>[x.id,x]));
    const latest=new Map();
    const counts=new Map(stats.map(x=>[x.id,new Map()]));
    for(const row of rows){
        const time=Number(row[0]);
        if(!Number.isFinite(time)||time<=0||time>now)continue;
        if(earliest===null||time<earliest)earliest=time;
        const seq=Number(row[2]);
        const items=JSON.parse(row[3]);
        for(const item of items){
            if(!byId.has(item.id))continue;
            const key=row[1]+':'+item.id;
            const prev=latest.get(key);
            // A late retry must not reopen a finished visit, including across KST midnight.
            if(prev&&prev.seq>=seq){
                if(prev.seq===seq)prev.time=Math.min(prev.time,time);
                prev.watched=Math.max(prev.watched,item.watched);
                continue;
            }
            latest.set(key,{seq:seq,time:time,id:item.id,played:item.played||!!(prev&&prev.played),
                watched:Math.max(item.watched,prev?prev.watched:0),closed:item.closed,position:item.position});
        }
    }
    for(const state of latest.values()){
        if(state.time<start)continue;
        const item=byId.get(state.id);
        item.impressions++;
        if(!state.played)continue;
        item.plays++;
        if(state.watched*10>=item.seconds*9){item.completed++;continue;}
        if(!state.closed&&now-state.time<300000){item.active++;continue;}
        item.dropouts++;
        const bucket=counts.get(state.id);
        bucket.set(state.position,1+(bucket.get(state.position)||0));
    }
    for(const stat of stats){
        stat.exits=Array.from(counts.get(stat.id),([second,count])=>({second,count})).sort((a,b)=>a.second-b.second);
    }
    return {ok:true,success:true,from:date(start),to:date(now),generatedAt:iso(now),
        days:days,startedAt:earliest===null?null:iso(earliest),lessons:stats};
}

function classroomReport_(data){
    if(!data||typeof data.adminToken!=='string'||!data.adminToken||data.adminToken!==getAdminToken()){
        return lpAdminJson_({ok:false,error:'관리자 인증이 필요합니다.'});
    }
    try{
        const days=[1,7,30].includes(data.days)?data.days:7;
        const sheet=classroomSheet_(false);
        if(sheet)classroomPrune_(sheet,sheet.getLastRow()-1);
        const now=Date.now();
        const end=sheet?sheet.getLastRow():0;
        const first=end>1?Number(sheet.getRange(2,1,1,1).getValues()[0][0]):null;
        const rows=classroomRecent_(sheet,end,classroomStart_(days,now));
        return lpAdminJson_(classroomAggregate_(rows,days,now,first));
    }catch(e){return lpAdminJson_({ok:false,error:'강의 통계를 불러오지 못했습니다. 다시 시도해 주세요.'});}
}
