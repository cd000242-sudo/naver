// Scheduled work has no user session. Recheck license state using the same sheet and deadline
// helpers as web login. Neither a user ID nor any authentication material is stored for the task.
function trialPaidLookup_(now) {
  try {
    var source=communitySheet1Rows_(),h=source.headers,subs=subscriptionLicenseIndex_();
    var ix=['userId','used','blocked','platform'].map(function(name){return findColumnIndex(h,name)-1;});
    if(ix.some(function(n){return n<0;}))return new Set();
    var valid=new Set(),blocked=new Set();
    source.rows.forEach(function(row){
      var id=String(row[ix[0]]||'').trim();
      if(!id||!(row[ix[1]]===true||row[ix[1]]==='TRUE')||licenseIsRevoked_(row,h))return;
      var owner=isOwnerUserId_(id);
      if(!owner && !licenseAllowsPlatform(normalizePlatform(row[ix[3]]),'LEWORD'))return;
      var account=trialAccountKey_(id);
      if(String(row[ix[2]]).trim().toUpperCase()==='TRUE'){blocked.add(account);return;}
      var deadline=owner?null:licenseLoginExpiry_(row,h,subs);
      if(deadline===null||Number(deadline)>now)valid.add(account);
    });
    blocked.forEach(function(account){valid.delete(account);});
    return valid;
  }catch(unavailable){return new Set();} // Fail closed if the license service is unavailable.
}
function trialPaidValid_(account,now){
  return trialPaidLookup_(now).has(account);
}
function trialRankDue_(x,now){
  var last=x.attempted||x.updated||x.startedAt||0;
  if(now-last<LW_RANK_GAP_)return false;
  var start=x.startedAt||x.updated||last;
  if(!last || x.failedReads===1 || trialDateKey_(last)!==trialDateKey_(now))return true;
  return LW_RANK_STEPS_.some(function(t){return last<start+t && now>=start+t;});
}
function trialWork_(values,now) {
  if(String(values[0]).indexOf('a_')!==0)return null;
  var d;
  try{d=JSON.parse(values[4]);}catch(invalidRow){return null;}
  if(!d || d.forgotten || !d.scheduled || !d.blog || d.autoReservedUntil>now || d.measureUntil>now)return null;
  if(!d.scheduledPaid && !(Number(values[3])>now && Number(values[2])<=now))return null;
  var key=trialDateKey_(now);
  var publicDue=d.measuredDay!==key && trialDateKey_(d.blog.updated)!==key;
  var rankKeys=(d.tracked||[]).filter(function(x){return trialRankDue_(x,now);})
    .sort(function(a,b){return (a.attempted||0)-(b.attempted||0);}).map(function(x){return x.keyword;});
  return publicDue || rankKeys.length?{d:d,publicDue:publicDue,rankKeys:rankKeys}:null;
}
// Scan once per run. Read the selected row again under lock before making any reservation.
function trialQueue_(now) {
  var sheet=trialSheet_(false);
  if(!sheet || sheet.getLastRow()<2)return [];
  var rows=sheet.getRange(2,1,sheet.getLastRow()-1,5).getValues();
  var licensed=null;
  return rows.map(function(values,index){
    var work=trialWork_(values,now);
    if(work && work.d.scheduledPaid){
      if(!licensed)licensed=trialPaidLookup_(now);
      if(!licensed.has(values[0]))return null;
    }
    return work && {row:index+2,account:values[0],last:work.d.autoReservedUntil||0};
  }).filter(Boolean).sort(function(a,b){return a.last-b.last;});
}
function trialDue_(now,budget,pending,slots) {
  var queue=pending||trialQueue_(now),sheet=trialSheet_(false),licensed=null;
  while(queue.length){
    var next=queue.shift(),values=sheet.getRange(next.row,1,1,5).getValues()[0];
    if(!values || values[0]!==next.account)continue;
    var work=trialWork_(values,now);
    if(!work)continue;
    var d=work.d,paid=!!d.scheduledPaid;
    if(paid){
      if(!licensed)licensed=trialPaidLookup_(now);
      if(!licensed.has(next.account))continue;
    }
    // Prefer one keyword per waiting member before assigning extra slots to a single large account.
    // If the daily blog check is also due, leave room for one keyword in that same visit.
    var targets=work.publicDue?Math.max(1,(slots||12)-6):(slots||12);
    var share=Math.max(1,Math.floor((budget||12)/Math.min(targets,queue.length+1)));
    var rankKeys=work.rankKeys.slice(0,share-(work.publicDue?1:0));
    var state=Object.assign({},d,{autoReservedUntil:now+900000,measureUntil:now+300000},
      work.publicDue?{measuredDay:trialDateKey_(now)}:{});
    var row=trialWrite_({account:values[0],phone:values[1],begins:Number(values[2]),ends:Number(values[3]),
      row:next.row,data:state});
    return {record:row,op:'refresh',now:now,blogId:d.blog.id,paid:paid,rankKeys:rankKeys,
      rankOnly:!work.publicDue,cost:(work.publicDue?1:0)+rankKeys.length};
  }
  return null;
}
// 15% of the shared quota stays available to interactive checks, even on busy days.
// Each unit costs at most two URL fetches (the public blog feed and visitor count).
function trialAutoBudget_(){
  if(typeof keywordApiDailyCounter_!=='function'||typeof KEYWORD_API_LIMITS==='undefined')return 12;
  var daily=keywordApiDailyCounter_(0,0);
  if(!daily)return 0;
  return Math.max(0,Math.min(12,Math.floor(KEYWORD_API_LIMITS.dailyCalls*.85-daily.calls),
    Math.floor((KEYWORD_API_LIMITS.urlFetchDaily*.85-daily.fetches)/2)));
}
function runLewordTrialDaily(){
  if(!getPlatformRuntimeSettings('LEWORD').serviceEnabled)return;
  var start=Date.now(),budget=trialAutoBudget_();
  if(!budget)return;
  // Both the amount of work and the number of account reads are bounded.
  var queue=trialQueue_(start).slice(0,budget);
  for(var k=0;k<12 && queue.length && budget>0 && Date.now()-start<95000;k++){
    var task=communityWithLock_(function(){return trialDue_(Date.now(),budget,queue,12-k);});
    if(!task||!task.record)return;
    budget-=task.cost;
    var who={account:task.record.account,phone:task.record.phone,paid:task.paid,scheduled:true};
    var m=trialMeasure_(task);
    communityWithLock_(function(){return trialCommit_(who,task,m);});
  }
}
