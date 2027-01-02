function trialLoadFeed_() {
  var cache=CacheService.getScriptCache(),slot='lw-feed-v1-'+Math.floor(Date.now()/600000);
  var count=Number(cache.get(slot)||0);
  if(count>0 && count<=64){
    var names=Array.from({length:count},function(_,i){return slot+'-'+i;});
    var parts=cache.getAll(names);
    if(names.every(function(name){return !!parts[name];}))return JSON.parse(names.map(function(name){return parts[name];}).join(''));
  }
  var response=UrlFetchApp.fetch('https://leaderspro.kr/data/leword-trial.json',{followRedirects:false,muteHttpExceptions:true});
  if(response.getResponseCode()!==200) return null;
  var raw=response.getContentText('UTF-8'),data=JSON.parse(raw);
  var stamp=Date.parse(data.generatedAt);
  if(!Number.isFinite(stamp)||stamp<Date.now()-2*LW_TRIAL_DAY_ || raw.length>1000000)return null;
  var pieces={}, blocks=0;
  for(var i=0;i<raw.length;){
    var end=Math.min(i+18000,raw.length);
    if(end<raw.length && /[\uD800-\uDBFF]/.test(raw[end-1]))end--;
    pieces[slot+'-'+blocks++]=raw.slice(i,end);
    i=end;
  }
  try{cache.putAll(pieces,700);cache.put(slot,String(blocks),700);}catch(ignore){return data;}
  return data;
}
function trialFail_(message) {return communityFail_('TRIAL',message);}
function trialDone_(who,row,extra) {
  return communityOk_(Object.assign({},extra||{},{trial:trialPublic_(who,row,Date.now())}));
}
// Counts cover distinct accounts served a term in this feed today, not views, posts or conversions.
// The existing per-account KST ledger deduplicates visits. Cache entries contain only two counters.
// Eviction can undercount, so suppress small groups and describe surviving counts as a lower bound.
function trialDemandTerm_(keyword) {
  return keyword.normalize('NFKC').toLowerCase().replace(/\s+/g,'');
}
function trialServed_(usage) {
  return Object.keys(usage.boards).reduce(function(all,k){return all.concat(usage.boards[k]);},usage.personal||[]);
}
function trialDemand_(usage,keys,copy) {
  if(typeof CacheService==='undefined'||!keys.length)return null;
  try {
    var cache=CacheService.getScriptCache(),names=new Map(),served=new Set(trialServed_(usage).map(trialDemandTerm_));
    keys.forEach(function(k) {
      var word=trialDemandTerm_(k);
      if(!names.has(word))names.set(word,'lw-d-'+usage.day+'-'+sha256Hex_(word));
    });
    var saved=cache.getAll(Array.from(names.values())),changes={},totals=new Map();
    names.forEach(function(slot,word){
      var prior=JSON.parse(saved[slot]||'[0,0]');
      var shown=prior[0]+(!copy && !served.has(word)?1:0),copies=prior[1]+(copy?1:0);
      if(shown!==prior[0]||copies!==prior[1])changes[slot]=JSON.stringify([shown,copies]);
      totals.set(word,{day:usage.day,shown:shown>=3?shown:null,copies:copies>=3?copies:null});
    });
    if(Object.keys(changes).length)cache.putAll(changes,21600);
    return totals;
  }catch(unavailable){return null;} // A cache outage must never block the guide itself.
}
function trialRecordCopy_(who,r,value,now) {
  var usage=trialUsage_(r.data,now);
  if(typeof value!=='string'||!value||value.length>100||trialServed_(usage).indexOf(value)===-1){
    return trialFail_('오늘 받은 추천에서만 복사를 기록할 수 있습니다.');
  }
  var word=trialDemandTerm_(value),prior=usage.copied||[];
  if(prior.indexOf(word)>=0||prior.length>=32)return trialDone_(who,r);
  var next=Object.assign({},usage,{copied:prior.concat([word])});
  var saved=trialWrite_(Object.assign({},r,{data:Object.assign({},r.data,{usage:next})}));
  trialDemand_(usage,[value],true);
  return trialDone_(who,saved);
}
function trialFeed_(who,r,data,input,now) {
  var board=String(input.board||'');
  if(!Object.prototype.hasOwnProperty.call(LW_TRIAL_BOARDS_,board))return trialFail_('목록을 다시 선택해 주세요.');
  if(!data || !Array.isArray(data[board]))return trialFail_('최신 추천 목록을 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.');
  var d=r.data,usage=trialUsage_(d,now),personal=[],items=data[board],categories=[];
  var category='',limit=LW_TRIAL_BOARDS_[board];
  if(board==='tomorrow'){
    var nextDay=trialDateKey_(now+LW_TRIAL_DAY_),generated=Date.parse(data.generatedAt);
    var sameDay=Number.isFinite(generated) && trialDateKey_(generated)===usage.day;
    items=items.filter(function(item){return item.target?item.target===nextDay:sameDay;});
    if(!items.length)return trialDone_(who,r,{board:board,category:'',categories:[],items:[],recommendations:[],
      notice:'내일 날짜에 맞는 추천을 새로 준비 중이에요. 오늘 한도는 사용하지 않았습니다.'});
  }
  if(board==='naver'){
    items.forEach(function(x){if(x.category && categories.indexOf(x.category)<0)categories.push(x.category);});
    category=categories.indexOf(input.category)>=0 ? input.category : categories[0]||'';
    items=items.filter(function(x){return x.category===category;});
  }
  var bucket=board+':'+category;
  var keys=usage.boards[bucket]||[];
  if(!keys.length)items=TrialSignals.trialShelf(items,board,who.account,usage.day);
  var front=d.blog && board==='golden';
  if(front){
    var pool=items.concat(data.naver||[]).filter(function(x){
      return x.searchVolume>x.documentCount && Number.isFinite(x.documentCount);
    });
    if(usage.personal)pool=pool.filter(function(x){return usage.personal.indexOf(x.keyword)>=0;});
    personal=TrialSignals.recommendForBlog({posts:d.blog.posts,items:pool,limit:3,now:now,seed:who.account+'|'+usage.day,
      tracked:(d.tracked||[]).filter(function(t){
        return !(usage.personal||[]).some(function(k){return trialTerm_(k)===trialTerm_(t.keyword);});
      })});
    if(usage.personal)personal=personal.slice().sort(function(a,b){
      return usage.personal.indexOf(a.keyword)-usage.personal.indexOf(b.keyword);
    });
    items=personal.concat(items,pool);
  }
  // Preserve each day's chosen words, even if a later refresh reorders the source.
  var byKey=new Map();
  items.forEach(function(x){if(x.keyword&&!byKey.has(x.keyword))byKey.set(x.keyword,x);});
  var selected=keys.slice();
  byKey.forEach(function(_,k){if(selected.length<limit && selected.indexOf(k)<0)selected.push(k);});
  if(selected.length>keys.length || (personal.length && !usage.personal)){
    var boards=Object.assign({},usage.boards);
    boards[bucket]=selected;
    var newPicks=personal.length && !usage.personal ? personal.map(function(x){return x.keyword;}) : [];
    var newUsage=Object.assign({},usage,{boards:boards},newPicks.length?{personal:newPicks}:{});
    var extra=newPicks.filter(function(k){return selected.indexOf(k)<0;}).length;
    var changes={usage:newUsage,shown:(d.shown||0)+selected.length-keys.length+extra};
    r=trialWrite_(Object.assign({},r,{data:Object.assign({},d,changes)}));
  }
  var shown=selected.map(function(k){return byKey.get(k);}).filter(Boolean);
  var demand=trialDemand_(usage,shown.concat(personal).map(function(item){return item.keyword;}),false);
  var withDemand=function(item){
    return demand?Object.assign({},item,{demand:demand.get(trialDemandTerm_(item.keyword))}):item;
  };
  var note=shown.length<selected.length?{notice:'자료 갱신으로 일부 글감이 오늘 목록에서 빠졌어요. 한국 시간 자정에 새 목록이 열립니다.'}:{};
  return trialDone_(who,r,Object.assign({board:board,category:category,categories:categories,
    items:shown.map(withDemand),recommendations:personal.map(withDemand)},note));
}
function trialTerm_(s) { return String(s).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,''); }
function trialReserve_(who,r,input,now) {
  var op=input.op,d=r.data,usage=trialUsage_(d,now),tracked=d.tracked||[];
  var keyword=trialBlogQuery_(input.keyword),blogId=d.blog && d.blog.id;
  if(op==='remove') {
    if(!keyword)return trialFail_('검색어를 확인해 주세요.');
    var keep=tracked.filter(function(x){return x.keyword!==keyword;});
    return trialDone_(who,trialWrite_(Object.assign({},r,{data:Object.assign({},d,{tracked:keep})})));
  }
  if(op==='analyze'){
    if(!keyword)return trialFail_('분석할 키워드를 입력해 주세요.');
    if(usage.analysis>=10)return trialFail_('오늘 분석 10회를 모두 사용했어요. 한국 시간 자정에 다시 열립니다.');
    if((usage.analysisAttempts||0)>=15)return trialFail_('분석 요청이 반복해서 실패했습니다. 한국 시간 자정 이후 다시 시도해 주세요.');
    usage=Object.assign({},usage,{analysis:usage.analysis+1,analysisAttempts:(usage.analysisAttempts||0)+1});
  }else if(op==='blog'){
    blogId=trialBlogId_(input.blogId);
    if(!blogId)return trialFail_('네이버 블로그 주소나 아이디를 확인해 주세요.');
    if((d.blog&&d.blog.id!==blogId)||(d.binding && d.binding!==blogId && d.waitUntil>now))return trialFail_('한 계정에 블로그 한 개를 연결할 수 있어요.');
    if(d.blog)return trialDone_(who,r);
    if(usage.attempts>=8)return trialFail_('오늘 연결 시도 한도에 도달했습니다.');
    d=Object.assign({},d,{binding:blogId,waitUntil:now+60000});
    usage=Object.assign({},usage,{attempts:usage.attempts+1});
  }else if(op==='track'){
    if(!blogId||!keyword)return trialFail_('블로그를 연결한 뒤 추적할 검색어를 입력해 주세요.');
    if(tracked.some(function(x){return trialTerm_(x.keyword)===trialTerm_(keyword);}))return trialDone_(who,r);
    if(tracked.length>=10||usage.ranks>=10)return trialFail_('검색어는 최대 10개까지 추적할 수 있고 하루 10번까지 추가할 수 있어요.');
    usage=Object.assign({},usage,{ranks:usage.ranks+1});
    d=Object.assign({},d,{tracked:tracked.concat([{keyword:keyword,checked:0,updated:0,startedAt:now,available:false}])});
  }else if(op==='refresh'){
    if(!blogId)return trialFail_('먼저 블로그를 연결하세요.');
    if(d.measureUntil>now)return trialDone_(who,r,{notice:'이미 측정 중입니다. 잠시 후 결과를 확인해 주세요.'});
    if(trialRefreshAfter_(d)>now)return trialDone_(who,r,{notice:'최근 측정값입니다. '+Math.ceil((trialRefreshAfter_(d)-now)/60000)+'분 뒤 다시 측정할 수 있어요.'});
    if((usage.refresh||0)>=3)return trialFail_('오늘 새로 측정할 수 있는 횟수를 모두 사용했어요.');
    usage=Object.assign({},usage,{refresh:(usage.refresh||0)+1});
    d=Object.assign({},d,{lastRefresh:now,measureUntil:now+300000});
  }else return trialFail_('요청을 확인해 주세요.');
  var record=trialWrite_(Object.assign({},r,{data:Object.assign({},d,{usage:usage})}));
  return {task:{record:record,op:op,keyword:keyword,blogId:blogId,now:now}};
}
function trialMeasure_(task) {
  var op=task.op,measured={at:task.now,results:[]};
  if(op==='analyze') measured.analysis=trialReadKeyword_(task.keyword);
  if((op==='refresh'&&!task.rankOnly)||op==='blog') measured.blog=trialReadBlog_(task.blogId);
  var batch=(task.record.data.tracked||[]).filter(function(x){
    if(op==='track')return x.keyword===task.keyword;
    if(op!=='refresh')return false;
    if(task.rankKeys)return task.rankKeys.indexOf(x.keyword)!==-1;
    return task.now-(x.attempted||x.startedAt||0)>=LW_RANK_GAP_;
  });
  batch.forEach(function(x){
    measured.results.push({keyword:x.keyword,startedAt:x.startedAt,read:trialReadRank_(task.blogId,x.keyword)});
  });
  return measured;
}
function trialCommit_(who,task,m) {
  if(!who.scheduled && (!who.session || !communityFreshSession_(who.session)))return communityFail_('SESSION_INVALID','다시 로그인해 주세요.');
  var r=trialFind_(who),now=Date.now();
  if(who.scheduled && who.paid && !trialPaidValid_(who.account,now))return trialFail_('이용권이 만료되었습니다.');
  if(!r||r.used||r.row!==task.record.row||r.data.forgotten||(!who.paid&&trialState_(who,r,now)!=='active'))return trialFail_('이용 기간 또는 계정 상태를 다시 확인해 주세요.');
  var d=r.data,extra={};
  if(task.op==='refresh' && d.measureUntil===task.now+300000)d=Object.assign({},d,{measureUntil:0});
  if(task.op==='analyze') {
    if(m.analysis && m.analysis.available)extra.analysis=m.analysis;
    else {
      var u=trialUsage_(d,now);
      if(trialDateKey_(task.now)===u.day)d=Object.assign({},d,{usage:Object.assign({},u,{analysis:Math.max(0,u.analysis-1)})});
      extra.notice='실측에 실패해 한도를 돌려드렸습니다. 잠시 뒤 다시 시도해 주세요.';
    }
  }
  if(m.blog) {
    if(task.op==='blog' && d.binding!==task.blogId)return trialFail_('연결 상태를 다시 확인해 주세요.');
    if(!d.blog && !(m.blog.postsAvailable && m.blog.posts.length)){
      trialWrite_(Object.assign({},r,{data:Object.assign({},d,{binding:'',waitUntil:0})}));
      return trialFail_('공개된 글을 읽지 못했어요. 주소와 RSS 공개 여부를 확인한 후 다시 연결해 주세요.');
    }
    if(m.blog.id!==task.blogId || (d.blog && d.blog.id!==m.blog.id))return trialFail_('연결된 블로그가 다릅니다.');
    if(!d.blog||d.blog.updated<=task.now){
      d=Object.assign({},d,{blog:trialMergeBlog_(d.blog,m.blog,task.now),binding:'',waitUntil:0});
    }
  }
  if(m.results.length){
    var tracked=(d.tracked||[]).map(function(x){
      var hit=m.results.find(function(h){return h.keyword===x.keyword;});
      return hit && hit.startedAt===x.startedAt && !(x.attempted>=task.now)?trialMergeRank_(x,hit.read,task.now):x;
    });
    d=Object.assign({},d,{tracked:tracked});
  }
  if(d.blog && !who.scheduled && ['blog','refresh','track'].indexOf(task.op)!==-1) {
    d=Object.assign({},d,{scheduled:d.scheduled||trialSchedule_(),scheduledPaid:!!who.paid});
  }
  return trialDone_(who,trialWrite_(Object.assign({},r,{data:d})),extra);
}
function handleLewordTrial_(data) {
  try {
    var who=trialIdentity_(data),op=data.op;
    if(who.failure)return who.failure;
    var feed=null;
    if(op==='feed'){
      if(!Object.prototype.hasOwnProperty.call(LW_TRIAL_BOARDS_,String(data.board||'')))return trialFail_('목록을 다시 선택해 주세요.');
      if(['active','paid'].indexOf(trialState_(who,trialFind_(who),Date.now()))<0)return trialFail_('체험 기간을 확인해 주세요.');
      feed=trialLoadFeed_();
    }
    var prepared=communityWithLock_(function(){
      if(!who.session || !communityFreshSession_(who.session))return communityFail_('SESSION_INVALID','다시 로그인해 주세요.');
      var r=trialFind_(who),now=Date.now(),state=trialState_(who,r,now);
      if(op==='status')return trialDone_(who,r);
      if(op==='start'){
        if(state==='paid'||state==='active')return trialDone_(who,r);
        if(state!=='eligible')return trialFail_('휴대폰 인증과 이전 체험 이력을 확인해 주세요.');
        r=trialWrite_({account:who.account,phone:who.phone,begins:now,ends:now+LW_TRIAL_DAYS_*LW_TRIAL_DAY_,data:{}});
        return trialDone_(who,r);
      }
      if(state!=='active'&&state!=='paid')return trialFail_('체험 기간이 아니거나 만료되었습니다.');
      if(!r)r={account:who.account,phone:'',begins:0,ends:0,data:{}};
      if(op==='feed')return trialFeed_(who,r,feed,data,now);
      if(op==='copy')return trialRecordCopy_(who,r,data.keyword,now);
      return trialReserve_(who,r,data,now);
    });
    if(!prepared.task)return prepared;
    var m=trialMeasure_(prepared.task);
    return communityWithLock_(function(){return trialCommit_(who,prepared.task,m);});
  }catch(e){return trialFail_('일시적으로 처리하지 못했어요. 잠시 후 다시 시도해 주세요.');}
}
