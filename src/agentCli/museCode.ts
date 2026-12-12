import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { delimiter, isAbsolute, join } from 'node:path';

export interface MuseCodeStatus {
  state: 'ready' | 'not-installed' | 'login-required' | 'unavailable';
  detail: string;
}

interface MuseCodeOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

const missing: MuseCodeStatus = { state: 'not-installed', detail: 'Muse Code CLI 설치를 확인해 주세요.' };
const unavailable: MuseCodeStatus = {
  state: 'unavailable',
  detail: 'Muse Code 이용 한도를 확인할 수 없습니다. 유료 API로 전환하지 않습니다.',
};
const loginRequired: MuseCodeStatus = {
  state: 'login-required', detail: '연결 관리에서 Muse Code CLI에 로그인해 주세요.',
};

export function windowsMuseBinary(local: string, version: string): string | undefined {
  if (!isAbsolute(local) || !/^\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?$/.test(version)) return undefined;
  return join(local, 'Programs', 'muse', 'muse-bin-' + version + '.exe');
}

// A different product, MuseWork, installs a muse.cmd shim. Never run that shim.
async function candidates(): Promise<string[]> {
  if (process.platform === 'win32') {
    const local = process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local');
    const version = await readFile(join(local, 'Programs', 'muse', '.muse-version'), 'utf8').catch(() => '');
    const binary = windowsMuseBinary(local, version.trim());
    return binary ? [binary] : [];
  }
  const dirs = [join(homedir(), '.local', 'bin'), '/opt/homebrew/bin', '/usr/local/bin',
    ...(process.env.PATH || '').split(delimiter).filter(isAbsolute)];
  return Array.from(new Set(dirs)).map(dir => join(dir, 'muse'));
}

function cliEnvironment(): NodeJS.ProcessEnv {
  // Use Muse Code's own account session and never forward API key overrides.
  return Object.fromEntries(Object.entries(process.env).filter(([key]) =>
    !/^(?:MUSE_|META_|OPENAI_|ANTHROPIC_|GEMINI_|GOOGLE_API_KEY|NODE_OPTIONS|ELECTRON_RUN_AS_NODE)/i.test(key)));
}

interface Result { success: boolean; stdout: string; loginNeeded: boolean }

function invoke(binary: string, args: string[], timeout: number, signal?: AbortSignal, cwd = tmpdir()): Promise<Result> {
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const child = execFile(binary, args, {
      cwd, shell: false, windowsHide: true, env: cliEnvironment(), encoding: 'utf8',
      timeout, signal, maxBuffer: 4 * 1024 * 1024,
    }, (error, stdout, stderr) => {
      if (signal?.aborted) return reject(new Error('Muse Code 요청이 취소되었습니다.'));
      resolve({
        success: !error,
        stdout: stdout.trim(),
        loginNeeded: !!error && /not logged in|not_logged_in|login_required|run .?muse login/i.test(stderr + stdout),
      });
    });
    child.stdin?.end();
  });
}

async function resolveBinary(signal?: AbortSignal): Promise<string | undefined> {
  for (const path of await candidates()) {
    const result = await invoke(path, ['--version'], 4000, signal);
    if (result.success && /^Muse Code \d+\.\d+\.\d+\b/i.test(result.stdout)) return path;
  }
  return undefined;
}

function parseAllowance(raw: string): MuseCodeStatus {
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return unavailable;
  }
  if (data?.reason === 'not_logged_in' || data?.reason === 'login_required') return loginRequired;
  const allowance = data?.allowance;
  if (data?.schemaVersion !== 1 || !allowance || data.reason) return unavailable;
  const periods = [allowance.window, allowance.weekly].filter(period => period != null);
  if (!periods.length || periods.some(({ usedPercent }) => !Number.isFinite(usedPercent) || usedPercent < 0)) {
    return unavailable;
  }
  if (periods.some(({ usedPercent }) => usedPercent >= 100)) {
    return { state: 'unavailable', detail: 'Muse Code 이용 한도를 소진했습니다. 한도가 갱신된 뒤 다시 시도해 주세요.' };
  }
  return { state: 'ready', detail: 'Muse Code에 로그인되어 있으며 이용 한도가 남아 있습니다.' };
}

async function checkAllowance(binary: string, signal?: AbortSignal): Promise<MuseCodeStatus> {
  const result = await invoke(binary, ['usage', '--json'], 12000, signal);
  if (result.loginNeeded) return loginRequired;
  if (!result.success) return unavailable;
  const status = parseAllowance(result.stdout);
  // 1.4.28 returns no_allowance even when signed out. The human-readable
  // command distinguishes this case. Only the JSON check can grant access.
  if (status === unavailable && /"reason"\s*:\s*"no_allowance"/.test(result.stdout)) {
    const readable = await invoke(binary, ['usage'], 5000, signal);
    if (readable.loginNeeded) return loginRequired;
    if (readable.success) {
      return { state: 'unavailable', detail: 'Muse Code에서 사용할 수 있는 한도가 없습니다. 웹 초대 보상으로 글을 쓰려면 Muse 웹을 선택하세요.' };
    }
  }
  return status;
}

export async function getMuseCodeStatus(): Promise<MuseCodeStatus> {
  const binary = await resolveBinary();
  return binary ? checkAllowance(binary) : missing;
}

export async function startMuseCodeLogin(): Promise<{ success: boolean; message: string }> {
  const binary = await resolveBinary();
  if (!binary) return { success: false, message: missing.detail };
  const result = await invoke(binary, ['login'], 180000);
  return {
    success: result.success,
    message: result.success ? 'Muse Code 로그인 완료' : 'Muse Code 로그인을 완료하지 못했습니다. 브라우저에서 로그인을 확인해 주세요.',
  };
}

export async function runMuseCodeText(prompt: string, options: MuseCodeOptions = {}): Promise<string> {
  if (typeof prompt !== 'string' || !prompt.trim() || Buffer.byteLength(prompt) > 2 * 1024 * 1024) {
    throw new Error('Muse Code에 전달할 원고가 비었거나 너무 깁니다.');
  }
  const { signal, timeoutMs = 180000 } = options;
  const timeout = Number.isFinite(timeoutMs) ? Math.max(1, Math.min(600000, Math.floor(timeoutMs))) : 180000;
  const binary = await resolveBinary(signal);
  if (!binary) throw new Error(missing.detail);
  const status = await checkAllowance(binary, signal);
  if (status.state !== 'ready') throw new Error(status.detail);

  const cwd = await mkdtemp(join(tmpdir(), 'agentcli-muse-'));
  try {
    const file = join(cwd, 'prompt.txt');
    await writeFile(file, prompt, { flag: 'wx', mode: 0o600, signal });
    const result = await invoke(binary, [
      'exec', '--prompt-file', file, '--workspace', cwd, '--no-session-log', '--disable-shell',
      '--disable-write', '--disable-web-tools', '--disable-request-user-input', '--disable-reminders',
      '--no-foreign-personal-context', '--contributor-mode', 'off', '--max-model-steps', '2',
    ], timeout, signal, cwd);
    if (result.loginNeeded) throw new Error(loginRequired.detail);
    if (!result.success || !result.stdout) throw new Error('Muse Code에서 글을 받지 못했습니다. 연결 상태와 이용 한도를 확인해 주세요.');
    return result.stdout;
  } finally {
    await rm(cwd, { recursive: true, force: true, maxRetries: 3 });
  }
}
