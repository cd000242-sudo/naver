import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, isAbsolute } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const cli = vi.hoisted(() => ({ run: vi.fn(), versionFile: vi.fn() }));
vi.mock('node:child_process', () => ({ execFile: cli.run }));
vi.mock('node:fs/promises', async (load) => ({
  ...await load<typeof import('node:fs/promises')>(),
  readFile: cli.versionFile,
}));
import { getMuseCodeStatus, runMuseCodeText, startMuseCodeLogin, windowsMuseBinary } from '../agentCli/museCode';

const ok = { schemaVersion: 1, allowance: { tier: 'test', window: { usedPercent: 0 }, weekly: { usedPercent: 23 } } };
const calls = (name: string) => cli.run.mock.calls.filter(([, args]) => args[0] === name);
let usage: unknown;
let version: string;
let output: string;
let failure: string;
let staged: string;

beforeEach(() => {
  vi.stubEnv('LOCALAPPDATA', process.cwd());
  vi.stubEnv('META_API_KEY', 'private-test-value');
  vi.stubEnv('MUSE_API_KEY', 'private-test-value');
  cli.versionFile.mockResolvedValue('1.4.28-R10562.1\n');
  version = 'Muse Code 1.4.28 (1.4.28-R10562.1)';
  usage = ok;
  output = '한글 원고\n';
  failure = '';
  staged = '';
  cli.run.mockReset().mockImplementation((bin, args, options, cb) => {
    expect(isAbsolute(bin)).toBe(true);
    expect(bin).not.toMatch(/muse\.cmd|MuseWork/i);
    expect(options.windowsHide).toBe(true);
    expect(options.shell).toBe(false);
    expect(options.env.META_API_KEY).toBeUndefined();
    expect(options.env.MUSE_API_KEY).toBeUndefined();
    if (args[0] === 'exec') {
      const file = args[args.indexOf('--prompt-file') + 1];
      expect(dirname(file)).toBe(options.cwd);
      staged = readFileSync(file, 'utf8');
    }
    if (failure === args[0]) cb(new Error('sensitive-provider-text'), '', 'sensitive-provider-text');
    else if (args[0] === 'usage' && usage === null) cb(new Error(), '', 'muse usage: not logged in: run ' + 'muse login');
    else if (args[0] === 'usage' && args.length === 1 && usage === 'signed-out') cb(new Error(), '', 'muse usage: not logged in: run muse login first');
    else if (args[0] === 'usage' && usage === 'signed-out') cb(null, '{"schemaVersion":1,"allowance":null,"reason":"no_allowance"}', '');
    else cb(null, args[0] === '--version' ? version : args[0] === 'usage' ? JSON.stringify(usage) : output, '');
    return { stdin: { end: vi.fn() } };
  });
});

describe('Muse Code local CLI', () => {
  it('resolves the official versioned binary and rejects invalid file names', () => {
    const root = process.cwd();
    expect(basename(windowsMuseBinary(root, '1.4.28-R10562.1')!)).toBe('muse-bin-1.4.28-R10562.1.exe');
    expect(windowsMuseBinary(root, '../MuseWork/muse')).toBeUndefined();
    expect(windowsMuseBinary(root, '')).toBeUndefined();
    expect(windowsMuseBinary('relative', '1.4.28')).toBeUndefined();
  });

  it('refuses unrelated MuseWork binaries', async () => {
    version = 'MuseWork 3.1';
    expect((await getMuseCodeStatus()).state).toBe('not-installed');
    expect(calls('usage')).toHaveLength(0);
    expect((await startMuseCodeLogin()).success).toBe(false);
    expect(calls('login')).toHaveLength(0);
  });

  it('distinguishes login required and invokes interactive browser login only on demand', async () => {
    usage = null;
    expect((await getMuseCodeStatus()).state).toBe('login-required');
    expect(calls('login')).toHaveLength(0);
    expect((await startMuseCodeLogin()).success).toBe(true);
    expect(calls('login')[0][1]).toEqual(['login']);
  });

  it('handles failed login without returning private provider data', async () => {
    failure = 'login';
    const result = await startMuseCodeLogin();
    expect(result.success).toBe(false);
    expect(result.message).not.toContain('sensitive-provider-text');
  });

  it.each([
    { schemaVersion: 1, allowance: null, reason: 'no_allowance' },
    { schemaVersion: 1, allowance: {} },
    { schemaVersion: 1, allowance: { window: { usedPercent: 100 }, weekly: { usedPercent: 0 } } },
    { schemaVersion: 1, allowance: { weekly: { usedPercent: '0' } } },
    { schemaVersion: 1, allowance: { weekly: { usedPercent: -1 } } },
    { ...ok, schemaVersion: 2 },
    'unrecognized output',
  ])('blocks unverified, exhausted or missing allowance %#', async response => {
    usage = response;
    expect((await getMuseCodeStatus()).state).toBe('unavailable');
    await expect(runMuseCodeText('draft')).rejects.toThrow();
    expect(calls('exec')).toHaveLength(0);
  });

  it('reports the missing CLI allowance separately from web tokens', async () => {
    usage = { schemaVersion: 1, allowance: null, reason: 'no_allowance' };
    expect((await getMuseCodeStatus()).detail).toContain('Muse 웹');
    expect(calls('exec')).toHaveLength(0);
  });

  it('checks the login state when JSON reports no allowance even for a signed-out CLI', async () => {
    usage = 'signed-out';
    expect((await getMuseCodeStatus()).state).toBe('login-required');
    expect(calls('exec')).toHaveLength(0);
  });

  it('never runs a model turn just to check status', async () => {
    expect((await getMuseCodeStatus()).state).toBe('ready');
    expect(calls('usage')[0][1]).toEqual(['usage', '--json']);
    expect(calls('exec')).toHaveLength(0);
  });

  it('uses a private prompt file with a no-shell, no-write, no-Web generation', async () => {
    const input = '제목: "한글" & echo %PATH%';
    await expect(runMuseCodeText(input)).resolves.toBe('한글 원고');
    expect(staged).toBe(input);
    const [, args, opts] = calls('exec')[0];
    expect(args).not.toContain(input);
    expect(args).toEqual(expect.arrayContaining(['--disable-shell', '--disable-write', '--disable-web-tools',
      '--no-session-log', '--contributor-mode', 'off', '--max-model-steps', '2']));
    expect(opts.timeout).toBeGreaterThan(0);
    expect(existsSync(opts.cwd)).toBe(false);
    expect(calls('usage')).toHaveLength(1);
  });

  it('cleans up when the process exits unsuccessfully and suppresses CLI details', async () => {
    failure = 'exec';
    await expect(runMuseCodeText('private prompt')).rejects.not.toThrow(/sensitive-provider-text|private prompt/);
    expect(existsSync(calls('exec')[0][2].cwd)).toBe(false);
  });

  it('rejects empty input, empty output and pre-cancelled work', async () => {
    await expect(runMuseCodeText('   ')).rejects.toThrow();
    const controller = new AbortController();
    controller.abort();
    await expect(runMuseCodeText('test', { signal: controller.signal })).rejects.toThrow();
    expect(calls('exec')).toHaveLength(0);
    output = '';
    await expect(runMuseCodeText('test')).rejects.toThrow();
  });
});
