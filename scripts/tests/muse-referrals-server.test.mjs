import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const sourcePath = fileURLToPath(new URL('../gas/muse-referrals.js', import.meta.url));
const source = fs.readFileSync(sourcePath, 'utf8');
const stamp = '2026-12-11T01:00:00.000Z';
const record = (overrides = {}) => ({ referralId: 'mr_a', userId: 'alice', code: 'ABC123', nickname: '앨리스', status: 'active', createdAt: stamp, updatedAt: stamp, __row: 2, ...overrides });
const usage = (overrides = {}) => ({ userId: 'bob', referralId: 'mr_a', code: 'ABC123', nickname: '앨리스', usedAt: stamp, __row: 2, ...overrides });

function server(options = {}) {
  const rows = { museReferrals: [], museReferralUses: [], ...structuredClone(options.rows || {}) };
  const members = {
    alice: { userId: 'alice', nickname: '앨리스' }, bob: { userId: 'bob', nickname: '보라' },
    carol: { userId: 'carol', nickname: '초록' }, blank: { userId: 'blank', nickname: '' },
    ...(options.members || {}),
  };
  const counts = { locks: 0, writes: 0, stamps: 0, actorInsideLock: [], reads: [] };
  let locked = false;
  let nextId = 0;
  const state = { revoked: false, gap: null, onLock: null };
  const context = vm.createContext({
    Date, String, Object, Array, Number, Boolean, Math, RegExp, JSON,
    COMMUNITY_SHEETS_: { members: { name: 'CommunityMembers', headers: ['userId'] } },
    communityOk_: value => ({ ok: true, ...value }),
    communityFail_: (code, message, extra) => ({ ok: false, code, message, ...extra }),
    communityIso_: value => value ? new Date(value).toISOString() : '',
    communityBool_: value => value === true || String(value).toUpperCase() === 'TRUE',
    communityActor_: data => {
      counts.actorInsideLock.push(locked);
      if (!data.communityToken) return { ok: false, response: { ok: false, code: 'LOGIN_REQUIRED' } };
      const member = members[data.communityToken];
      if (!member || state.revoked) return { ok: false, response: { ok: false, code: 'SESSION_INVALID' } };
      return { ok: true, actor: { userId: member.userId, nickname: member.nickname, member, role: 'community', sessionRow: { tokenHash: data.communityToken, __row: 2 } } };
    },
    communitySheet1Rows_: () => ({ headers: ['userId', 'used', 'blocked'], rows: options.licenseRows || [] }),
    findColumnIndex: (headers, field) => headers.indexOf(field) + 1,
    communityRead_: key => { counts.reads.push(key); return { rows: structuredClone(rows[key] || []) }; },
    communityAppend_: (key, value) => {
      assert.equal(locked, true, 'append must be in a lock');
      rows[key] = [...rows[key], { ...structuredClone(value), __row: rows[key].length + 2 }];
      counts.writes++; return value;
    },
    communityUpdate_: (key, row, patch) => {
      assert.equal(locked, true, 'update must be in a lock');
      rows[key] = rows[key].map(value => value.__row === row ? { ...value, ...structuredClone(patch) } : value);
      counts.writes++;
    },
    communityWithLock_: run => {
      assert.equal(locked, false, 'no nested lock');
      locked = true; counts.locks++;
      try { if (state.onLock) { const hook = state.onLock; state.onLock = null; hook(rows); } return run(); }
      finally { locked = false; }
    },
    communityCheckWriteGap_: () => state.gap,
    communityMarkWrite_: () => { assert.equal(locked, true); counts.stamps++; },
    communityNewId_: prefix => prefix + (++nextId).toString(16).padStart(16, '0'),
  });
  new vm.Script(source, { filename: sourcePath }).runInContext(context);
  const invoke = (name, data = {}) => JSON.parse(JSON.stringify(context[name](data)));
  return { context, rows, counts, state,
    list: data => invoke('handleMuseCodesList', data), save: data => invoke('handleMuseCodeSave', data),
    remove: data => invoke('handleMuseCodeDelete', data), use: data => invoke('handleMuseCodeUse', data),
  };
}

