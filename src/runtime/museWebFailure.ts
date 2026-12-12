/** Preserve terminal Muse markers across Electron IPC without exposing unexpected errors. */
export function asMuseWebFailure(error: unknown, stage: 'generation' | 'result' = 'generation'): Error {
  if (error instanceof Error && /^\[MUSE_[A-Z_]+\]/.test(error.message)) return error;
  return new Error(stage === 'result'
    ? '[MUSE_RESULT_FAILED] Muse가 만든 이미지의 저장 또는 처리를 완료하지 못했습니다. 열린 Muse 작업 탭에서 결과를 확인해 주세요.'
    : '[MUSE_GENERATION_FAILED] Muse 생성 처리를 완료하지 못했습니다. 열린 작업 탭의 결과와 사용 한도를 확인해 주세요.');
}
