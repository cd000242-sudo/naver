/**
 * LEWORD "내 API 키" on the site: a saved key stays masked and locked until [보기] is pressed
 * (2026-12-01 사장님 "마스킹되면서 굳어야 정상인데 보기 하면 수정 가능하고").
 */
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { isKeyFieldLocked, keyFieldInputType } from '../../spa/src/lib/keyFieldLock';

const base = { secret: true, hasValue: true, revealed: false, edited: false };

describe('LEWORD key field lock', () => {
  it('a saved secret is locked and masked', () => {
    expect(isKeyFieldLocked(base)).toBe(true);
    expect(keyFieldInputType(base)).toBe('password');
  });

  it('[보기] makes it visible and editable', () => {
    const shown = { ...base, revealed: true };
    expect(isKeyFieldLocked(shown)).toBe(false);
    expect(keyFieldInputType(shown)).toBe('text');
  });

  it('an empty field stays open so a new key can be typed', () => {
    expect(isKeyFieldLocked({ ...base, hasValue: false })).toBe(false);
  });

  it('a field being typed into does not lock itself after the first character, and stays masked', () => {
    const typing = { ...base, edited: true };
    expect(isKeyFieldLocked(typing)).toBe(false);
    expect(keyFieldInputType(typing)).toBe('password');
  });

  it('a plain label field (not a secret) is never locked or masked', () => {
    const label = { ...base, secret: false };
    expect(isKeyFieldLocked(label)).toBe(false);
    expect(keyFieldInputType(label)).toBe('text');
  });

  it('the screen uses the rule for readOnly and locks again after saving', () => {
    const source = readFileSync(path.resolve(__dirname, '../../spa/src/components/leword/KeysTab.tsx'), 'utf8');
    expect(source).toMatch(/readOnly=\{locked\}/);
    expect(source).toMatch(/isKeyFieldLocked\(/);
    // Saving and reloading from storage clear both the "typed" and the "shown" marks.
    const persist = source.slice(source.indexOf('const persist = async'), source.indexOf('const removeAll'));
    expect(persist).toMatch(/setEdited\(\{\}\)/);
    expect(persist).toMatch(/setRevealed\(\{\}\)/);
  });
});