test('guest sees only public active codes and never receives account identity or personal history', () => {
  const s = server({ rows: { museReferrals: [record(), record({ referralId: 'mr_b', status: 'paused', __row: 3 }), record({ referralId: 'mr_c', status: 'deleted', __row: 4 })], museReferralUses: [usage()] } });
  const result = s.list({ userId: 'bob', isOwner: true });
  assert.equal(result.ok, true); assert.equal(result.items.length, 1);
  assert.equal(result.ownCode, null); assert.deepEqual(result.usedCodes, []);
  assert.equal(result.items[0].userId, undefined); assert.equal(result.items[0].__row, undefined);
  assert.equal(result.items[0].isMine, false); assert.equal(result.items[0].usedAt, undefined);
  assert.ok(!s.counts.reads.includes('museReferralUses'));
});

test('a supplied invalid session is rejected instead of silently becoming a guest', () => {
  const s = server(); assert.equal(s.list({ communityToken: 'fake' }).code, 'SESSION_INVALID');
  assert.equal(s.counts.reads.length, 0);
});

test('all writes require a verified token and ignore an admin token or spoofed user id', () => {
  for (const method of ['save', 'remove', 'use']) {
    const s = server();
    assert.equal(s[method]({ userId: 'alice', adminToken: 'pretend', code: 'ABC123', id: 'mr_a', used: true }).code, 'LOGIN_REQUIRED');
    assert.equal(s[method]({ communityToken: 'invalid', code: 'ABC123', id: 'mr_a', used: true }).code, 'SESSION_INVALID');
    assert.equal(s.counts.writes, 0);
  }
});

test('registration takes identity and nickname only from the verified session', () => {
  const s = server();
  const result = s.save({ communityToken: 'bob', code: ' abc123 ', status: 'active', userId: 'alice', nickname: '<img src=x>', role: 'owner' });
  assert.equal(result.ok, true); assert.equal(result.item.code, 'ABC123');
  assert.equal(result.item.nickname, '보라'); assert.equal(result.item.isMine, true);
  assert.equal(s.rows.museReferrals[0].userId, 'bob'); assert.equal(result.item.userId, undefined);
  assert.ok(s.counts.actorInsideLock.every(Boolean)); assert.equal(s.counts.stamps, 1);
});

test('invalid code, status, nickname and non-object payloads never write', () => {
  for (const code of ['', 'ABCDE', 'ABCDEFG', '한글코드12', '=SUM(1)', '<x>123', 'AB C12', {}, 123456]) {
    const s = server(); assert.equal(s.save({ communityToken: 'alice', code }).ok, false); assert.equal(s.counts.writes, 0);
  }
  const s = server();
  assert.equal(s.save({ communityToken: 'alice', code: 'ABC123', status: 'deleted' }).code, 'INVALID_STATUS');
  assert.equal(s.save({ communityToken: 'blank', code: 'ABC123' }).code, 'NICKNAME_REQUIRED');
  assert.equal(s.save(null).ok, false); assert.equal(s.use(null).ok, false); assert.equal(s.remove(null).ok, false);
  assert.equal(s.list(null).ok, true); assert.equal(s.counts.writes, 0);
});

test('each account has one live registration; repeated same save is idempotent and supports pause/resume', () => {
  const s = server();
  const first = s.save({ communityToken: 'alice', code: 'ABC123' });
  assert.equal(first.ok, true);
  s.state.gap = { ok: false, code: 'TOO_FAST' };
  assert.equal(s.save({ communityToken: 'alice', code: 'ABC123' }).ok, true);
  assert.equal(s.rows.museReferrals.length, 1);
  assert.equal(s.save({ communityToken: 'alice', code: 'XYZ789' }).code, 'CODE_ALREADY_REGISTERED');
  s.state.gap = null;
  assert.equal(s.save({ communityToken: 'alice', code: 'ABC123', status: 'paused' }).item.status, 'paused');
  assert.equal(s.list({}).items.length, 0);
  assert.equal(s.list({ communityToken: 'alice' }).ownCode.status, 'paused');
  assert.equal(s.save({ communityToken: 'alice', code: 'ABC123', status: 'active' }).item.status, 'active');
});

test('duplicate code is rejected, including paused/deleted codes owned by someone else', () => {
  for (const status of ['active', 'paused', 'deleted']) {
    const s = server({ rows: { museReferrals: [record({ status })] } });
    assert.equal(s.save({ communityToken: 'bob', code: 'abc123' }).code, 'CODE_TAKEN');
    assert.equal(s.counts.writes, 0);
  }
});

