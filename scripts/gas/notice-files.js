// Attached only to the three existing authenticated notice mutations. Data never goes into a feed.
// Notices I = public metadata JSON, J = last admin request UUID (retry protection).
var NOTICE_FILE_LIMIT_ = 10485760;
var NOTICE_FILE_CHUNK_ = 36000;
var NOTICE_FILE_ID_ = /^nf_[0-9a-f]{32}$/;

function noticeListFiles_(cell) {
  try { return noticeReadFiles_(cell); }
  catch (e) { Logger.log('[NoticeFiles] invalid metadata'); return []; }
}
function noticeReadFiles_(cell) {
  if (!cell) return [];
  var rows = JSON.parse(String(cell));
  if (!Array.isArray(rows) || rows.length > 5) throw Error('metadata');
  return rows.map(function (r) {
    if (!NOTICE_FILE_ID_.test(r.id) || !Number.isInteger(r.size) || r.size < 1 || r.size > NOTICE_FILE_LIMIT_) throw Error('metadata');
    return { id: r.id, name: String(r.name), size: r.size };
  });
}

function noticeFileFail_(message) {
  var error = Error('invalid attachment');
  error.noticeMessage = message;
  throw error;
}

function noticeFileSignature_(ext, encoded) {
  var b = Utilities.base64Decode(encoded.slice(0,128)).map(function (v) { return v & 255; });
  var head = b.map(function (v) { return ('0'+v.toString(16)).slice(-2); }).join('');
  var signature = {pdf:'255044462d', jpg:'ffd8ff', jpeg:'ffd8ff', png:'89504e470d0a1a0a', hwp:'d0cf11e0a1b11ae1'};
  if (signature[ext]) return head.indexOf(signature[ext]) === 0;
  if (ext === 'webp') return head.indexOf('52494646') === 0 && head.slice(16,24) === '57454250';
  if (ext === 'txt' || ext === 'csv') {
    if (/<svg\b/i.test(String.fromCharCode.apply(null,b))) return false;
    return /^(fffe|feff)/.test(head) || (b.slice(0,24).indexOf(0) < 0 && head.indexOf('4d5a') !== 0);
  }
  return head.indexOf('504b0304') === 0 || (ext === 'zip' && head.indexOf('504b0506') === 0);
}

