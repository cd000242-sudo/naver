/**
 * "로그인 연결" chip text: each engine's answer → one of five chips, busy answers keep the old chip, Dropshot's
 * cache-only check shows "확인 전" honestly, and the Naver summary counts connected accounts.
 */
import { describe, expect, it } from 'vitest';
import { loginHubChip, loginHubLogoutQuestion, loginHubNaverSummary, loginHubStateOf } from '../renderer/utils/settingsLoginHubView';

describe('loginHubChip', () => {
  it('has the five short chips', () => {
    expect(loginHubChip('connected').text).toBe('연결됨');
    expect(loginHubChip('login-required').text).toBe('로그인 필요');
    expect(loginHubChip('challenge').text).toBe('본인 확인 필요');
    expect(loginHubChip('unavailable').text).toBe('확인 못 함');
    expect(loginHubChip('unchecked').text).toBe('확인 전');
  });
  it('tells Dropshot users to open the login window when it cannot check yet', () => {
    expect(loginHubChip('unchecked', 'dropshot').text).toBe('확인 전 — [로그인 창 열기]를 눌러 주세요');
  });
});

describe('loginHubStateOf', () => {
  it('reads the Instagram state as it is', () => {
    expect(loginHubStateOf('instagram', 'check', { state: 'challenge' })).toBe('challenge');
    expect(loginHubStateOf('instagram', 'check', { state: 'weird' })).toBe('unavailable');
    expect(loginHubStateOf('instagram', 'open', { state: 'unavailable', code: 'BUSY' })).toBeNull();
  });
  it('maps Dropshot: logged in, cache-less check = unchecked, timeout = login required, busy = keep', () => {
    expect(loginHubStateOf('dropshot', 'check', { loggedIn: true, phase: 'authenticated' })).toBe('connected');
    expect(loginHubStateOf('dropshot', 'check', { loggedIn: false, phase: 'login_required', code: 'LOGIN_REQUIRED' })).toBe('unchecked');
    expect(loginHubStateOf('dropshot', 'open', { loggedIn: false, phase: 'login_required', code: 'LOGIN_TIMEOUT' })).toBe('login-required');
    expect(loginHubStateOf('dropshot', 'check', { loggedIn: false, phase: 'checking', code: 'AUTH_PROBE_UNAVAILABLE' })).toBe('unavailable');
    expect(loginHubStateOf('dropshot', 'check', { loggedIn: false, code: 'GENERATION_ACTIVE' })).toBeNull();
  });
  it('maps Genspark phases and Flow messages', () => {
    expect(loginHubStateOf('genspark', 'check', { loggedIn: false, phase: 'logged-out' })).toBe('login-required');
    expect(loginHubStateOf('genspark', 'check', { loggedIn: false, phase: 'unknown' })).toBe('unavailable');
    expect(loginHubStateOf('flow', 'check', { loggedIn: true, message: 'Flow 로그인 세션 확인됨' })).toBe('connected');
    expect(loginHubStateOf('flow', 'check', { loggedIn: false, message: 'Flow 로그인이 필요합니다.' })).toBe('login-required');
    expect(loginHubStateOf('flow', 'check', { loggedIn: false, message: 'Flow 로그인 확인 실패: x' })).toBe('unavailable');
    expect(loginHubStateOf('flow', 'check', undefined)).toBe('unavailable');
  });
});

describe('loginHubNaverSummary', () => {
  it('counts connected accounts among the saved ones', () => {
    const views = [{ connection: { state: 'connected' } }, { connection: { state: 'login-required' } }, { connection: { state: 'connected' } }];
    expect(loginHubNaverSummary(views)).toEqual({ text: '3개 중 2개 연결됨', tone: 'warn' });
    expect(loginHubNaverSummary(views.slice(0, 1))).toEqual({ text: '1개 중 1개 연결됨', tone: 'ok' });
  });
  it('says "확인 전" before any check and when nothing is saved', () => {
    expect(loginHubNaverSummary([{}, undefined]).text).toBe('계정 2개 · 확인 전');
    expect(loginHubNaverSummary([]).text).toBe('저장된 계정 없음');
  });
  it('asks once before a logout', () => {
    expect(loginHubLogoutQuestion('인스타그램')).toBe('이 PC에 저장된 인스타그램 로그인을 지웁니다. 계속할까요?');
  });
});