test('simultaneous contenders are checked after acquiring the lock, never from an earlier snapshot', () => {
  const s = server();
  s.state.onLock = rows => { rows.museReferrals = [record()]; };
  assert.equal(s.save({ communityToken: 'bob', code: 'ABC123' }).code, 'CODE_TAKEN');
  assert.equal(s.counts.writes, 0);
  const own = server(); own.state.onLock = rows => { rows.museReferrals = [record({ userId: 'bob' })]; };
  assert.equal(own.save({ communityToken: 'bob', code: 'DEF456' }).code, 'CODE_ALREADY_REGISTERED');
});

test('session revoked while waiting for lock cannot write', () => {
  for (const method of ['save', 'remove', 'use']) {
    const s = server({ rows: { museReferrals: [record()] } });
    s.state.onLock = () => { s.state.revoked = true; };
    assert.equal(s[method]({ communityToken: 'bob', code: 'DEF456', id: 'mr_a', used: true }).code, 'SESSION_INVALID');
    assert.equal(s.counts.writes, 0);
  }
});

test('blocked community or licensed members cannot access private state or mutate it', () => {
  for (const options of [{ members: { bob: { userId: 'bob', nickname: '보라', blocked: true } } }, { licenseRows: [['bob', true, 'TRUE']] }, { licenseRows: [['bob', true, 'yes']] }]) {
    const s = server(options);
    for (const method of ['list', 'save', 'remove', 'use']) assert.equal(s[method]({ communityToken: 'bob', code: 'DEF456', id: 'mr_a', used: true }).code, 'USER_BLOCKED');
    assert.equal(s.counts.writes, 0);
  }
  const unassigned = server({ licenseRows: [['bob', false, true], ['alice', true, true]] });
  assert.equal(unassigned.save({ communityToken: 'bob', code: 'DEF456' }).ok, true);
});

test('used code moves only for its viewer; repeated mark and undo are idempotent', () => {
  const s = server({ rows: { museReferrals: [record()] } });
  assert.equal(s.use({ communityToken: 'bob', id: 'mr_a', used: true, userId: 'carol' }).ok, true);
  const mine = s.list({ communityToken: 'bob' });
  assert.equal(mine.items.length, 0); assert.equal(mine.usedCodes.length, 1); assert.ok(mine.usedCodes[0].usedAt);
  assert.equal(s.list({ communityToken: 'carol' }).items.length, 1); assert.equal(s.list({ communityToken: 'carol' }).usedCodes.length, 0);
  assert.equal(s.list({ communityToken: 'alice' }).ownCode.code, 'ABC123');
  const writes = s.counts.writes;
  s.state.gap = { ok: false, code: 'TOO_FAST' };
  assert.equal(s.use({ communityToken: 'bob', id: 'mr_a', used: true }).ok, true); assert.equal(s.counts.writes, writes);
  s.state.gap = null;
  assert.equal(s.use({ communityToken: 'bob', id: 'mr_a', used: false }).ok, true);
  assert.equal(s.use({ communityToken: 'bob', id: 'mr_a', used: false }).ok, true);
  assert.equal(s.list({ communityToken: 'bob' }).items.length, 1); assert.equal(s.list({ communityToken: 'bob' }).usedCodes.length, 0);
  assert.equal(s.use({ communityToken: 'bob', id: 'mr_a', used: true }).ok, true); assert.equal(s.rows.museReferralUses.length, 1);
});

test('self-use, unavailable code and malformed use data are rejected', () => {
  const s = server({ rows: { museReferrals: [record(), record({ referralId: 'mr_b', status: 'paused', __row: 3 })] } });
  assert.equal(s.use({ communityToken: 'alice', id: 'mr_a', used: true }).code, 'SELF_REFERRAL');
  assert.equal(s.use({ communityToken: 'bob', id: 'mr_b', used: true }).code, 'CODE_UNAVAILABLE');
  assert.equal(s.use({ communityToken: 'bob', id: 'mr_missing', used: true }).code, 'CODE_UNAVAILABLE');
  for (const used of ['true', 1, null, undefined]) assert.equal(s.use({ communityToken: 'bob', id: 'mr_a', used }).code, 'INVALID_USE');
  assert.equal(s.use({ communityToken: 'bob', id: '../../', used: true }).code, 'INVALID_ID');
  assert.equal(s.counts.writes, 0);
});

