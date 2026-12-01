/**
 * macOS release: the x64 DMG must carry sharp's x64 binary even when it is built on an Apple Silicon machine
 * (customer report 2026-12-01: "Could not load the "sharp" module using the darwin-x64 runtime").
 */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const mac = require('../../scripts/mac-sharp-binaries.js');
const PINNED = {
  '@img/sharp-darwin-arm64': '0.34.5', '@img/sharp-darwin-x64': '0.34.5',
  '@img/sharp-libvips-darwin-arm64': '1.2.4', '@img/sharp-libvips-darwin-x64': '1.2.4',
};

describe('mac sharp binaries', () => {
  it('a both-arch build needs the binary pair of each CPU at the versions sharp pins', () => {
    expect(mac.requiredSharpPackages(mac.archsFor('both'), PINNED)).toEqual([
      { name: '@img/sharp-darwin-arm64', version: '0.34.5' }, { name: '@img/sharp-libvips-darwin-arm64', version: '1.2.4' },
      { name: '@img/sharp-darwin-x64', version: '0.34.5' }, { name: '@img/sharp-libvips-darwin-x64', version: '1.2.4' },
    ]);
    expect(mac.archsFor('x64')).toEqual(['x64']);
    expect(mac.archsFor('universal')).toEqual(['arm64', 'x64']);
  });

  it('stops when sharp no longer lists a darwin package instead of building blind', () => {
    expect(() => mac.requiredSharpPackages(['x64'], { '@img/sharp-darwin-arm64': '0.34.5' })).toThrow(/sharp-darwin-x64/);
  });

  it('installs only what the Apple Silicon machine did not get, without saving', () => {
    const present = (file: string) => !file.replace(/\\/g, '/').includes('darwin-x64');
    const needed = mac.requiredSharpPackages(['arm64', 'x64'], PINNED);
    const missing = mac.missingSharpPackages('/repo', needed, present);
    expect(missing.map((pkg: { name: string }) => pkg.name)).toEqual(['@img/sharp-darwin-x64', '@img/sharp-libvips-darwin-x64']);
    expect(mac.installArgs(missing)).toEqual(['install', '--no-save', '--force', '--ignore-scripts',
      '@img/sharp-darwin-x64@0.34.5', '@img/sharp-libvips-darwin-x64@1.2.4']);
  });

  it('refuses to go on when a binary is still missing after the install', () => {
    const root = path.resolve(__dirname, '../..');
    const run = vi.fn();
    const neverX64 = (file: string) => !String(file).replace(/\\/g, '/').includes('darwin-x64');
    expect(() => mac.ensureSharpBinaries(root, 'both', run, neverX64)).toThrow(/still missing.*sharp-darwin-x64/);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('reports a packaged app that lacks its own CPU binary', () => {
    const exists = (file: string) => {
      const f = file.replace(/\\/g, '/');
      return f.endsWith('.app') || f.includes('sharp-darwin-arm64.node');
    };
    const problems = mac.packagedSharpProblems('release_final', 'Better Life Naver', 'both', exists);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('x64 app has no sharp binary');
    expect(mac.packagedSharpProblems('release_final', 'Better Life Naver', 'both', () => true)).toEqual([]);
  });

  it('build-mac.js runs the check before electron-builder and verifies the apps after', () => {
    const source = readFileSync(path.resolve(__dirname, '../../scripts/build-mac.js'), 'utf8');
    const ensure = source.indexOf('ensureSharpBinaries(');
    const builder = source.indexOf("run('npx', builderArgs");
    const verify = source.indexOf('packagedSharpProblems(');
    expect(ensure).toBeGreaterThan(-1);
    expect(ensure).toBeLessThan(builder);
    expect(verify).toBeGreaterThan(builder);
  });
});
