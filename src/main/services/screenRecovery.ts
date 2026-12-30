// src/main/services/screenRecovery.ts
// [2026-12-30] Brings the main screen back when Windows has ended its process.
//
// The screen runs in a process of its own. When the PC runs out of memory, that process is ended while the program itself lives on:
// the window stayed white for good. On top of that every console line was still sent to the dead screen; Electron reports a failed
// send through console.error, which was forwarded to the dead screen again, so one line became thousands and the program froze.

export interface ScreenGone { reason: string; exitCode: number }

export interface ScreenContents {
  isCrashed(): boolean;
  isDestroyed(): boolean;
  reload(): void;
  send(channel: string, ...args: unknown[]): void;
  on(event: 'render-process-gone', listener: (event: unknown, details: ScreenGone) => void): unknown;
  on(event: 'did-finish-load', listener: () => void): unknown;
}

export interface RecoverableWindow {
  isDestroyed(): boolean;
  readonly webContents: ScreenContents;
}

export interface ScreenRecoveryDeps {
  log(line: string): void;
  /** One line for the user, given once the screen is back. */
  afterRecovery(line: string): void;
  /** Asked when the screen keeps dying. True means: try again. */
  askToRetry(details: ScreenGone): Promise<boolean>;
  isQuitting(): boolean;
  /** Free memory at the moment of the death, for the log. */
  memoryLine?(): string;
  waitsMs?: readonly number[];
  windowMs?: number;
}

// Memory that ran out needs a moment to come back, so every further try waits longer.
const WAITS_MS = [1_000, 5_000, 15_000] as const;
const WINDOW_MS = 10 * 60_000;

export const isMemoryDeath = (details: ScreenGone): boolean => details.reason === 'oom';

const isAlive = (window: RecoverableWindow | null | undefined): window is RecoverableWindow =>
  Boolean(window) && !window!.isDestroyed() && !window!.webContents.isDestroyed();

/** Returns a send that skips a dead screen and never runs inside itself. */
export function createScreenSender(): (window: RecoverableWindow | null | undefined, channel: string, payload: unknown) => boolean {
  let sending = false;
  return (window, channel, payload) => {
    if (sending || !isAlive(window) || window.webContents.isCrashed()) return false;
    sending = true;
    try {
      window.webContents.send(channel, payload);
      return true;
    } catch {
      return false; // The screen went away in between: the line is already in the log file.
    } finally {
      sending = false;
    }
  };
}

function recoveryLine(details: ScreenGone): string {
  const why = isMemoryDeath(details) ? '컴퓨터 메모리가 모자라 화면이 꺼져서' : '화면이 갑자기 꺼져서';
  return `🔄 ${why} 다시 띄웠습니다. 연속 발행 중이었다면 대기열을 확인해 주세요.`;
}

export function watchScreen(window: RecoverableWindow, deps: ScreenRecoveryDeps): void {
  const waits = deps.waitsMs ?? WAITS_MS;
  const windowMs = deps.windowMs ?? WINDOW_MS;
  let tries: readonly number[] = [];
  let pending: ScreenGone | null = null;

  const reopen = (): void => {
    if (deps.isQuitting() || !isAlive(window) || !window.webContents.isCrashed()) return;
    window.webContents.reload();
  };

  const retryLater = (details: ScreenGone): void => {
    const now = Date.now();
    tries = tries.filter((at) => now - at < windowMs);
    if (tries.length < waits.length) {
      const wait = waits[tries.length];
      tries = [...tries, now];
      deps.log(`${wait / 1000}초 뒤 화면을 다시 띄웁니다 (${tries.length}/${waits.length})`);
      setTimeout(reopen, wait);
      return;
    }
    deps.log('화면이 거듭 꺼져 다시 띄울지 묻습니다');
    deps.askToRetry(details).then((again) => {
      if (!again) return;
      tries = [];
      reopen();
    }).catch((error) => deps.log(`다시 띄울지 묻지 못했습니다: ${(error as Error)?.message || error}`));
  };

  window.webContents.on('render-process-gone', (_event, details) => {
    const memory = deps.memoryLine?.();
    deps.log(`화면이 꺼졌습니다 — 까닭 ${details.reason}, 번호 ${details.exitCode}${memory ? `, ${memory}` : ''}`);
    if (details.reason === 'clean-exit' || deps.isQuitting()) return;
    pending = details;
    retryLater(details);
  });

  window.webContents.on('did-finish-load', () => {
    if (!pending) return;
    const details = pending;
    pending = null;
    deps.log('화면을 다시 띄웠습니다');
    deps.afterRecovery(recoveryLine(details));
  });
}
