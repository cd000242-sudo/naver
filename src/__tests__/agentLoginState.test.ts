/**
 * One short word for a writing agent's login (2026-12-01): the same word in the folded settings card and in the
 * "로그인 관리" window. From the structured agent:status reply (window) and from the status line the settings card
 * already draws (folded card), so both say the same thing.
 */
import { describe, expect, it } from 'vitest';
import {
  agentLoginStateChip, agentLoginStateName, agentLoginStateOfReply, agentLoginStateOfText,
} from '../renderer/utils/agentLoginState';

describe('agentLoginStateOfReply', () => {
  it('reads the agent:status reply in the same order as the settings badge', () => {
    expect(agentLoginStateOfReply(undefined)).toBe('unknown');
    expect(agentLoginStateOfReply({ success: false })).toBe('unknown');
    expect(agentLoginStateOfReply({ success: true, status: { installed: true, loggedIn: true, errorCode: 'timeout' } })).toBe('unknown');
    expect(agentLoginStateOfReply({ success: true, status: { installed: true, errorCode: 'update_required' } })).toBe('update-required');
    expect(agentLoginStateOfReply({ success: true, status: { installed: false } })).toBe('install-required');
    expect(agentLoginStateOfReply({ success: true, status: { installed: true, loggedIn: false } })).toBe('login-required');
    expect(agentLoginStateOfReply({ success: true, status: { installed: true, loggedIn: true, available: false, errorCode: 'rate_limited' } })).toBe('limited');
    expect(agentLoginStateOfReply({ success: true, status: { installed: true, loggedIn: true, available: false, errorCode: 'subscription_inactive' } })).toBe('subscription');
    expect(agentLoginStateOfReply({ success: true, status: { installed: true, loggedIn: true, available: false } })).toBe('unknown');
    expect(agentLoginStateOfReply({ success: true, status: { installed: true, loggedIn: true, available: true } })).toBe('connected');
  });
});

describe('agentLoginStateOfText', () => {
  it('reads the exact lines refreshAgentStatusBadges writes', () => {
    expect(agentLoginStateOfText('⏳ 상태 확인 중...')).toBe('checking');
    expect(agentLoginStateOfText('✅ 준비됨 — v1.2 · 최근 5시간 이 앱에서 3회 생성 · ⏳ 쿼터 리셋 ~10:00')).toBe('connected');
    expect(agentLoginStateOfText('✅ 로그인 확인됨 — 실제 사용 가능 여부는 첫 생성 시 확인 (v1)')).toBe('connected');
    expect(agentLoginStateOfText('✅ 설치됨(v1.0) · ❌ 로그인 필요')).toBe('login-required');
    expect(agentLoginStateOfText('⬇️ 미설치 — 아래 버튼 한 번으로 설치+로그인이 자동 진행됩니다')).toBe('install-required');
    expect(agentLoginStateOfText('⬆️ 업데이트 필요 — v0.9 · 새 버전이 필요합니다')).toBe('update-required');
    expect(agentLoginStateOfText('❌ Codex 구독 기간 만료 또는 사용 불가 — 계정 전환 후 다시 연결')).toBe('subscription');
    expect(agentLoginStateOfText('⏳ Claude 구독 사용 한도 소진 — 초기화 후 다시 시도')).toBe('limited');
    expect(agentLoginStateOfText('⏳ 상태 확인 지연 — 로그인은 그대로 유지됩니다 · 잠시 후 다시 시도')).toBe('unknown');
    expect(agentLoginStateOfText('⚠️ 상태 확인 실패 — 잠시 후 다시 시도')).toBe('unknown');
    expect(agentLoginStateOfText('')).toBe('checking');
    expect(agentLoginStateOfText(null)).toBe('checking');
  });
});

describe('agentLoginStateChip and names', () => {
  it('one short word each, the good one marked ok', () => {
    expect(agentLoginStateChip('connected')).toEqual({ text: '연결됨', tone: 'ok' });
    expect(agentLoginStateChip('login-required')).toEqual({ text: '로그인 필요', tone: 'warn' });
    expect(agentLoginStateChip('install-required').tone).toBe('warn');
    expect(agentLoginStateChip('checking')).toEqual({ text: '확인 중', tone: 'unknown' });
    expect(agentLoginStateChip('unknown')).toEqual({ text: '확인 못 함', tone: 'unknown' });
    for (const state of ['connected', 'login-required', 'install-required', 'update-required', 'limited', 'subscription', 'checking', 'unknown'] as const) {
      expect(agentLoginStateChip(state).text.length, state).toBeLessThanOrEqual(8);
    }
  });

  it('says Antigravity with the name the owner uses (Gemini)', () => {
    expect(agentLoginStateName('gemini')).toBe('Antigravity (Gemini)');
    expect(agentLoginStateName('claude')).toBe('Claude Code');
    expect(agentLoginStateName('codex')).toBe('Codex');
  });
});
