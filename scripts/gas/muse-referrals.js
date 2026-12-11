/**
 * Muse referral sharing for Leaders Pro (Apps Script V8, 2026-12-11).
 * Uses the site's existing verified community sessions and guarded Sheet writes.
 * This module contains no credentials. Deploy beside Code.js with the route patch helper.
 * A used mark is the viewer's own record, never proof of a Muse reward or global exhaustion.
 */
var MUSE_REFERRAL_NEW_LIMIT_ = 5;

function museReferralSchema_() {
  COMMUNITY_SHEETS_ = Object.assign({}, COMMUNITY_SHEETS_, {
    museReferrals: { name: 'MuseReferrals', headers: ['referralId', 'userId', 'code', 'nickname', 'status', 'createdAt', 'updatedAt'] },
    museReferralUses: { name: 'MuseReferralUses', headers: ['userId', 'referralId', 'code', 'nickname', 'usedAt'] }
  });
}

function museReferralData_(data) {
  return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
}

function museReferralCode_(value) {
  if (typeof value !== 'string') return '';
  var code = value.trim().toUpperCase();
  return /^[A-Z0-9]{6}$/.test(code) ? code : '';
}

function museReferralBlocked_(actor) {
  var blocked = function (value) { return /^(true|1|y|yes)$/i.test(String(value || '').trim()); };
  if (actor.member && blocked(actor.member.blocked)) return true;
  // A licence can be blocked after a community session was issued. Recheck its authoritative row.
  var licence = communitySheet1Rows_();
  var idCol = findColumnIndex(licence.headers, 'userId');
  var usedCol = findColumnIndex(licence.headers, 'used');
  var blockedCol = findColumnIndex(licence.headers, 'blocked');
  if (idCol < 1 || blockedCol < 1) return false;
  return licence.rows.some(function (row) {
    return String(row[idCol - 1] || '').trim() === actor.userId
      && (usedCol < 1 || communityBool_(row[usedCol - 1])) && blocked(row[blockedCol - 1]);
  });
}

function museReferralActor_(data, allowGuest) {
  if (allowGuest && !data.communityToken) return { ok: true, actor: null };
  var auth = communityActor_(data, {});
  if (!auth.ok) return auth;
  if (museReferralBlocked_(auth.actor)) {
    return { ok: false, response: communityFail_('USER_BLOCKED', '이 계정으로는 코드 공유를 이용할 수 없습니다. 운영자에게 문의해 주세요.') };
  }
  return auth;
}

function museReferralItem_(row, actor, usedAt) {
  var item = {
    id: String(row.referralId), code: String(row.code), nickname: String(row.nickname || '회원'),
    status: row.status === 'active' || row.status === 'paused' ? row.status : 'deleted',
    createdAt: communityIso_(row.createdAt), updatedAt: communityIso_(row.updatedAt),
    isMine: !!(actor && String(row.userId) === actor.userId)
  };
  return usedAt ? Object.assign({}, item, { usedAt: communityIso_(usedAt) }) : item;
}

function museReferralOwn_(rows, userId) {
  return rows.filter(function (row) { return String(row.userId) === userId && row.status !== 'deleted'; })[0] || null;
}

function museReferralUseRow_(rows, userId, id) {
  return rows.filter(function (row) { return String(row.userId) === userId && String(row.referralId) === id; })[0] || null;
}

function handleMuseCodesList(raw) {
  var data = museReferralData_(raw);
  var auth = museReferralActor_(data, true);
  if (!auth.ok) return auth.response;
  museReferralSchema_();
  var actor = auth.actor;
  var rows = communityRead_('museReferrals').rows;
  var own = actor ? museReferralOwn_(rows, actor.userId) : null;
  // Do not even read the private history sheet for guests.
  var uses = actor ? communityRead_('museReferralUses').rows.filter(function (row) {
    return String(row.userId) === actor.userId && !!communityIso_(row.usedAt);
  }) : [];
  var usedIds = uses.map(function (row) { return String(row.referralId); });
  var items = rows.filter(function (row) {
    return row.status === 'active' && (!actor || String(row.userId) !== actor.userId)
      && usedIds.indexOf(String(row.referralId)) < 0;
  }).map(function (row) { return museReferralItem_(row, actor); });
  var usedCodes = uses.map(function (use) {
    var row = rows.filter(function (candidate) { return String(candidate.referralId) === String(use.referralId); })[0];
    var snapshot = row || { referralId: use.referralId, code: use.code, nickname: use.nickname, status: 'deleted', createdAt: '', updatedAt: '' };
    return museReferralItem_(snapshot, actor, use.usedAt);
  }).sort(function (a, b) { return a.usedAt < b.usedAt ? 1 : a.usedAt > b.usedAt ? -1 : 0; });
  return communityOk_({ items: items, ownCode: own ? museReferralItem_(own, actor) : null, usedCodes: usedCodes });
}

function museReferralWrite_(raw, run) {
  var data = museReferralData_(raw);
  return communityWithLock_(function () {
    // Authenticate after obtaining the lock: revoked sessions and competing writes are read freshly.
    var auth = museReferralActor_(data, false);
    if (!auth.ok) return auth.response;
    museReferralSchema_();
    return run(data, auth.actor);
  });
}

