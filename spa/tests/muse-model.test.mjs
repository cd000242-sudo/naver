import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeMuseCode, validateMuseCode, normalizeMuseBoard, orderMuseCodes, reshuffleMuseCodes } from '../src/lib/museModel.mjs';

const item = (id, extra = {}) => ({ id, code: id.toUpperCase().slice(0, 6).padEnd(6, '1'), nickname: '봄날', status: 'active', createdAt: '2026-12-11T00:00:00Z', updatedAt: '2026-12-11T00:00:00Z', isMine: false, ...extra });

test('Muse accepts exactly six alphanumerics, normalized to uppercase without inner separators', () => {
  assert.equal(normalizeMuseCode(' ab12cd '), 'AB12CD');
  assert.equal(validateMuseCode(' ab12cd '), '');
  for (const invalid of ['', 'ABC12', 'ABC1234', 'ABC 123', 'ABC-12', '<a>123', 'https://muse.ai']) assert.ok(validateMuseCode(invalid));
  assert.equal(normalizeMuseCode(null), '');
  assert.ok(validateMuseCode({ toString() { throw Error('not string'); } }));
});

test('normalization excludes malformed/duplicate cards and never treats string flags as true', () => {
  const result = normalizeMuseBoard({ items: [item('a'), item('a'), null, item('b', { code: '<img>' }), item('c', { status: 'paused' }), item('d', { isMine: true }), item('e', { isMine: 'true' }), item('f', { usedAt: '2026-12-11T00:00:00Z' })] });
  assert.deepEqual(result.items.map(x => x.id), ['a', 'e']);
  assert.equal(result.items[1].isMine, false);
  assert.deepEqual(result.usedCodes, []);
  assert.equal(result.ownCode, null);
  assert.deepEqual(normalizeMuseBoard(null), { items: [], ownCode: null, usedCodes: [] });
});

test('private used snapshots survive publisher deletion and never appear in the public grid', () => {
  const result = normalizeMuseBoard({ items: [item('a'), item('b'), item('mine')], ownCode: item('mine', { isMine: true, status: 'paused' }), usedCodes: [item('a', { status: 'deleted', usedAt: '2026-12-11T00:00:00Z' }), item('a'), item('z', { usedAt: '' })] });
  assert.deepEqual(result.items.map(x => x.id), ['b']);
  assert.equal(result.ownCode.status, 'paused');
  assert.equal(result.usedCodes[0].status, 'deleted');
  assert.equal(result.usedCodes.length, 1);
});

test('normalization copies only known public fields and handles nickname/date edge cases', () => {
  const source = item('one', { nickname: '', createdAt: 'bad', ownerId: 'private-user', communityToken: 'secret' });
  const normalized = normalizeMuseBoard({ items: [source], ownCode: item('invalid', { isMine: false }), usedCodes: [item('bad', { usedAt: 'nonsense' })] });
  assert.equal(normalized.items[0].nickname, '회원');
  assert.equal(normalized.items[0].createdAt, '');
  assert.ok(!('ownerId' in normalized.items[0]));
  assert.ok(!('communityToken' in normalized.items[0]));
  assert.equal(normalized.ownCode, null);
  assert.equal(normalized.usedCodes.length, 0);
  assert.notEqual(normalized.items[0], source);
});

test('re-registering the same actual code under a different id does not make it unused again', () => {
  const result = normalizeMuseBoard({ items: [item('new', { code: 'ABC123' }), item('other')], usedCodes: [item('old', { code: 'ABC123', status: 'deleted', usedAt: '2026-12-11T00:00:00Z' })] });
  assert.deepEqual(result.items.map(card => card.id), ['other']);
});

test('random order is immutable, maintains the existing order after use/refresh, and includes new cards', () => {
  const source = Object.freeze([item('a'), item('b'), item('c')]);
  const shuffled = orderMuseCodes(source, [], () => 0);
  assert.deepEqual(source.map(x => x.id), ['a', 'b', 'c']);
  assert.deepEqual([...shuffled.map(x => x.id)].sort(), ['a', 'b', 'c']);
  assert.notDeepEqual(shuffled.map(x => x.id), source.map(x => x.id));
  assert.deepEqual(orderMuseCodes([item('a'), item('c'), item('d')], shuffled.map(x => x.id), () => 0).map(x => x.id), [...shuffled.filter(x => x.id !== 'b').map(x => x.id), 'd']);
  assert.deepEqual(orderMuseCodes([], ['a']), []);
  assert.deepEqual(orderMuseCodes([item('a')], ['a', 'a']).map(x => x.id), ['a']);
});

test('reshuffling always changes a multi-card order without changing cards or the input array', () => {
  const source = Object.freeze([Object.freeze(item('a')), Object.freeze(item('b')), Object.freeze(item('c'))]);
  for (const random of [() => 0, () => 0.999]) {
    const next = reshuffleMuseCodes(source, random);
    assert.notDeepEqual(next.map(card => card.id), source.map(card => card.id));
    assert.deepEqual([...next.map(card => card.id)].sort(), ['a', 'b', 'c']);
    assert.ok(next.every(card => source.includes(card)));
  }
  const pair = source.slice(0, 2);
  assert.deepEqual(reshuffleMuseCodes(pair, () => 0.999).map(card => card.id), ['b', 'a']);
  assert.deepEqual(source.map(card => card.id), ['a', 'b', 'c']);
  assert.deepEqual(reshuffleMuseCodes([]), []);
  assert.deepEqual(reshuffleMuseCodes([source[0]]), [source[0]]);
});
