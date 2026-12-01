// Writes spa/public/data/homefeed-format.json from one measurement (result.json of measure.mjs).
// Usage: node scripts/homefeed-format/publish-profile.mjs [--result=FILE] [--target=FILE]
// The app downloads the published file and follows its three switches (src/automation/formatProfileRemote.ts).
// A run that measured too few posts writes nothing: the file already published stays as it is.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decideFormatProfile } from './lib/decide.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(here, '..', '..');

export const FORMAT_PROFILE_VERSION = 1;

/** KST calendar date (YYYY-MM-DD) of an ISO instant. */
export function kstDate(iso) {
  return new Date(new Date(iso).getTime() + 9 * 3600_000).toISOString().slice(0, 10);
}

/** Pure: the document to publish, or null when this run must not replace what is published. */
export function buildFormatProfileDocument(result, previousDocument) {
  const group = result?.groups?.recent;
  const runAt = result?.meta?.runAt;
  if (!group || typeof runAt !== 'string' || !Number.isFinite(Date.parse(runAt))) return null;
  const previous = previousDocument && previousDocument.version === FORMAT_PROFILE_VERSION ? previousDocument : null;
  const decision = decideFormatProfile(group, previous?.profile ?? null);
  if (!decision.decided || !decision.profile) return null;
  const measuredOn = kstDate(runAt);
  const range = result.meta?.ranges?.recent || null;
  return {
    version: FORMAT_PROFILE_VERSION,
    measuredOn,
    window: { days: Number(result.meta?.days) || 7, posts: decision.evidence.posts, from: range?.from || null, to: range?.to || null },
    profile: decision.profile,
    changed: decision.changed,
    changedOn: decision.changed.length || !previous ? measuredOn : previous.changedOn || previous.measuredOn,
    evidence: decision.evidence,
  };
}

function parseArgs(argv) {
  const options = {};
  for (const arg of argv) { const match = /^--([^=]+)=(.*)$/.exec(arg); if (match) options[match[1]] = match[2]; }
  return options;
}

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const resultFile = args.result || path.join(REPO, '.cache', 'homefeed-format', 'result.json');
  const target = args.target || path.join(REPO, 'spa', 'public', 'data', 'homefeed-format.json');
  const result = readJson(resultFile);
  if (!result) { console.error(`측정 결과를 읽지 못했습니다: ${resultFile}`); process.exit(1); }
  const document = buildFormatProfileDocument(result, readJson(target));
  if (!document) {
    console.log(`이번 측정은 반영하지 않습니다(측정한 글 ${result?.groups?.recent?.n ?? 0}편 — 기준 미달이거나 자료 없음). 올려 둔 파일은 그대로 둡니다.`);
    return;
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, `${JSON.stringify(document, null, 1)}\n`);
  console.log(`추천 서식 ${document.measuredOn} · ${document.window.posts}편 · 소제목 ${document.profile.subheading} · 강조 ${document.profile.emphasis} · 구분선 ${document.profile.divider ? '있음' : '없음'}`
    + (document.changed.length ? ` · 바뀐 항목: ${document.changed.join(', ')}` : ' · 바뀐 항목 없음'));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
