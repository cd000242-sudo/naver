import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createScreenSender, watchScreen, type RecoverableWindow, type ScreenRecoveryDeps } from '../main/services/screenRecovery';

function fakeWindow() {
  const events = new EventEmitter();
  const state = { closed: false, crashed: false };
  const contents = Object.assign(events, {
    isDestroyed: () => state.closed,
    isCrashed: () => state.crashed,
    reload: vi.fn(),
    send: vi.fn(),
  });
  const window = { isDestroyed: () => state.closed, webContents: contents };
  return {
    window: window as unknown as RecoverableWindow, contents, state,
    die: (reason = 'crashed', exitCode = 2) => { state.crashed = true; events.emit('render-process-gone', {}, { reason, exitCode }); },
    comeBack: () => { state.crashed = false; events.emit('did-finish-load'); },
  };
}

describe('createScreenSender', () => {
  it('sends to a living screen', () => {
    const page = fakeWindow();
    expect(createScreenSender()(page.window, 'main:console', { a: 1 })).toBe(true);
    expect(page.contents.send).toHaveBeenCalledWith('main:console', { a: 1 });
  });

  it('sends nothing to a screen that has died, was closed or is not there', () => {
    const send = createScreenSender();
    const dead = fakeWindow(); dead.state.crashed = true;
    const closed = fakeWindow(); closed.state.closed = true;
    expect([send(dead.window, 'x', 1), send(closed.window, 'x', 1), send(null, 'x', 1), send(undefined, 'x', 1)]).toEqual([false, false, false, false]);
    expect(dead.contents.send).not.toHaveBeenCalled();
  });

  it('does not answer a failed send with another send', () => {
    // Electron reports a failed send through console.error, and that report is itself forwarded to the screen.
    const page = fakeWindow();
    const send = createScreenSender();
    let reports = 0;
    page.contents.send.mockImplementation(() => { reports++; send(page.window, 'main:console', 'Error sending from webFrameMain'); });
    send(page.window, 'main:console', 'one line');
    expect(reports).toBe(1);
    send(page.window, 'main:console', 'the next line still goes out');
    expect(reports).toBe(2);
  });

  it('goes on after a send that threw', () => {
    const page = fakeWindow();
    const send = createScreenSender();
    page.contents.send.mockImplementationOnce(() => { throw new Error('disposed'); });
    expect(send(page.window, 'x', 1)).toBe(false);
    expect(send(page.window, 'x', 2)).toBe(true);
  });
});

describe('watchScreen', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  function watched(over: Partial<ScreenRecoveryDeps> = {}) {
    const page = fakeWindow();
    const deps = {
      log: vi.fn(), afterRecovery: vi.fn(), askToRetry: vi.fn(async () => false), isQuitting: () => false,
      waitsMs: [1_000, 5_000, 15_000], windowMs: 600_000, ...over,
    };
    watchScreen(page.window, deps);
    return { ...page, deps };
  }

  it('opens the screen again by itself and tells the user once it is back', async () => {
    const page = watched();
    page.die('oom', -536870904);
    expect(page.contents.reload).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(page.contents.reload).toHaveBeenCalledTimes(1);
    expect(page.deps.afterRecovery).not.toHaveBeenCalled();
    page.comeBack();
    expect(page.deps.afterRecovery).toHaveBeenCalledTimes(1);
    expect(page.deps.afterRecovery.mock.calls[0][0]).toContain('메모리');
    expect(page.deps.askToRetry).not.toHaveBeenCalled();
    // An ordinary reload later is not a recovery.
    page.comeBack();
    expect(page.deps.afterRecovery).toHaveBeenCalledTimes(1);
  });

  it('writes down why the screen died', () => {
    const page = watched({ memoryLine: () => '남은 메모리 0.3GB' });
    page.die('oom', -536870904);
    const line = page.deps.log.mock.calls.map(([text]) => text).join('\n');
    expect(line).toContain('oom');
    expect(line).toContain('-536870904');
    expect(line).toContain('남은 메모리 0.3GB');
  });

  it('waits longer each time and then asks instead of trying for ever', async () => {
    const page = watched();
    for (const wait of [1_000, 5_000, 15_000]) {
      page.die();
      await vi.advanceTimersByTimeAsync(wait - 1);
      const before = page.contents.reload.mock.calls.length;
      await vi.advanceTimersByTimeAsync(1);
      expect(page.contents.reload.mock.calls.length).toBe(before + 1);
    }
    page.die();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(page.contents.reload).toHaveBeenCalledTimes(3);
    expect(page.deps.askToRetry).toHaveBeenCalledTimes(1);
  });

  it('starts over when the user asks for another try', async () => {
    const page = watched({ askToRetry: vi.fn(async () => true) });
    for (const wait of [1_000, 5_000, 15_000]) { page.die(); await vi.advanceTimersByTimeAsync(wait); }
    page.die();
    await vi.advanceTimersByTimeAsync(0);
    expect(page.contents.reload).toHaveBeenCalledTimes(4);
    page.die();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(page.contents.reload).toHaveBeenCalledTimes(5);
  });

  it('forgets deaths of long ago', async () => {
    const page = watched();
    for (let i = 0; i < 5; i++) {
      page.die();
      await vi.advanceTimersByTimeAsync(1_000);
      page.comeBack();
      await vi.advanceTimersByTimeAsync(600_000);
    }
    expect(page.contents.reload).toHaveBeenCalledTimes(5);
    expect(page.deps.askToRetry).not.toHaveBeenCalled();
  });

  it('leaves a window alone that is closing or ended on purpose', async () => {
    const quitting = watched({ isQuitting: () => true });
    quitting.die();
    const ended = watched();
    ended.die('clean-exit', 0);
    const shut = watched();
    shut.die(); shut.state.closed = true;
    await vi.advanceTimersByTimeAsync(60_000);
    for (const page of [quitting, ended, shut]) expect(page.contents.reload).not.toHaveBeenCalled();
  });

  it('does not reload on top of a screen that is already back', async () => {
    const page = watched();
    page.die();
    page.state.crashed = false;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(page.contents.reload).not.toHaveBeenCalled();
  });
});

describe('the main window', () => {
  const main = fs.readFileSync(path.resolve(__dirname, '../main.ts'), 'utf8').replace(/\r\n/g, '\n');

  it('is watched before its page is opened', () => {
    const watch = main.indexOf('watchScreen(mainWindow');
    expect(watch).toBeGreaterThan(0);
    expect(watch).toBeLessThan(main.indexOf('await openMainPage(mainWindow'));
  });

  it('gets the console mirror only through the guarded sender', () => {
    const start = main.indexOf('function _forwardConsoleToRenderer');
    const body = main.slice(start, main.indexOf('\n}\n', start));
    expect(body).toContain("sendToLiveScreen(win, 'main:console'");
    expect(body).not.toContain('webContents.send(');
  });
});
