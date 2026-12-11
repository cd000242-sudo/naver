#!/usr/bin/env node
/** Prepare a freshly pulled clasp directory; never uploads or deploys anything. */
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const modulePath = fileURLToPath(new URL('./gas/muse-referrals.js', import.meta.url));
const actions = Object.freeze({
  'muse-codes-list': 'handleMuseCodesList',
  'muse-code-save': 'handleMuseCodeSave',
  'muse-code-delete': 'handleMuseCodeDelete',
  'muse-code-use': 'handleMuseCodeUse',
});
const required = ['communityActor_', 'communityWithLock_', 'communityRead_', 'communityAppend_',
  'communityUpdate_', 'communityCell_', 'communityCheckWriteGap_', 'communityMarkWrite_', 'communitySheet1Rows_'];
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

export function patchMuseRoutes(source) {
  for (const name of required) {
    if (!new RegExp('function\\s+' + name + '\\s*\\(').test(source)) throw new Error('Required current community helper missing: ' + name);
  }
  const publicLists = [...source.matchAll(/var\s+COMMUNITY_PUBLIC_ACTIONS\s*=\s*\[([\s\S]*?)\];/g)];
  const dispatchers = [...source.matchAll(/function\s+communityDispatch_\s*\(/g)];
  if (publicLists.length !== 1 || dispatchers.length !== 1) throw new Error('Expected exactly one public action list and dispatcher; source is ambiguous.');
  const publicList = publicLists[0];
  const dispatchAt = dispatchers[0].index;
  const dispatcher = source.slice(dispatchAt);
  const existingPublic = Object.keys(actions).filter(action => publicList[1].includes("'" + action + "'"));
  const existingCases = Object.entries(actions).filter(([action, handler]) => dispatcher.includes("case '" + action + "': return " + handler + '(data);'));
  if (existingPublic.length === 4 && existingCases.length === 4) return source;
  if (existingPublic.length || Object.keys(actions).some(action => dispatcher.includes("'" + action + "'"))) throw new Error('Partial Muse route patch found; review it before applying.');
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  const routeLines = Object.entries(actions).map(([action, handler]) => "      case '" + action + "': return " + handler + '(data);').join(eol);
  const patchedDispatcher = dispatcher.replace(/switch\s*\(\s*action\s*\)\s*\{/, match => match + eol + routeLines);
  if (patchedDispatcher === dispatcher) throw new Error('Dispatcher switch missing.');
  const patched = (source.slice(0, dispatchAt) + patchedDispatcher).replace(publicList[0],
    publicList[0].replace('[', '[' + eol + '  ' + Object.keys(actions).map(action => "'" + action + "'").join(', ') + ','));
  new vm.Script(patched, { filename: 'Code.js' });
  return patched;
}

function outside(directory, target) {
  const relative = path.relative(directory, target);
  return relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative);
}

export async function prepareMuseGas({ directory, backupDirectory }) {
  const deploy = await fs.realpath(path.resolve(directory));
  const backup = path.resolve(backupDirectory);
  if (!outside(deploy, backup)) throw new Error('Backup must be outside the clasp deploy directory.');
  const backupParent = await fs.realpath(path.dirname(backup));
  const resolvedBackup = path.join(backupParent, path.basename(backup));
  if (!outside(deploy, resolvedBackup)) throw new Error('Resolved backup must be outside the clasp deploy directory.');
  const original = await fs.readFile(path.join(deploy, 'Code.js'), 'utf8');
  const patched = patchMuseRoutes(original);
  const module = await fs.readFile(modulePath, 'utf8');
  new vm.Script(module, { filename: 'MuseReferrals.js' });
  // Validate the expected runtime/config before changing any existing file.
  JSON.parse(await fs.readFile(path.join(deploy, '.clasp.json'), 'utf8'));
  JSON.parse(await fs.readFile(path.join(deploy, 'appsscript.json'), 'utf8'));
  await fs.mkdir(resolvedBackup); // Refuses an existing directory; previous backups are never overwritten.
  const entries = await fs.readdir(deploy, { withFileTypes: true });
  const files = entries.filter(entry => entry.isFile() && (/\.(?:js|gs|html)$/.test(entry.name)
    || ['appsscript.json', '.clasp.json', '.claspignore'].includes(entry.name))).map(entry => entry.name);
  const hashes = {};
  for (const name of files) {
    const bytes = await fs.readFile(path.join(deploy, name));
    await fs.writeFile(path.join(resolvedBackup, name), bytes, { flag: 'wx' });
    hashes[name] = hash(bytes);
  }
  await fs.writeFile(path.join(resolvedBackup, 'manifest.json'), JSON.stringify({ createdAt: new Date().toISOString(), files: hashes }, null, 2) + '\n', { flag: 'wx' });
  await fs.writeFile(path.join(deploy, 'Code.js'), patched, 'utf8');
  await fs.writeFile(path.join(deploy, 'MuseReferrals.js'), module, 'utf8');
  return { directory: deploy, backupDirectory: resolvedBackup, changed: original !== patched,
    codeSha256: hash(patched), moduleSha256: hash(module), preservedFiles: files.filter(name => name !== 'Code.js' && name !== 'MuseReferrals.js') };
}

async function main(argv) {
  const value = flag => { const index = argv.indexOf(flag); return index >= 0 ? argv[index + 1] : undefined; };
  const directory = value('--dir');
  if (!directory) throw new Error('Usage: node scripts/prepare-muse-gas.mjs --dir <fresh-clasp-pull> --backup-dir <new-sibling-directory>');
  const backupDirectory = value('--backup-dir') || path.resolve(directory) + '-before-muse-' + Date.now();
  console.log(JSON.stringify(await prepareMuseGas({ directory, backupDirectory }), null, 2));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(error => { console.error(error.message); process.exitCode = 1; });
}