test('deletion targets the specific verified-owner record and rejects foreign or malformed ids', () => {
  const s = server({ rows: { museReferrals: [record(), record({ referralId: 'mr_b', userId: 'bob', code: 'DEF456', __row: 3 })] } });
  assert.equal(s.remove({ communityToken: 'bob', id: 'mr_a', userId: 'alice' }).code, 'CODE_CHANGED');
  assert.equal(s.remove({ communityToken: 'bob' }).code, 'INVALID_ID');
  assert.equal(s.remove({ communityToken: 'bob', id: 'mr_b' }).ok, true);
  assert.equal(s.rows.museReferrals[0].status, 'active'); assert.equal(s.rows.museReferrals[1].status, 'deleted');
  const writes = s.counts.writes; assert.equal(s.remove({ communityToken: 'bob', id: 'mr_b' }).ok, true); assert.equal(s.counts.writes, writes);
  assert.equal(s.list({ communityToken: 'bob' }).ownCode, null);
});

test('a stale tab deleting an old code cannot delete the newly registered replacement', () => {
  const s = server({ rows: { museReferrals: [record()] } });
  assert.equal(s.remove({ communityToken: 'alice', id: 'mr_a' }).ok, true);
  assert.equal(s.save({ communityToken: 'alice', code: 'NEW123' }).ok, true);
  assert.equal(s.remove({ communityToken: 'alice', id: 'mr_a' }).ok, true);
  assert.equal(s.list({ communityToken: 'alice' }).ownCode.code, 'NEW123');
});

test('deleted or missing registrations remain only in the using member’s history and can be unmarked', () => {
  const s = server({ rows: { museReferrals: [record()], museReferralUses: [usage(), usage({ userId: 'carol', referralId: 'mr_absent', code: 'OLD123', __row: 3 })] } });
  s.remove({ communityToken: 'alice', id: 'mr_a' });
  assert.equal(s.list({}).items.length, 0); assert.equal(s.list({}).usedCodes.length, 0);
  const history = s.list({ communityToken: 'bob' }).usedCodes;
  assert.equal(history.length, 1); assert.equal(history[0].status, 'deleted'); assert.equal(history[0].code, 'ABC123');
  const absent = s.list({ communityToken: 'carol' }).usedCodes;
  assert.equal(absent.length, 1); assert.equal(absent[0].code, 'OLD123'); assert.equal(absent[0].status, 'deleted');
  assert.equal(s.use({ communityToken: 'carol', id: 'mr_absent', used: false }).ok, true);
  assert.equal(s.list({ communityToken: 'carol' }).usedCodes.length, 0);
  assert.equal(s.save({ communityToken: 'alice', code: 'ABC123' }).item.id, 'mr_a');
  assert.equal(s.list({ communityToken: 'bob' }).usedCodes.length, 1);
});

test('write throttling leaves data unchanged and returns the existing retry response', () => {
  for (const method of ['save', 'remove', 'use']) {
    const s = server({ rows: { museReferrals: [record()] } });
    s.state.gap = { ok: false, code: 'TOO_FAST', retryAfterMs: 1500 };
    const data = method === 'remove' ? { communityToken: 'alice', id: 'mr_a' } : { communityToken: 'bob', code: 'DEF456', id: 'mr_a', used: true };
    assert.equal(s[method](data).retryAfterMs, 1500); assert.equal(s.counts.writes, 0);
  }
});

test('delete/register churn is limited to five new identities per rolling day', () => {
  const now = new Date().toISOString();
  const s = server({ rows: { museReferrals: Array.from({ length: 5 }, (_, i) => record({ referralId: 'mr_' + i, code: 'CODE0' + i, status: 'deleted', createdAt: now, __row: i + 2 })) } });
  assert.equal(s.save({ communityToken: 'alice', code: 'NEW123' }).code, 'REGISTRATION_LIMIT');
  assert.equal(s.counts.writes, 0);
  assert.equal(s.save({ communityToken: 'alice', code: 'CODE01' }).ok, true);
});
