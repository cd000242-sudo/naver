// Stagger public reads. The lock only covers reservation and commit, never UrlFetch.
function trialDue_(now) {
  var sheet=trialSheet_(false);
  if(!sheet || sheet.getLastRow()<2)return null;
  var rows=sheet.getRange(2,1,sheet.getLastRow()-1,5).getValues();
  var key=trialDateKey_(now);
  for(var n=0;n<rows.length;n++){
    var values=rows[n],end=Number(values[3]);
    if(!end||end<=now||String(values[0]).indexOf('a_')!==0)continue;
    var d=JSON.parse(values[4]);
    if(d.forgotten||!d.blog||d.measuredDay===key||trialDateKey_(d.blog.updated)===key)continue;
    var row=trialWrite_({account:values[0],phone:values[1],begins:Number(values[2]),ends:end,
      row:n+2,data:Object.assign({},d,{measuredDay:key})});
    return {record:row,op:'refresh',now:now,blogId:d.blog.id};
  }
  return null;
}
function runLewordTrialDaily(){
  var start=Date.now();
  if(!getPlatformRuntimeSettings('LEWORD').serviceEnabled)return;
  for(var k=0;k<6 && Date.now()-start<95000;k++){
    var task=communityWithLock_(function(){return trialDue_(Date.now());});
    if(!task||!task.record)return;
    var who={account:task.record.account,phone:task.record.phone,paid:false,scheduled:true};
    var m=trialMeasure_(task);
    communityWithLock_(function(){return trialCommit_(who,task,m);});
  }
}
