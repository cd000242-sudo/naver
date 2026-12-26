// agy 1.6.1 withdrew every older model name at once (2026-12): the app's own default must not stop an article, a named model must.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const spawnMock = vi.hoisted(() => vi.fn());
vi.mock('../agentCli/spawnHelper', async (original) => ({ ...(await original<Record<string, unknown>>()), spawnCollect: (...args: unknown[]) => spawnMock(...args) }));

import { runGemini } from '../agentCli/geminiRunner';

const REFUSED = { code: 1, stdout: '', stderr: 'Error: invalid model selection: "x" is not recognized as a known model' };
const argsOf = (call: number): string[] => (spawnMock.mock.calls[call][0] as { args: string[] }).args;

describe('agy 가 옛 모델 이름을 거두었을 때', () => {
  beforeEach(() => { spawnMock.mockReset(); vi.spyOn(console, 'warn').mockImplementation(() => undefined); });

  it('앱 기본 모델이 거절되면 agy 가 정한 모델로 한 번 더 쓴다', async () => {
    spawnMock.mockResolvedValueOnce(REFUSED).mockResolvedValueOnce({ code: 0, stdout: '다 쓴 글', stderr: '' });
    await expect(runGemini('글')).resolves.toBe('다 쓴 글');
    expect(argsOf(0)).toContain('--model');
    expect(argsOf(1)).not.toContain('--model');
  });

  it('사람이 고른 모델이 거절되면 몰래 바꾸지 않고 멈춘다', async () => {
    spawnMock.mockResolvedValue(REFUSED);
    await expect(runGemini('글', { model: 'gemini-helium-high' })).rejects.toThrow();
    expect(spawnMock).toHaveBeenCalledTimes(1);
  });

  it('다른 오류는 다시 부르지 않는다', async () => {
    spawnMock.mockResolvedValue({ code: 1, stdout: '', stderr: 'quota exceeded' });
    await expect(runGemini('글')).rejects.toThrow();
    expect(spawnMock).toHaveBeenCalledTimes(1);
  });
});