function museReferralSaveCheck_(data, actor, rows) {
  var code = museReferralCode_(data.code);
  if (!code) return { response: communityFail_('INVALID_CODE', '뮤즈 추천코드는 영문·숫자 6자리로 입력해 주세요.') };
  var status = data.status === undefined ? 'active' : data.status;
  if (status !== 'active' && status !== 'paused') return { response: communityFail_('INVALID_STATUS', '공유 상태를 다시 선택해 주세요.') };
  if (!actor.nickname) return { response: communityFail_('NICKNAME_REQUIRED', '내 정보에서 닉네임을 설정한 뒤 등록해 주세요.') };
  var own = museReferralOwn_(rows, actor.userId);
  if (own && String(own.code) !== code) return { response: communityFail_('CODE_ALREADY_REGISTERED', '계정당 코드 하나만 공유할 수 있어요. 기존 코드를 삭제한 뒤 다시 등록해 주세요.') };
  var same = rows.filter(function (row) { return String(row.code) === code; })[0] || null;
  if (same && String(same.userId) !== actor.userId) return { response: communityFail_('CODE_TAKEN', '이미 다른 회원이 등록한 코드입니다.') };
  return { code: code, status: status, previous: own || same };
}

function handleMuseCodeSave(raw) {
  return museReferralWrite_(raw, function (data, actor) {
    var rows = communityRead_('museReferrals').rows;
    var check = museReferralSaveCheck_(data, actor, rows);
    if (check.response) return check.response;
    var previous = check.previous;
    if (previous && previous.status === check.status && String(previous.nickname) === actor.nickname) {
      return communityOk_({ item: museReferralItem_(previous, actor) });
    }
    var since = Date.now() - 24 * 60 * 60 * 1000;
    var recent = rows.filter(function (row) { return String(row.userId) === actor.userId && new Date(row.createdAt).getTime() >= since; }).length;
    if (!previous && recent >= MUSE_REFERRAL_NEW_LIMIT_) return communityFail_('REGISTRATION_LIMIT', '새 코드 등록은 24시간에 5개까지 가능합니다. 기존 코드는 공유를 다시 켤 수 있어요.');
    var gap = communityCheckWriteGap_(actor);
    if (gap) return gap;
    var now = new Date();
    var stored = {
      referralId: previous ? String(previous.referralId) : communityNewId_('mr_'),
      userId: actor.userId, code: check.code, nickname: actor.nickname, status: check.status,
      createdAt: previous ? previous.createdAt : now, updatedAt: now
    };
    if (previous) communityUpdate_('museReferrals', previous.__row, stored);
    else communityAppend_('museReferrals', stored);
    communityMarkWrite_(actor);
    return communityOk_({ item: museReferralItem_(stored, actor) });
  });
}

function handleMuseCodeDelete(raw) {
  return museReferralWrite_(raw, function (data, actor) {
    var id = typeof data.id === 'string' ? data.id.trim() : '';
    if (!/^mr_[A-Za-z0-9_]{1,40}$/.test(id)) return communityFail_('INVALID_ID', '삭제할 추천코드를 다시 선택해 주세요.');
    var own = communityRead_('museReferrals').rows.filter(function (row) {
      return String(row.referralId) === id && String(row.userId) === actor.userId;
    })[0];
    if (!own) return communityFail_('CODE_CHANGED', '코드가 변경되었습니다. 목록을 새로 불러와 주세요.');
    if (own.status === 'deleted') return communityOk_({ deleted: true });
    var gap = communityCheckWriteGap_(actor);
    if (gap) return gap;
    // Soft deletion keeps code identity stable for personal histories and prevents another member claiming it.
    communityUpdate_('museReferrals', own.__row, { status: 'deleted', updatedAt: new Date() });
    communityMarkWrite_(actor);
    return communityOk_({ deleted: true });
  });
}

function museReferralUseCheck_(data, actor, rows, uses) {
  if (typeof data.used !== 'boolean') return { response: communityFail_('INVALID_USE', '사용 표시 상태를 다시 선택해 주세요.') };
  var id = typeof data.id === 'string' ? data.id.trim() : '';
  if (!/^mr_[A-Za-z0-9_]{1,40}$/.test(id)) return { response: communityFail_('INVALID_ID', '추천코드를 다시 선택해 주세요.') };
  var previous = museReferralUseRow_(uses, actor.userId, id);
  var row = rows.filter(function (candidate) { return String(candidate.referralId) === id; })[0] || null;
  if (row && String(row.userId) === actor.userId) return { response: communityFail_('SELF_REFERRAL', '내 코드에는 사용 표시를 할 수 없습니다.') };
  if (data.used && !(previous && previous.usedAt) && (!row || row.status !== 'active')) {
    return { response: communityFail_('CODE_UNAVAILABLE', '현재 공유 중인 코드가 아닙니다. 목록을 새로 불러와 주세요.') };
  }
  return { id: id, previous: previous, row: row };
}

function handleMuseCodeUse(raw) {
  return museReferralWrite_(raw, function (data, actor) {
    var rows = communityRead_('museReferrals').rows;
    var uses = communityRead_('museReferralUses').rows;
    var check = museReferralUseCheck_(data, actor, rows, uses);
    if (check.response) return check.response;
    var previous = check.previous;
    var done = !!(previous && previous.usedAt);
    if (done === data.used) return communityOk_({ id: check.id, used: data.used });
    var gap = communityCheckWriteGap_(actor);
    if (gap) return gap;
    var now = data.used ? new Date() : '';
    if (previous) communityUpdate_('museReferralUses', previous.__row, { usedAt: now });
    else communityAppend_('museReferralUses', { userId: actor.userId, referralId: check.id, code: check.row.code, nickname: check.row.nickname, usedAt: now });
    communityMarkWrite_(actor);
    return communityOk_({ id: check.id, used: data.used, usedAt: communityIso_(now) });
  });
}
