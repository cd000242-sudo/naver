/**
 * v2.11.423 — measured on the owner's PC, 2026-12-02: the photo-collection consent the owner gave in the app that
 * morning was gone by noon. The app log shows why — "[Wipe] 2.11.419 → 2.11.421 업그레이드": every update deletes
 * all settings files and writes back only the fields of main.ts's PRESERVE_FIELDS, and the consent was not in it
 * (the other two keep-lists, configManager and userDataMigration, have had it since 2026-11-03).
 * Twelve updates in the last two weeks each asked for the consent again, and unattended photo collection
 * (daily publishing, real photos first) stops until someone opens the dialog.
 * The two "do not capture" switches were lost the same way, which turned capturing back on against the choice.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { tmpdir } from 'node:os';
import ts from 'typescript';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isImageCollectConsentValid } from '../runtime/collectPhotosPolicy';

// Execute the real upgrade code without importing main.ts and starting Electron.
const source = fs.readFileSync(new URL('../main.ts', import.meta.url), 'utf8');
const parsed = ts.createSourceFile('main.ts', source, ts.ScriptTarget.Latest, true);
const names = ['backupCredentialsFromAllSettings', 'wipeUserDataPreservingCredentials'];
const statements = parsed.statements.filter(statement =>
  (ts.isFunctionDeclaration(statement) && names.includes(statement.name?.text ?? ''))
  || (ts.isVariableStatement(statement) && statement.declarationList.declarations.some(
    declaration => ts.isIdentifier(declaration.name) && declaration.name.text === 'PRESERVE_FIELDS',
  )),
);
if (statements.length !== 3) throw new Error('Upgrade persistence harness source extraction failed');
const code = ts.transpileModule(statements.map(statement => statement.getText(parsed)).join('\n'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText;

type Settings = Record<string, unknown>;
const quietConsole = { log: vi.fn(), warn: vi.fn(), error: vi.fn() };
function wipe(dir: string, from: string, to: string): Promise<void> {
  return new Function('fs', 'path', 'app', 'console', `${code}\nreturn wipeUserDataPreservingCredentials;`)(
    fs.promises, path, { getPath: () => dir }, quietConsole,
  )(from, to);
}

let root: string;
beforeEach(() => { root = fs.mkdtempSync(path.join(tmpdir(), 'collect-consent-upgrade-')); });
afterEach(() => {
  const relative = path.relative(tmpdir(), root);
  if (relative.startsWith('collect-consent-upgrade-') && !relative.includes(path.sep)) {
    fs.rmSync(root, { recursive: true, force: true });
  }
  vi.clearAllMocks();
});
function write(settings: Settings, file = 'settings.json'): void {
  fs.writeFileSync(path.join(root, file), JSON.stringify(settings));
}
function read(): Settings {
  return JSON.parse(fs.readFileSync(path.join(root, 'settings.json'), 'utf8'));
}

const CONSENT = { version: 3, agreedAt: '2026-12-02T01:30:00.000Z' };

describe('사진 수집 동의는 업데이트를 넘어 남는다', () => {
  it('계정별 설정 파일에 저장된 동의가 업데이트 뒤에도 유효하다 (사장님 PC 사례)', async () => {
    write({ geminiApiKey: 'fixture-key' });
    write({ imageCollectConsent: CONSENT, primaryGeminiTextModel: 'obsolete-model' }, 'settings_account.json');
    await wipe(root, '2.11.419', '2.11.421');
    expect(read().imageCollectConsent).toEqual(CONSENT);
    expect(isImageCollectConsentValid(read().imageCollectConsent)).toBe(true);
    // The wipe still resets what it is meant to reset.
    expect(read()).not.toHaveProperty('primaryGeminiTextModel');
    expect(fs.existsSync(path.join(root, 'settings_account.json'))).toBe(false);
  });

  it('동의한 적이 없으면 업데이트가 동의를 만들어 내지 않는다', async () => {
    write({ geminiApiKey: 'fixture-key' });
    await wipe(root, '2.11.419', '2.11.421');
    expect(read()).not.toHaveProperty('imageCollectConsent');
  });

  it.each(['youtubeSceneCapture', 'instagramPhotoCapture'])('꺼 둔 %s 가 업데이트 뒤에 다시 켜지지 않는다', async key => {
    write({ geminiApiKey: 'fixture-key', [key]: false });
    await wipe(root, '2.11.421', '2.11.422');
    expect(read()[key]).toBe(false);
  });
});
