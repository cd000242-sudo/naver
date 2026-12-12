import { readFileSync } from 'fs';
import { describe, expect, it } from 'vitest';

describe('Muse photo-mode IPC boundary', () => {
  it('does not infer images through a default API when Muse is selected', () => {
    const source = readFileSync('src/main.ts', 'utf8');
    const handler = source.slice(source.indexOf("ipcMain.handle('vision:infer-and-write'"));
    expect(handler).toContain("if (textEngine === 'muse-web')");
    expect(handler).toContain("if (narrativeTextProvider === 'muse-web')");
    expect(handler.indexOf("if (narrativeTextProvider === 'muse-web')")).toBeLessThan(handler.indexOf('const effectiveProvider'));
  });
});
