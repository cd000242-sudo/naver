// src/main/services/mainPageLoad.ts
// [2026-12-28] Opens the first page of the app.
//
// loadFile answers ERR_ABORTED when another load of the window takes its place: the screen reloads itself after a license was
// registered, and the first page counts as "loading" until its last web font has come. That is no failure. Opening the page
// again at that moment, on top of the reload, closed the whole program with an access violation.
import { pathToFileURL } from 'node:url';

export interface PageContents {
  isDestroyed(): boolean;
  on(event: 'did-finish-load', listener: () => void): unknown;
  removeListener(event: 'did-finish-load', listener: () => void): unknown;
}

export interface PageWindow {
  isDestroyed(): boolean;
  loadFile(file: string): Promise<void>;
  loadURL(url: string): Promise<void>;
  readonly webContents: PageContents;
}

/** 'closed' means the user shut the window meanwhile: nothing more to do. */
export type PageLoad = 'loaded' | 'closed';

const REPLACED_WAIT_MS = 30_000;

const message = (error: unknown): string => (error as Error)?.message || String(error);

function wasReplaced(error: unknown): boolean {
  const { code, errno } = (error ?? {}) as { code?: unknown; errno?: unknown };
  return code === 'ERR_ABORTED' || errno === -3;
}

/** Resolves true as soon as the load that took over has finished. */
function otherLoadFinishes(contents: PageContents, waitMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    const done = (finished: boolean): void => {
      clearTimeout(timer);
      if (!contents.isDestroyed()) contents.removeListener('did-finish-load', onFinish);
      resolve(finished);
    };
    const onFinish = (): void => done(true);
    const timer = setTimeout(() => done(false), waitMs);
    contents.on('did-finish-load', onFinish);
  });
}

export async function openMainPage(window: PageWindow, htmlPath: string, log: (line: string) => void, waitMs = REPLACED_WAIT_MS): Promise<PageLoad> {
  let reason = '';
  try {
    await window.loadFile(htmlPath);
    log('HTML loaded successfully (loadFile)');
    return 'loaded';
  } catch (error) {
    reason = message(error);
    if (window.isDestroyed()) return 'closed';
    if (wasReplaced(error)) {
      log('첫 화면을 읽는 중에 새로 고침이 들어와 그쪽을 기다립니다');
      if (await otherLoadFinishes(window.webContents, waitMs)) {
        log('HTML loaded successfully (reload)');
        return 'loaded';
      }
      if (window.isDestroyed()) return 'closed';
    }
  }
  // A path with Korean letters can be refused by loadFile (ERR_FAILED): the encoded address works.
  log(`loadFile 실패 — fallback 시도. 원인: ${reason}`);
  try {
    await window.loadURL(pathToFileURL(htmlPath).toString());
    log('HTML loaded successfully (loadURL fallback)');
    return 'loaded';
  } catch (error) {
    log(`loadURL fallback도 실패: ${message(error)}`);
    if (window.isDestroyed()) return 'closed';
    throw new Error(`HTML 로드 실패 (loadFile: ${reason} / fallback loadURL: ${message(error)})`);
  }
}