function noticeNewFile_(value) {
  var name = String(value.name || '').trim();
  var ext = name.split('.').pop().toLowerCase();
  var data = value.data;
  if (name.length > 120 || /^\./.test(name) || /[\\/:*?"<>|\x00-\x1f\x7f-\x9f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/.test(name) ||
      !/\.(pdf|txt|csv|zip|hwpx?|docx|xlsx|pptx|jpe?g|png|webp)$/i.test(name)) {
    noticeFileFail_('지원하지 않는 파일 이름 또는 형식입니다.');
  }
  var size = value.size;
  if (!Number.isInteger(size) || size < 1 || size > NOTICE_FILE_LIMIT_ || typeof data !== 'string' ||
      data.length !== Math.ceil(size/3)*4 || !noticeFileEncoding_(data,size) || !noticeFileSignature_(ext,data)) {
    noticeFileFail_('파일 형식이나 크기가 올바르지 않습니다. 원본을 다시 선택하세요.');
  }
  return {id:'nf_'+Utilities.getUuid().replace(/-/g,''), name:name, size:size};
}

function noticeFileEncoding_(data,size) {
  var pad = (3-size%3)%3;
  var end = data.length-pad;
  if (data.slice(end) !== '=='.slice(0,pad)) return false;
  for (var i=0;i<end;i+=NOTICE_FILE_CHUNK_) {
    if (/[^a-zA-Z0-9+/]/.test(data.slice(i,Math.min(end,i+NOTICE_FILE_CHUNK_)))) return false;
  }
  return true;
}

function noticeFilePlan_(input, previous) {
  if (input === undefined) return {files:previous,chunks:[]};
  if (!Array.isArray(input) || input.length>5) noticeFileFail_('파일은 5개까지 첨부할 수 있습니다.');
  var total=0, chunks=[], used={};
  var files = input.map(function (v) {
    if (!v || typeof v !== 'object') noticeFileFail_('첨부 정보를 확인하세요.');
    var file;
    if (v.id !== undefined) {
      file = previous.find(function (p) {return p.id===v.id;});
      if (!file || used[file.id] || v.data !== undefined) noticeFileFail_('이미 변경된 파일입니다. 공지를 새로고침하세요.');
    } else {
      file = noticeNewFile_(v);
      for (var pos=0;pos<v.data.length;pos+=NOTICE_FILE_CHUNK_) {
        // Literal prefix prevents spreadsheet conversion of numeric strings and +/= prefixes.
        chunks.push([file.id,pos/NOTICE_FILE_CHUNK_,'b:'+v.data.slice(pos,pos+NOTICE_FILE_CHUNK_)]);
      }
    }
    used[file.id]=true;
    total+=file.size;
    if (total>NOTICE_FILE_LIMIT_) noticeFileFail_('한 공지의 첨부 파일은 합계 10MB까지 가능합니다.');
    return file;
  });
  return {files:files,chunks:chunks};
}

function noticeStoreChunks_(chunks) {
  if (!chunks.length) return;
  var ss=communitySpreadsheet_();
  var sheet=ss.getSheetByName('NoticeFiles');
  if (!sheet) {
    sheet=ss.insertSheet('NoticeFiles');
    sheet.appendRow(['fileId','part','content']);
  }
  var last=sheet.getLastRow(), capacity=sheet.getMaxRows();
  if(last+chunks.length>capacity)sheet.insertRowsAfter(capacity,last+chunks.length-capacity);
  try {
    for (var start=0; start<chunks.length; start+=48) {
      var batch=chunks.slice(start,start+48);
      sheet.getRange(last+start+1,1,batch.length,3).setValues(batch);
      SpreadsheetApp.flush();
    }
  } catch (e) {
    noticeReleaseFiles_(chunks.filter(function(r){return r[1]===0;}).map(function(r){return r[0];}));
    throw e;
  }
}

function noticeReleaseFiles_(removed) {
  if (!removed.length) return;
  try {
    var sheet=communitySpreadsheet_().getSheetByName('NoticeFiles');
    if (!sheet || sheet.getLastRow()<2) return;
    var ids=sheet.getRange(2,1,sheet.getLastRow()-1,1).getValues();
    for (var i=ids.length-1;i>=0;i--) {
      if (removed.indexOf(ids[i][0])<0) continue;
      var last=i;
      while (i>0 && removed.indexOf(ids[i-1][0])>=0) i--;
      sheet.deleteRows(i+2,last-i+1);
    }
  } catch (e) { Logger.log('[NoticeFiles] cleanup deferred'); }
}

function noticeString_(v,n) {
  var text=String(v || '').trim().slice(0,n);
  return text.charAt(0)==='=' ? '\u200b'+text : text;
}

function noticeWrite_(data, kind) {
  try {
    var sheet=getNoticesSheet_();
    var rows=sheet.getDataRange().getValues();
    var requestId=String(data.requestId || '');
    if (!/^[0-9a-f-]{36}$/i.test(requestId)) requestId='';
    var id=String(data.id || '').trim();
    var create=kind==='add';
    var idx=rows.findIndex(function(r,i){return i>0 && String(r[0])===id;});
    if (requestId) {
      var replay=rows.find(function(r,i){return i>0 && r[9]===requestId;});
      if (replay) return jsonReply_({success:true,id:String(replay[0])});
    }
    if (!create && (!id || idx<1 || communityBool_(rows[idx][7]))) noticeFileFail_('공지를 찾을 수 없습니다. 목록을 새로고침하세요.');
    var old=create?[]:rows[idx];
    var previous=noticeReadFiles_(old[8]);
    var oldIds=previous.map(function(f){return f.id;});
    if (data.expectedFiles!==undefined && JSON.stringify(data.expectedFiles)!==JSON.stringify(oldIds))
      noticeFileFail_('다른 곳에서 첨부를 변경했습니다. 새로고침 후 다시 편집하세요.');
    if (kind==='delete') {
      sheet.getRange(idx+1,8,1,3).setValues([[true,'[]',requestId]]);
      SpreadsheetApp.flush();
      communityCacheBump_('notices');
      noticeReleaseFiles_(oldIds);
      return jsonReply_({success:true,id:id});
    }
    var plan=noticeFilePlan_(data.attachments,previous);
    var now=new Date().toISOString();
    var row=create?['N-'+Date.now()+'-'+Utilities.getUuid().slice(0,6).toUpperCase(),now,'update',now.slice(0,10).replace(/-/g,'.'),'','','',false]:old.slice(0,8);
    ['badge','date','title','preview','body'].forEach(function(key,i){
      if (data[key]!==undefined) row[2+i]=noticeString_(data[key],[20,40,200,300,8000][i]);
    });
    if (!row[4] || !row[6]) noticeFileFail_('제목과 본문을 입력하세요.');
    row[7]=false;row[8]=JSON.stringify(plan.files);row[9]=requestId;
    // No active notice references the uploaded bytes until the single row write commits.
    noticeStoreChunks_(plan.chunks);
    if (create) sheet.appendRow(row);
    else sheet.getRange(idx+1,3,1,8).setValues([row.slice(2)]);
    SpreadsheetApp.flush();
    communityCacheBump_('notices');
    noticeReleaseFiles_(oldIds.filter(function(k){return !plan.files.some(function(f){return f.id===k;});}));
    return jsonReply_({success:true,id:String(row[0]),attachments:plan.files});
  } catch (e) {
    return jsonReply_({success:false,message:e.noticeMessage || '공지를 저장하지 못했습니다. 목록과 첨부 파일을 확인하세요.'});
  }
}

function handleSubmitNotice(data) { return communityWithLock_(function(){return noticeWrite_(data,'add');}); }
function handleUpdateNotice(data) { return communityWithLock_(function(){return noticeWrite_(data,'edit');}); }
function handleDeleteNotice(data) { return communityWithLock_(function(){return noticeWrite_(data,'delete');}); }

function handleGetNoticeFile_(query) {
  var denied={success:false,message:'첨부가 변경되었거나 공개되지 않은 파일입니다.'};
  var id=String(query.id || '');
  if (!NOTICE_FILE_ID_.test(id)) return jsonReply_(denied);
  try {
    // Always check the live visibility flag. Neither cached lists nor a caller-supplied path grant access.
    var rows=getNoticesSheet_().getDataRange().getValues();
    var file;
    for(var i=1;i<rows.length&&!file;i++){
      if(!rows[i][0] || communityBool_(rows[i][7])) continue;
      file=noticeListFiles_(rows[i][8]).find(function(f){return f.id===id;});
    }
    if(!file) return jsonReply_(denied);
    var sheet=communitySpreadsheet_().getSheetByName('NoticeFiles');
    if(!sheet || sheet.getLastRow()<2) return jsonReply_(denied);
    var ids=sheet.getRange(2,1,sheet.getLastRow()-1,1).getValues();
    var start=ids.findIndex(function(r){return r[0]===id;});
    var n=Math.ceil(Math.ceil(file.size/3)*4/NOTICE_FILE_CHUNK_);
    if(start<0 || start+n>ids.length) return jsonReply_(denied);
    var parts=sheet.getRange(start+2,1,n,3).getValues();
    if(parts.some(function(r,k){return r[0]!==id || r[1]!==k || String(r[2]).slice(0,2)!=='b:';})) return jsonReply_(denied);
    var data=parts.map(function(r){return r[2].slice(2);}).join('');
    if(data.length!==Math.ceil(file.size/3)*4 || !noticeFileEncoding_(data,file.size))return jsonReply_(denied);
    return jsonReply_({success:true,file:{id:id,name:file.name,size:file.size,data:data}});
  } catch(e) {return jsonReply_(denied);}
}
