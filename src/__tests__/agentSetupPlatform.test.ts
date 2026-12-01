import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest';
import { agentSetupPlatform } from '../agentCli/setupPlatform.js';
import { AGENT_NODE_SHIM_POSIX, withAgentRuntimePath, getAgentGlobalPrefix } from '../agentCli/agentRuntime.js';
import { delimiter, join } from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';

// withAgentRuntimePath writes the node shim under userData. The default electron mock answers /mock/userData,
// which can only be created where / is writable (a Windows drive root). macOS cannot, so the shim write failed
// and PATH came back unchanged. A real temp folder works on every host and leaves no stray folder behind.
const userData = vi.hoisted(() => ({ dir: '' }));
vi.mock('electron', () => ({ app: { getPath: () => userData.dir } }));
// vitest aliases 'electron' to this mock file, so the alias target has to be replaced as well.
vi.mock('./mocks/electron', () => ({ app: { getPath: () => userData.dir } }));
beforeEach(() => { userData.dir = mkdtempSync(join(tmpdir(), 'agent-setup-platform-')); });
afterEach(() => { vi.unstubAllGlobals(); rmSync(userData.dir, { recursive: true, force: true }); });
describe('explicit one-click platform contract', () => {
  it.each(['win32', 'darwin', 'linux'] as const)('supports %s only for 64-bit targets', platform => {
    for (const arch of ['x64', 'arm64']) expect(agentSetupPlatform(platform, arch, platform === 'darwin' ? '22.0.0' : '10.0.22631')).toMatchObject({ platform, arch });
    expect(() => agentSetupPlatform(platform, 'ia32', '10.0.22631')).toThrow(/64|지원/);
  });
  it('fails closed on unsupported or obsolete platforms', () => {
    for (const args of [['freebsd', 'x64', '14'], ['win32', 'x64', '6.1.7601'], ['darwin', 'arm64', '19.0.0']] as const) expect(() => agentSetupPlatform(...args)).toThrow(/지원/);
  });
  it('has an ASCII POSIX shim using quoted environment values and forwarded arguments', () => {
    expect(AGENT_NODE_SHIM_POSIX).toMatch(/^[\x00-\x7f]*$/);
    expect(AGENT_NODE_SHIM_POSIX).toContain('"$AGENT_RUNTIME_NODE" "$@"');
    expect(AGENT_NODE_SHIM_POSIX).toContain('ELECTRON_RUN_AS_NODE=1');
  });
  it('makes npm prefix/bin visible on POSIX without changing the parent environment', () => {
    const platform = Object.getOwnPropertyDescriptor(process, 'platform')!;
    Object.defineProperty(process, 'platform', { value: 'linux' });
    try {
      const original = { PATH: '/usr/bin' }; const env = withAgentRuntimePath(original);
      expect(env.PATH?.split(delimiter)).toContain(join(getAgentGlobalPrefix(), 'bin'));
      expect(env.AGENT_RUNTIME_NODE).toBe(process.execPath); expect(original).toEqual({ PATH: '/usr/bin' });
    } finally { Object.defineProperty(process, 'platform', platform); }
  });
});
