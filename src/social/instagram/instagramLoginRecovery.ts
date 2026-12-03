import type { InstagramSessionReply } from './instagramSession.js';

interface InstagramLoginRecoveryOptions {
  signal?: AbortSignal;
  notify?: (message: string) => void;
  openLogin?: (options: { signal?: AbortSignal }) => Promise<InstagramSessionReply>;
}

/** One direct collection owns this callback, including its widened pass. Background runs omit it. */
export function createInstagramLoginRecovery(options: InstagramLoginRecoveryOptions = {}): () => Promise<boolean> {
  let attempt: Promise<boolean> | undefined;
  const say = (message: string): void => { try { options.notify?.(message); } catch { /* closed progress view */ } };
  const run = async (): Promise<boolean> => {
    if (options.signal?.aborted) return false;
    say('🔐 인스타그램 로그인이 필요합니다. 로그인 창에서 직접 연결하면 같은 사진 수집을 계속합니다.');
    try {
      const open = options.openLogin ?? (await import('./instagramSession.js')).openInstagramLoginWindow;
      const result = await open({ signal: options.signal });
      if (result.state === 'connected' && !options.signal?.aborted) {
        say('📷 인스타그램 로그인 완료 — 원본 사진 수집을 이어갑니다.');
        return true;
      }
      say(result.code === 'LOGIN_TIMEOUT'
        ? '📷 인스타그램 로그인 대기 시간이 끝났습니다. 이번 수집에서는 창을 다시 열지 않습니다.'
        : '📷 인스타그램 연결이 완료되지 않았습니다. 이번 수집에서는 창을 다시 열지 않습니다.');
    } catch {
      say('📷 인스타그램 로그인 창을 열지 못했습니다. 로그인 연결에서 상태를 확인해 주세요.');
    }
    return false;
  };
  return () => attempt ??= run();
}
