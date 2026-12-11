import { describe, expect, it } from 'vitest';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { runInNewContext } from 'node:vm';
import { load } from 'js-yaml';

const workflow = load(readFileSync('.github/workflows/mac-release.yml', 'utf8')) as any;
const steps = workflow.jobs['build-mac'].steps;
const upload = steps.find((step: any) => step.name === 'Upload macOS assets to GitHub Release');
const bash = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : 'bash';

function exerciseUpload(privateRelease: string, existingDraft = 'missing', uploadFails = false, withAssets = true) {
  const dir = mkdtempSync(join(tmpdir(), 'mac-release-test-'));
  try {
    mkdirSync(join(dir, 'release_final'));
    if (withAssets) {
      for (const arch of ['arm64', 'x64']) for (const ext of ['dmg', 'zip']) {
        writeFileSync(join(dir, 'release_final', `Better-Life-Naver-2.11.435-${arch}.${ext}`), 'artifact');
      }
      writeFileSync(join(dir, 'release_final/latest-mac.yml'), 'version: 2.11.435\n');
    }
    const fakeCommands = `
      node() { printf '2.11.435'; }
      gh() {
        printf '%s\\n' "$*" >> calls.txt
        if [ "$1 $2" = 'release view' ]; then
          [ "$EXISTING_DRAFT" != missing ] || return 1
          printf '%s' "$EXISTING_DRAFT"
        elif [ "$1 $2" = 'release upload' ] && [ "$UPLOAD_FAILS" = true ]; then
          return 1
        fi
      }
    `;
    writeFileSync(join(dir, 'upload.sh'), `${fakeCommands}\n${upload.run}`);
    const result = spawnSync(bash, ['upload.sh'], {
      cwd: dir, encoding: 'utf8', windowsHide: true,
      env: { ...process.env, PRIVATE_RELEASE: privateRelease, EXISTING_DRAFT: existingDraft,
        UPLOAD_FAILS: String(uploadFails), GITHUB_SHA: 'a'.repeat(40) },
    });
    if (result.error) throw result.error;
    const calls = existsSync(join(dir, 'calls.txt')) ? readFileSync(join(dir, 'calls.txt'), 'utf8') : '';
    return { status: result.status, calls };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

describe('private macOS release', () => {
  it('defaults to private and excludes public workflow artifacts for private runs', () => {
    expect(workflow.on.workflow_dispatch.inputs.private_release).toMatchObject({ type: 'boolean', default: true });
    const artifact = steps.find((step: any) => step.uses?.startsWith('actions/upload-artifact@'));
    expect(artifact.if).toBe('${{ inputs.private_release == false }}');
    expect(upload.env.PRIVATE_RELEASE).toBe('${{ inputs.private_release }}');
  });
  it('creates a draft with the exact source commit and never publishes a private run', () => {
    const result = exerciseUpload('true');
    expect(result.status).toBe(0);
    expect(result.calls).toMatch(/release create .*--draft/);
    expect(result.calls).toContain(`--target ${'a'.repeat(40)}`);
    expect(result.calls).toContain('release upload');
    expect(result.calls).not.toContain('release edit');
  });
  it('refuses private uploads into an existing public release', () => {
    const result = exerciseUpload('true', 'false');
    expect(result.status).not.toBe(0);
    expect(result.calls).not.toContain('release upload');
  });
  it('uploads into an existing draft without creating another release', () => {
    const result = exerciseUpload('true', 'true');
    expect(result.status).toBe(0);
    expect(result.calls).toContain('release upload');
    expect(result.calls).not.toContain('release create');
  });
  it('publishes an explicitly public release only after uploading assets', () => {
    const result = exerciseUpload('false');
    expect(result.status).toBe(0);
    expect(result.calls).toContain('--draft');
    expect(result.calls.indexOf('release edit')).toBeGreaterThan(result.calls.indexOf('release upload'));
    expect(result.calls).toContain('--draft=false');
  });
  it('does not publish after an upload failure or create a release without all assets', () => {
    const failed = exerciseUpload('false', 'missing', true);
    expect(failed.status).not.toBe(0);
    expect(failed.calls).not.toContain('release edit');
    const missing = exerciseUpload('false', 'missing', false, false);
    expect(missing.status).not.toBe(0);
    expect(missing.calls).not.toContain('release create');
  });
  it.each([false, true])('explicitly disables electron-builder publishing when publish=%s', publish => {
    const source = readFileSync('scripts/build-mac.js', 'utf8');
    const fragment = source.slice(source.indexOf('const builderArgs ='), source.indexOf('const sharpProblems ='));
    const calls: string[][] = [];
    runInNewContext(fragment, { arch: 'both', env: {}, has: () => publish,
      run: (_command: string, args: string[]) => calls.push([...args]) });
    expect(calls[0].slice(-2)).toEqual(['--publish', publish ? 'always' : 'never']);
  });
});
