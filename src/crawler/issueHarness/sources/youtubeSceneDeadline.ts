import type { SceneBrowser } from './youtubeSceneCapture.js';
import { within } from './youtubeSceneMomentPick.js';

const CAPTURE_LIMIT_MS = 60_000;
const CLOSE_LIMIT_MS = 5_000;
type Log = (line: string) => void;

export async function closeSceneWindow(browser: SceneBrowser, log: Log): Promise<void> {
  try {
    if (await within(browser.close(), CLOSE_LIMIT_MS) === null) log('캡처 창 종료 지연 — 다음 자료로 이동합니다');
  } catch { log('캡처 창 종료 실패'); }
}

/** A stalled window must not hold the other sources or lose frames already kept. */
export async function timedSceneWindow(
  open: () => Promise<SceneBrowser>, remaining: () => number, signal: AbortSignal, log: Log,
): Promise<SceneBrowser> {
  const limit = () => Math.min(CAPTURE_LIMIT_MS, remaining());
  const pending = open();
  const raw = await within(pending, limit(), signal);
  if (!raw) {
    void pending.then(late => closeSceneWindow(late, log), () => log('캡처 창 시작 실패'));
    throw new Error('캡처 창 시작 대기 종료');
  }
  return {
    async capture(...args) {
      const frame = await within(raw.capture(...args), limit(), signal);
      if (!frame) throw new Error('장면 캡처 대기 종료');
      return frame;
    },
    close: () => closeSceneWindow(raw, log),
  };
}
