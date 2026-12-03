/**
 * [2026-12-01] 글 서식(config.bodyStyle) 저장 → 다시 읽기 → 환경 변수(BLN_BODY_STYLE) → 서식 상태까지의 실제 경로.
 * 화면 칸은 없다 — 기본은 recommended, classic / modern 은 설정 파일에 직접 적는 숨은 값이다.
 * configManager 의 저장·병합·보존 목록이 recommended / modern / classic 어느 값도 버리지 않는지 본다.
 * (electron 은 vitest.config.ts 의 별칭 목으로, 디스크는 메모리 저장소로 바꿔 끼운다.)
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as nodePath from 'path';

const diskStore: Record<string, string> = {};
const clearDisk = (): void => { Object.keys(diskStore).forEach((k) => delete diskStore[k]); };
const writeDisk = (p: string, obj: object): void => { diskStore[p] = JSON.stringify(obj, null, 2); };
const readDisk = (p: string): Record<string, any> => {
  if (diskStore[p] === undefined) throw new Error(`not on disk: ${p}\nAvailable: ${Object.keys(diskStore).join(', ')}`);
  return JSON.parse(diskStore[p]);
};
const enoent = (p: string): Error => Object.assign(new Error(`ENOENT: ${p}`), { code: 'ENOENT' });

vi.mock('fs/promises', () => ({
  default: {
    readFile: vi.fn(async (p: string) => {
      if (diskStore[p] === undefined) throw enoent(p);
      return diskStore[p];
    }),
    writeFile: vi.fn(async (p: string, data: string) => { diskStore[p] = data; }),
    access: vi.fn(async (p: string) => {
      if (diskStore[p] === undefined) throw enoent(p);
    }),
    copyFile: vi.fn(async (src: string, dest: string) => {
      if (diskStore[src] !== undefined) diskStore[dest] = diskStore[src];
    }),
  },
}));

vi.mock('fs', () => ({
  default: {
    existsSync: (p: string) => diskStore[p] !== undefined,
    readFileSync: (p: string) => {
      if (diskStore[p] === undefined) throw new Error(`ENOENT: ${p}`);
      return diskStore[p];
    },
  },
  existsSync: (p: string) => diskStore[p] !== undefined,
  readFileSync: (p: string) => {
    if (diskStore[p] === undefined) throw new Error(`ENOENT: ${p}`);
    return diskStore[p];
  },
}));

vi.mock('../main/userDataMigration.js', () => ({
  syncMasterIntoAccountSettings: vi.fn(),
  mirrorToSafe: vi.fn(),
  getMirrorDir: vi.fn(() => '/mock/mirror'),
}));

import { applyConfigToEnv, loadConfig, saveConfig } from '../configManager';
import { BODY_STYLE_ENV_KEY, BODY_EMPHASIS_ENV_KEY, createArticleFormatState } from '../automation/articleBodyStyle';

const USER_DATA = '/mock/userData';
const SETTINGS_PATH = nodePath.join(USER_DATA, 'settings.json');

describe('글 서식 설정이 저장에서 환경 변수까지 이어진다 (기본 설정 파일)', () => {
  beforeEach(() => {
    clearDisk();
    vi.clearAllMocks();
    delete process.env[BODY_STYLE_ENV_KEY];
  });

  it.each(['important', 'profile', 'none'] as const)('bodyEmphasis %s survives partial saves and reaches the writer', async (value) => {
    writeDisk(SETTINGS_PATH, {});
    await saveConfig({ bodyEmphasis: value });
    await saveConfig({ costSaverMode: true });
    const loaded = await loadConfig();
    expect(loaded.bodyEmphasis).toBe(value);
    applyConfigToEnv(loaded);
    expect(process.env[BODY_EMPHASIS_ENV_KEY]).toBe(value);
    expect(createArticleFormatState({ emphasisSetting: process.env[BODY_EMPHASIS_ENV_KEY] }).emphasisSetting).toBe(value);
  });

  it('missing emphasis config always resets a previous none environment value to important', () => {
    applyConfigToEnv({ bodyEmphasis: 'none' });
    applyConfigToEnv({});
    expect(process.env[BODY_EMPHASIS_ENV_KEY]).toBe('important');
  });

  it.each(['recommended', 'modern', 'classic'] as const)(
    '%s: saved to disk, kept by a later partial save, read back, and handed to the automation',
    async (value) => {
      writeDisk(SETTINGS_PATH, {});
      await saveConfig({ bodyStyle: value });
      expect(readDisk(SETTINGS_PATH).bodyStyle).toBe(value);

      await saveConfig({ costSaverMode: true });
      expect(readDisk(SETTINGS_PATH).bodyStyle).toBe(value);

      const loaded = await loadConfig();
      expect(loaded.bodyStyle).toBe(value);

      applyConfigToEnv(loaded);
      expect(process.env[BODY_STYLE_ENV_KEY]).toBe(value);
      const style = createArticleFormatState({
        contentMode: 'homefeed',
        setting: process.env[BODY_STYLE_ENV_KEY],
      }).style;
      expect(style).toBe(value);
    },
  );

  it('no saved value, the retired mix value or an unknown one reaches the automation as recommended', () => {
    applyConfigToEnv({});
    expect(process.env[BODY_STYLE_ENV_KEY]).toBe('recommended');
    applyConfigToEnv({ bodyStyle: 'mix' as never });
    expect(process.env[BODY_STYLE_ENV_KEY]).toBe('recommended');
    applyConfigToEnv({ bodyStyle: 'garbage' as never });
    expect(process.env[BODY_STYLE_ENV_KEY]).toBe('recommended');
    expect(createArticleFormatState({ contentMode: 'homefeed', setting: process.env[BODY_STYLE_ENV_KEY] }).style).toBe('recommended');
  });

  it('switching back from a pinned format to recommended takes effect (the env is always rewritten)', async () => {
    writeDisk(SETTINGS_PATH, {});
    applyConfigToEnv(await saveConfig({ bodyStyle: 'classic' }));
    expect(process.env[BODY_STYLE_ENV_KEY]).toBe('classic');
    applyConfigToEnv(await saveConfig({ bodyStyle: 'recommended' }));
    expect(process.env[BODY_STYLE_ENV_KEY]).toBe('recommended');
  });
});

describe('글 서식 설정과 계정별 설정 파일', () => {
  beforeEach(() => {
    clearDisk();
    vi.clearAllMocks();
  });

  it('an account inherits body emphasis and mirrors a changed pick back to the master', async () => {
    const accountPath = nodePath.join(USER_DATA, 'settings_acctEmphasis.json');
    writeDisk(SETTINGS_PATH, { bodyEmphasis: 'profile' });
    writeDisk(accountPath, {});
    await saveConfig({ __userId: 'acctEmphasis' } as never);
    expect((await loadConfig()).bodyEmphasis).toBe('profile');
    await saveConfig({ bodyEmphasis: 'none' });
    expect(readDisk(accountPath).bodyEmphasis).toBe('none');
    expect(readDisk(SETTINGS_PATH).bodyEmphasis).toBe('none');
    expect((await loadConfig()).bodyEmphasis).toBe('none');
  });

  it('an account file without the value inherits the master choice, and a pick made there is mirrored to the master file', async () => {
    const accountPath = nodePath.join(USER_DATA, 'settings_acctBody.json');
    writeDisk(SETTINGS_PATH, { bodyStyle: 'classic' });
    writeDisk(accountPath, { geminiApiKey: 'AIzaAccountBodyKey12345678901234' });

    await saveConfig({ __userId: 'acctBody' } as never);
    expect((await loadConfig()).bodyStyle).toBe('classic');

    await saveConfig({ bodyStyle: 'modern' });
    expect(readDisk(accountPath).bodyStyle).toBe('modern');
    expect(readDisk(SETTINGS_PATH).bodyStyle).toBe('modern');
    expect((await loadConfig()).bodyStyle).toBe('modern');
  });
});
