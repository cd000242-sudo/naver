/**
 * [2026-12-16] "AI 자동 수집 — 보이게 하기": wiring guards (source text). The behaviour is tested elsewhere
 * (issueCollectLive*, issueCollectGallery, youtubeSceneVisibleWindow, issueHarnessCancelAndPlaced); these catch
 * the mistakes only a running app would show: a module missing from the inline bundle, a cancel button that
 * calls nothing, a channel with no handler, a file grown past the limit.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = path.resolve(__dirname, '..');
const read = (rel: string): string => fs.readFileSync(path.join(SRC, rel), 'utf-8');
const readRoot = (rel: string): string => fs.readFileSync(path.join(SRC, '..', rel), 'utf-8');
const code = (s: string): string => s.split(/\r?\n/).filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
const lines = (rel: string): number => read(rel).split(/\r?\n/).length - (read(rel).endsWith('\n') ? 1 : 0);

describe('new renderer module in the inline bundle', () => {
  it('is inlined before the module that calls it and is part of the runtime fingerprint', () => {
    const copy = readRoot('scripts/copy-static.mjs');
    expect(copy).toContain("'issueCollectGallery.js'");
    expect(copy.indexOf("'issueCollectGallery.js'")).toBeLessThan(copy.indexOf("'issueCollectMode.js'"));
    expect(read('contentQualityV3/candidateRuntimeFingerprint.ts')).toContain("'src/renderer/modules/issueCollectGallery.ts'");
  });

  it('prefixes every top-level name (single-scope bundle) and never looks a function up on window', () => {
    const src = code(read('renderer/modules/issueCollectGallery.ts'));
    const names = [...src.matchAll(/^(?:export )?(?:async )?(?:function|const|let|class|interface|type) ([A-Za-z_$][\w$]*)/gm)].map(match => match[1]);
    expect(names.length).toBeGreaterThan(3);
    for (const name of names) expect(name, name).toMatch(/^(issueCollectGallery|ISSUE_COLLECT_GALLERY|IssueCollectGallery)/);
    expect(src).not.toMatch(/\(window as any\)\.issueCollectGallery/);
    // Nothing from outside renderer/: such a file would need its own bundle registration.
    expect(src).not.toMatch(/from '\.\.\//);
    expect(code(read('renderer/modules/issueCollectMode.ts'))).not.toMatch(/\(window as any\)\.issueCollectGallery/);
  });

  it('is called by the collection flow directly', () => {
    const mode = read('renderer/modules/issueCollectMode.ts');
    expect(mode).toContain("from './issueCollectGallery.js'");
    expect(mode).toMatch(/issueCollectGalleryShow\(info\.preview\)/);
  });
});

describe('cancel reaches the main process', () => {
  it('both confirmed-cancel paths of the progress window ask the main process to stop the collection', () => {
    const form = code(read('renderer/modules/formAndAutomation.ts'));
    expect(form.match(/api\?\.cancelIssueCollect\?\.\(\)/g)).toHaveLength(2);
    expect(form).toMatch(/cancelActiveVisionInfer\('AI progress modal cancel button'\);[^\n]*cancelIssueCollect/);
    expect(form).toMatch(/cancelActiveVisionInfer\('AI progress modal close button'\);[^\n]*cancelIssueCollect/);
  });

  it('the preload method and the main handler use the same channel', () => {
    expect(read('preload.ts')).toMatch(/cancelIssueCollect: \(\)[^\n]*ipcRenderer\.invoke\('issue:cancelCollect'\)/);
    expect(read('main/ipc/issueCollectHandlers.ts')).toMatch(/ipcMain\.handle\('issue:cancelCollect'/);
  });

  it('the progress event keeps its channel and shape: the picture is an added, optional field', () => {
    const pre = read('preload.ts');
    expect(pre).toContain("ipcRenderer.on('issue:collectProgress', handler)");
    expect(read('main/services/issueCollectLive.ts')).toMatch(/preview\?: IssueCollectPreview/);
  });
});

describe('another job never inherits the previous collection\'s pictures', () => {
  it('the progress window drops the row whenever it is shown for a new job', () => {
    const form = code(read('renderer/modules/formAndAutomation.ts'));
    const show = form.slice(form.indexOf('  show('), form.indexOf('  hide() {'));
    expect(show).toMatch(/getElementById\('ai-progress-photos'\)\?\.remove\(\)/);
  });
});

describe('the owner\'s switch survives saves and updates', () => {
  it('is kept by every list that preserves the other capture switches', () => {
    const config = read('configManager.ts');
    expect(config).toMatch(/sceneCaptureWindowVisible\?: boolean/);
    const kept = config.split(/\r?\n/).filter(line => line.includes("'instagramPhotoCapture'"));
    expect(kept.length).toBeGreaterThanOrEqual(2);
    for (const line of kept) expect(line).toContain("'sceneCaptureWindowVisible'");
    const main = read('main.ts').split(/\r?\n/).filter(line => line.includes("'instagramPhotoCapture'"));
    expect(main.length).toBeGreaterThanOrEqual(1);
    for (const line of main) expect(line).toContain("'sceneCaptureWindowVisible'");
  });
});

describe('unattended collection opens no window', () => {
  it('only the image tab handler asks for a visible capture window', () => {
    // [2026-12-28] It shows the captured scenes in the progress window, but still opens no window of its own.
    const unattended = code(read('main/services/dailyImageCollect.ts'));
    expect(unattended).toMatch(/sceneCaptureView: \{ visible: false,/);
    expect(unattended).not.toMatch(/visible: (?!false)|sceneCaptureWindowVisible/);
    expect(code(read('main/ipc/issueCollectHandlers.ts'))).toMatch(/sceneCaptureWindowVisible !== false/);
  });
});

describe('file size', () => {
  it('files already past the limit did not grow', () => {
    expect(lines('crawler/issueHarness/harness.ts')).toBeLessThanOrEqual(339);
    expect(lines('crawler/issueHarness/sources/youtubeSceneSource.ts')).toBeLessThanOrEqual(317);
    expect(lines('renderer/modules/formAndAutomation.ts')).toBeLessThanOrEqual(859);
  });

  it.each([
    'crawler/issueHarness/sceneCaptureView.ts', 'crawler/issueHarness/sources/youtubeSceneCapture.ts', 'crawler/issueHarness/types.ts',
    'main/ipc/issueCollectHandlers.ts', 'main/services/issueCollectLive.ts', 'main/services/issueCollectCancel.ts',
    'main/services/issueCollectSources.ts', 'main/services/issueCollectWiden.ts',
    'renderer/modules/issueCollectGallery.ts', 'renderer/modules/issueCollectMode.ts', 'renderer/modules/issueCollectPlacement.ts',
    'automation/browserAdapter.ts',
  ])('%s stays under 300 lines', (file) => {
    expect(lines(file)).toBeLessThan(300);
  });
});
