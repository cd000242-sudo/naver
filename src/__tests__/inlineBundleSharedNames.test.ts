import { readdirSync, readFileSync } from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

/**
 * [2026-12-30] The renderer modules are pasted into one script, so a function name used by two files means the later one for both.
 * `setState` stood in both photo modules: the photo tab stored what it had read in the quick window's box, read every photo a second
 * time when it wrote, and its stop button never worked. The names below were shared before this test and are not to grow.
 */
const KNOWN: readonly string[] = [
  'escapeHtml', 'initCharCountDisplay', 'getSubImageMode', 'setSubImageMode', 'initTitleGeneration', 'updateFullAutoPreview',
  'updateFullAutoFinalImagePreview', 'toggleFullAutoPreview', 'updateFullAutoHeadingsPreview', 'extractSearchKeywords', 'setTitleInAllTabs',
  'autoGenerateImagesAndPublish', '_showToast', 'applyIntervalJitter',
];

describe('renderer modules share one scope', () => {
  it('no new function name is defined by two modules', () => {
    const folder = path.join(process.cwd(), 'src', 'renderer', 'modules');
    const registered = readFileSync(path.join(process.cwd(), 'scripts', 'copy-static.mjs'), 'utf8');
    const owners = new Map<string, string[]>();
    for (const file of readdirSync(folder).filter((name) => name.endsWith('.ts') && registered.includes(name.replace('.ts', '')))) {
      const names = new Set([...readFileSync(path.join(folder, file), 'utf8').matchAll(/^(?:export )?(?:async )?function (\w+)/gm)].map((m) => m[1]!));
      for (const name of names) owners.set(name, [...(owners.get(name) ?? []), file]);
    }
    expect(owners.size).toBeGreaterThan(500);
    expect([...owners].filter(([name, files]) => files.length > 1 && !KNOWN.includes(name)).map(([name, files]) => `${name}: ${files.join(', ')}`)).toEqual([]);
  });
});
