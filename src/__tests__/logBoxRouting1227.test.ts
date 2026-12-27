// @vitest-environment happy-dom
// [2026-12-27] Lines waiting for the same animation frame were all written into the box of the FIRST line. On a slow PC the photo
// collection log ("수집을 취소했습니다") ended up in the writing log, and the release gate caught it on the GitHub machine.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appendLog } from '../renderer/modules/rendererUtils';

let waitingFrames: FrameRequestCallback[] = [];
const nextFrame = (): void => { const due = waitingFrames; waitingFrames = []; due.forEach((callback) => callback(0)); };
const linesIn = (id: string): string[] => Array.from(document.getElementById(id)?.children ?? [])
  .map((line) => String(line.textContent).replace(/^\[[^\]]*\]\s*/u, ''));

beforeEach(() => {
  waitingFrames = [];
  document.body.innerHTML = '<div id="unified-log-output"></div><div id="images-log-output"></div>';
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => waitingFrames.push(callback));
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
});
afterEach(() => { nextFrame(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('every log line goes to its own box', () => {
  it('keeps lines of two boxes apart when they wait for the same frame', () => {
    appendLog('글 생성 취소 요청');
    appendLog('수집을 취소했습니다', 'images-log-output');
    appendLog('글 생성이 멈췄습니다');
    nextFrame();
    expect(linesIn('unified-log-output')).toEqual(['글 생성 취소 요청', '글 생성이 멈췄습니다']);
    expect(linesIn('images-log-output')).toEqual(['수집을 취소했습니다']);
  });

  it('writes several lines of one box in order, once each', () => {
    appendLog('첫 줄', 'images-log-output');
    appendLog('둘째 줄', 'images-log-output');
    nextFrame();
    expect(linesIn('images-log-output')).toEqual(['첫 줄', '둘째 줄']);
    expect(linesIn('unified-log-output')).toEqual([]);
  });
});
