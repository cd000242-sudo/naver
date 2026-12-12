export const MUSE_WEB_PORT = 47635;
export const MUSE_HEARTBEAT_TTL_MS = 15_000;
export const MUSE_MAX_IMAGE_BYTES = 12 * 1024 * 1024;
export type MuseClientState = 'ready' | 'login-required' | 'busy';
export type MuseJobKind = 'text' | 'image';
export interface MuseWebStatus {
  state: MuseClientState | 'disconnected';
  lastSeenAt: number | null;
  activeJobId?: string;
}
export interface MuseJob {
  id: string;
  kind: MuseJobKind;
  prompt: string;
  beginMarker: string;
  endMarker: string;
}
export interface MuseImage { bytes: Buffer; mimeType: string }
export interface MuseGenerateOptions { signal?: AbortSignal; timeoutMs?: number }
export interface MusePollResult { job: MuseJob | null; cancelJobId?: string }

const MESSAGES = {
  MUSE_NOT_CONNECTED: 'LDB 워커의 “Muse 연결”에서 앱을 연결하고 Muse 작업 창을 열어 주세요.',
  MUSE_LOGIN_REQUIRED: '열린 Muse 웹에서 로그인 상태를 확인해주세요.',
  MUSE_BUSY: 'Muse에서 다른 생성 작업이 진행 중입니다. 완료 후 다시 시도해주세요.',
  MUSE_CANCELLED: 'Muse 생성 작업을 중단했습니다.',
  MUSE_TIMEOUT: 'Muse 생성 시간이 초과되었습니다. 열린 작업 탭의 결과를 확인해주세요.',
  MUSE_INVALID_REQUEST: 'Muse 요청 형식이 올바르지 않습니다.',
  MUSE_INVALID_RESULT: 'Muse에서 받은 결과를 확인하지 못했습니다.',
  MUSE_STALE_RESULT: '이미 종료되었거나 다른 작업의 결과입니다.',
  MUSE_GENERATION_FAILED: 'Muse에서 생성하지 못했습니다. 작업 탭의 사용 한도와 오류 안내를 확인해주세요.',
  MUSE_AUTH_REQUIRED: 'Muse 연결 코드가 올바르지 않습니다.',
  MUSE_ORIGIN_DENIED: '허용되지 않은 Muse 연결입니다.',
  MUSE_REQUEST_TOO_LARGE: 'Muse 결과 크기가 허용 범위를 초과했습니다.',
  MUSE_START_FAILED: 'Muse 연결 서버를 시작하지 못했습니다. 다른 앱 실행 여부를 확인해주세요.',
  MUSE_NOT_FOUND: '지원하지 않는 Muse 연결 경로입니다.',
} as const;
export type MuseErrorCode = keyof typeof MESSAGES;
export class MuseWebError extends Error {
  // Electron invoke may drop custom fields; preserve the terminal code to prevent duplicate generation retries.
  constructor(readonly code: MuseErrorCode) { super(`[${code}] ${MESSAGES[code]}`); this.name = 'MuseWebError'; }
}
