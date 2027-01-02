// Separate from all billing, desktop licensing, community roles and the Naver/Orbit trial sheets.
var LW_TRIAL_DAYS_ = 30;
var LW_TRIAL_DAY_ = 86400000;
var LW_RANK_GAP_ = 1800000;
var LW_RANK_STEPS_ = [1800000,10800000,21600000,86400000,259200000,604800000];
var LW_TRIAL_BOARDS_ = {golden:20, issue:10, gaps:3, tomorrow:3, briefs:5, adsense:5, affiliate:5, naver:10};

function trialDateKey_(ms) {
  return new Date(ms + 32400000).toISOString().slice(0,10);
}
function trialAccountKey_(id) {
  return 'a_' + sha256Hex_('lw:account:' + String(id).trim().toLowerCase());
}
function trialPhoneKey_(hash) {
  return hash ? 'p_' + sha256Hex_('lw:verified:' + hash) : '';
}
function trialLicenseHash_(id) {
  var source = communitySheet1Rows_();
  var ix = ['userId','phone','phoneVerifiedAt'].map(function(k){return findColumnIndex(source.headers,k)-1;});
  if (ix.some(function(i){return i<0;})) return '';
  for (var i=0; i<source.rows.length; i++) {
    var r = source.rows[i];
    if (String(r[ix[0]]).trim()===id && r[ix[2]] && communityMaskPhone_(r[ix[1]])) return communityPhoneHash_(r[ix[1]]);
  }
  return '';
}
function trialIdentity_(data) {
  var auth=communityActor_({communityToken:data.communityToken},{});
  if(!auth.ok) return {failure:auth.response};
  var a=auth.actor;
  if (!a.userId || (a.role==='community' && !a.member) || !getPlatformRuntimeSettings('LEWORD').serviceEnabled) {
    return {failure:communityFail_('UNAVAILABLE','지금 이용 권한을 확인할 수 없습니다.')};
  }
  var paid=false;
  if (a.role!=='community') {
    var response=handleVerifyWebLogin({communityToken:data.communityToken,appId:'com.leword.keyword.master'});
    var web=JSON.parse(response.getContent());
    paid=web.ok===true && web.valid===true && web.userId===a.userId;
    if(!paid && ['PLATFORM_MISMATCH','LICENSE_EXPIRED','LICENSE_NOT_ACTIVATED'].indexOf(web.code)<0) {
      return {failure:communityFail_('UNAVAILABLE','이용권 상태를 확인해 주세요.')};
    }
  }
  var hash=a.member && a.member.phoneHash;
  if(!hash && a.role!=='community') hash=trialLicenseHash_(a.userId);
  return {account:trialAccountKey_(a.userId),phone:trialPhoneKey_(hash),paid:paid,session:a.sessionRow};
}
function trialSheet_(create) {
  var ss=communitySpreadsheet_(),name='LEWORD_Trial_v1',sheet=ss.getSheetByName(name);
  if(!sheet && create) {
    sheet=ss.insertSheet(name);
    sheet.appendRow(['accountKey','phoneKey','beginMs','endMs','stateJson']);
  }
  return sheet;
}
function trialFind_(identity) {
  var sheet=trialSheet_(false);
  if(!sheet||sheet.getLastRow()<2) return null;
  var rows=sheet.getRange(2,1,sheet.getLastRow()-1,2).getValues(),phoneUsed=false;
  for(var i=0;i<rows.length;i++){
    if(rows[i][0]===identity.account){
      var values=sheet.getRange(i+2,1,1,5).getValues()[0];
      var saved=JSON.parse(values[4]);
      if(saved.forgotten && !identity.paid) return {used:true};
      if(!identity.paid && (!identity.phone || values[1]!==identity.phone || !Number(values[2])))return {used:true};
      return {row:i+2,account:identity.account,phone:values[1],begins:Number(values[2]),ends:Number(values[3]),data:saved};
    }
    if(rows[i][0]==='left_'+identity.account || (identity.phone && identity.phone===rows[i][1]))phoneUsed=true;
  }
  return phoneUsed && !identity.paid ? {used:true}:null;
}
function trialWrite_(r) {
  var sheet=trialSheet_(true), json=JSON.stringify(r.data);
  if(json.length>46000) throw new Error('trial record size');
  var values=[r.account,r.phone,r.begins,r.ends,json];
  var row=r.row || sheet.getLastRow()+1;
  sheet.getRange(row,1,1,5).setValues([values]);
  SpreadsheetApp.flush();
  return Object.assign({},r,{row:row});
}
function trialForget_(userId) {
  var r=trialFind_({account:trialAccountKey_(userId),paid:true});
  if(r)trialWrite_(Object.assign({},r,{account:'left_'+r.account,data:{forgotten:true}}));
}
function trialState_(who,r,now) {
  if(who.paid)return 'paid';
  if(!who.phone)return 'verify';
  if(!r)return 'eligible';
  if(r.used)return 'used';
  return r.begins<=now && r.ends>now?'active':'expired';
}
function trialUsage_(d,now) {
  var day=trialDateKey_(now);
  return d.usage && d.usage.day===day ? d.usage:{day:day,analysis:0,ranks:0,boards:{},attempts:0};
}
function trialPublic_(who,r,now) {
  var state=trialState_(who,r,now);
  var allowed=state==='active'||state==='paid';
  var data=r && r.data || {}, usage=trialUsage_(data,now);
  return {state:state,now:now,begins:r && r.begins || 0,ends:r && r.ends || 0,
      blog:allowed ? data.blog || null:null,tracked:allowed ? data.tracked || []:[],
      shown:data.shown||0,analysisLeft:Math.max(0,10-usage.analysis),
      refreshLeft:allowed?Math.max(0,3-(usage.refresh||0)):0,
      refreshAfter:allowed?trialRefreshAfter_(data):0,
      scheduled:allowed && !!data.scheduled && (r.ends>now || (who.paid && !!data.scheduledPaid))};
}
function trialRefreshAfter_(data) {
  var halfHour=data.lastRefresh ? data.lastRefresh+LW_RANK_GAP_ : 0;
  var starts=(data.tracked||[]).map(function(x){return (x.attempted||x.startedAt||0)+LW_RANK_GAP_;});
  return Math.max(halfHour,starts.length?Math.min.apply(null,starts):0);
}
function trialSchedule_() {
  try {
    if(!ScriptApp.getProjectTriggers().some(function(t){return t.getHandlerFunction()==='runLewordTrialDaily';})){
      ScriptApp.newTrigger('runLewordTrialDaily').timeBased().everyMinutes(15).create();
    }
    return true;
  }catch(e){return false;}
}
function trialMergeBlog_(prior,raw,now) {
  var dates={};
  (prior && prior.visitors || []).concat(raw.visitors||[]).forEach(function(v){
    if(/^\d{4}-\d{2}-\d{2}$/.test(v.date)&&Number.isFinite(v.count))dates[v.date]=v.count;
  });
  return {id:raw.id, updated:now, visitorsAvailable:raw.visitorsAvailable,postsAvailable:raw.postsAvailable,
    posts:(raw.postsAvailable?raw.posts:prior && prior.posts||[]).slice(0,25).map(function(p){
      return {title:String(p.title).slice(0,140),url:p.url,date:p.date};
    }),
    visitors:Object.keys(dates).sort().slice(-31).map(function(k){return {date:k,count:dates[k]};})};
}
// Keep the initial reading, first successful reading at or after each target, then recent points.
// A missed checkpoint never acquires an invented timestamp or score.
function trialRankHistory_(prior,point,start) {
  var rows=prior.filter(function(p){return p.at<point.at;}).concat([point]);
  if(rows.length<=14)return rows;
  var anchors=[0].concat(LW_RANK_STEPS_).map(function(offset){
    return rows.find(function(r){return r.at>=start+offset;});
  });
  var fixed=rows.filter(function(r){return anchors.indexOf(r)!==-1;});
  var recent=rows.filter(function(r){return anchors.indexOf(r)===-1;}).slice(fixed.length-14);
  return fixed.concat(recent).sort(function(a,b){return a.at-b.at;});
}
function trialMergeRank_(item,read,now) {
  var start=item.startedAt||item.updated||item.attempted||now;
  if(!read.available)return Object.assign({},item,{available:false,attempted:now,startedAt:start,
    failedReads:Math.min(2,(item.failedReads||0)+1)});
  var changed=!!(item.url && read.url && item.url!==read.url);
  var history=item.history||(item.updated?[{at:item.updated,rank:item.rank,checked:item.checked}]:[]);
  var point={at:now,rank:read.rank,checked:read.checked};
  if(changed)point=Object.assign({},point,{switched:true});
  return {keyword:item.keyword,previousRank:changed?undefined:item.rank,rank:read.rank,checked:read.checked,
    startedAt:start,history:trialRankHistory_(history,point,start),switched:changed,
    url:read.url||'',comparison:read.comparison,available:true,updated:now,attempted:now};
}
