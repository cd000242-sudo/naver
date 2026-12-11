import { GAS_URL } from './siteOps';
import { clearCommunitySession, loadCommunitySession } from './communitySession';
import { isSessionFailure } from './siteAuthModel.mjs';
import { normalizeMuseCode, validateMuseCode } from './museModel.mjs';
import type { ApiFailure, ApiResult } from './communityApi';

const failure = (code: string, message: string): ApiFailure => ({ ok: false, code, message });

/** Capture one login per request; a late expired reply must never sign out a different account. */
async function request(action: string, body: Record<string, unknown> = {}, requiresLogin = true): Promise<ApiResult> {
  const token = loadCommunitySession()?.communityToken || '';
  if (requiresLogin && !token) return failure('LOGIN_REQUIRED', '로그인한 뒤 이용해 주세요.');
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(GAS_URL, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, cache: 'no-store',
      body: JSON.stringify({ action, ...body, ...(token ? { communityToken: token } : {}) }), signal: controller.signal,
    });
    const raw = await response.text();
    let payload: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Invalid response');
      payload = parsed as Record<string, unknown>;
    } catch {
      return failure('BUSY', '서버 응답을 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요.');
    }
    if (payload.ok === true) return { ...payload, ok: true };
    const code = typeof payload.code === 'string' ? payload.code : 'UNKNOWN';
    if (token && isSessionFailure(code) && loadCommunitySession()?.communityToken === token) clearCommunitySession();
    return failure(code, typeof payload.message === 'string' && payload.message ? payload.message : '처리하지 못했어요. 잠시 뒤 다시 시도해 주세요.');
  } catch (error) {
    return failure('NETWORK', error instanceof Error && error.name === 'AbortError'
      ? '응답이 늦어지고 있어요. 잠시 뒤 새로고침해 확인해 주세요.' : '인터넷 연결을 확인한 뒤 다시 시도해 주세요.');
  } finally {
    window.clearTimeout(timer);
  }
}

export const museApi = {
  list: () => request('muse-codes-list', {}, false),
  save: (code: string, status: 'active' | 'paused'): Promise<ApiResult> => {
    const invalid = validateMuseCode(code);
    return invalid ? Promise.resolve(failure('INVALID_CODE', invalid)) : request('muse-code-save', { code: normalizeMuseCode(code), status });
  },
  remove: (id: string) => request('muse-code-delete', { id }),
  markUsed: (id: string, used: boolean) => request('muse-code-use', { id, used }),
};
