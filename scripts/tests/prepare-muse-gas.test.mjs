import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { patchMuseRoutes, prepareMuseGas } from '../prepare-muse-gas.mjs';

const fixture = [
  'function communityActor_() {}',
  'function communityWithLock_() {}',
  'function communityRead_() {}',
  'function communityAppend_() {}',
  'function communityUpdate_() {}',
  'function communityCell_() {}',
  'function communityCheckWriteGap_() {}',
  'function communityMarkWrite_() {}',
  'function communitySheet1Rows_() {}',
  "var COMMUNITY_PUBLIC_ACTIONS = ['community-login', 'community-session'];",
  'function communityDispatch_(action, data) {',
  '  switch (action) {',
  "    case 'community-login': return handleCommunityLogin(data);",
  '  }',
  '}',
].join('\n');

test('patch adds only four public actions and dispatches and is idempotent', () => {
  const patched = patchMuseRoutes(fixture);
  for (const action of ['muse-codes-list', 'muse-code-save', 'muse-code-delete', 'muse-code-use']) {
    assert.equal(patched.match(new RegExp("'" + action + "'", 'g')).length, 2);
  }
  assert.ok(patched.includes("case 'community-login': return handleCommunityLogin(data);"));
  assert.equal(patchMuseRoutes(patched), patched);
});

test('patch preserves CRLF and refuses stale, partial or ambiguous dispatch sources', () => {
  const crlf = fixture.replace(/\n/g, '\r\n');
  assert.ok(!patchMuseRoutes(crlf).replace(/\r\n/g, '').includes('\n'));
  assert.throws(() => patchMuseRoutes('function doPost() {}'), /missing|missing|required/i);
  assert.throws(() => patchMuseRoutes(fixture + '\nvar COMMUNITY_PUBLIC_ACTIONS = [];'), /ambiguous|exactly/i);
  assert.throws(() => patchMuseRoutes(fixture.replace("'community-session'", "'muse-code-use'")), /partial|incomplete/i);
});

test('prepare backs up every deploy source outside the clasp directory and preserves unrelated files', async () => {
  const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'muse-gas-test-'));
  const deploy = path.join(temporary, 'deploy');
  const backup = path.join(temporary, 'before');
  try {
    await fs.mkdir(deploy);
    await fs.writeFile(path.join(deploy, 'Code.js'), fixture);
    await fs.writeFile(path.join(deploy, 'SecurityGuards.js'), 'var guard = 1;');
    await fs.writeFile(path.join(deploy, 'KeywordApi.js'), 'var keyword = 1;');
    await fs.writeFile(path.join(deploy, 'appsscript.json'), '{"runtimeVersion":"V8"}');
    await fs.writeFile(path.join(deploy, '.clasp.json'), '{"scriptId":"fake-script"}');
    const result = await prepareMuseGas({ directory: deploy, backupDirectory: backup });
    assert.equal(result.changed, true);
    assert.equal(await fs.readFile(path.join(backup, 'Code.js'), 'utf8'), fixture);
    assert.equal(await fs.readFile(path.join(deploy, 'SecurityGuards.js'), 'utf8'), 'var guard = 1;');
    assert.equal(await fs.readFile(path.join(deploy, 'KeywordApi.js'), 'utf8'), 'var keyword = 1;');
    assert.ok((await fs.readFile(path.join(deploy, 'MuseReferrals.js'), 'utf8')).includes('handleMuseCodesList'));
    assert.ok((await fs.stat(path.join(backup, 'manifest.json'))).isFile());
    await assert.rejects(() => prepareMuseGas({ directory: deploy, backupDirectory: path.join(deploy, 'nested') }), /outside/i);
    await assert.rejects(() => prepareMuseGas({ directory: deploy, backupDirectory: backup }), /exist/i);
    const repeat = await prepareMuseGas({ directory: deploy, backupDirectory: path.join(temporary, 'again') });
    assert.equal(repeat.changed, false);
  } finally {
    // This exact directory was created by mkdtemp above, wholly inside the OS temporary directory.
    await fs.rm(temporary, { recursive: true, force: true });
  }
});
