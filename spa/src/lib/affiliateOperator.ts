/// <reference types="vite/client" />
import { BRIDGE_BASE } from './bridge';
import { loadSession } from './lewordAuth';
import type { UserKeys } from './userKeys';

export function isListedOperator(user?: string, configured = import.meta.env.VITE_AFFILIATE_OPERATOR || ''): boolean {
    return !!user?.trim() && user.trim().toLowerCase() === configured.trim().toLowerCase();
}

export type CollectionPlatform = 'toss' | 'brandconnect';
export type OperatorAccount = { state: 'connected' | 'login-required' | 'unknown'; checkedAt: string | null };
export type OperatorStatus = {
    operator: boolean; operatorUserId?: string; running?: boolean; coupangConfigured?: boolean;
    coupangKeyFingerprint?: string | null;
    accounts?: Partial<Record<CollectionPlatform, OperatorAccount>>;
    activeLoginPlatform?: CollectionPlatform | null;
    spaceId?: string; lastRunAt?: string; message?: string;
};

type KeyPlan = { state: 'legacy' | 'unavailable' | 'missing' | 'matched' } | { state: 'update'; fingerprint: string };

/** No persisted hash or raw keys. Older bridges cannot identify the currently configured pair. */
export async function planOperatorKeySync(user: string, status: OperatorStatus | null, keys: UserKeys): Promise<KeyPlan> {
    if (!user || !status?.operator || status.operatorUserId !== user) return { state: 'unavailable' };
    if (!Object.prototype.hasOwnProperty.call(status, 'coupangKeyFingerprint')) return { state: 'legacy' };
    const remote = status.coupangKeyFingerprint;
    if (remote !== null && remote !== '' && !(typeof remote === 'string' && /^[a-f0-9]{64}$/.test(remote))) return { state: 'unavailable' };
    const accessKey = keys.coupangAccessKey?.trim(), secretKey = keys.coupangSecretKey?.trim();
    if (!accessKey || !secretKey) return { state: 'missing' };
    const data = new TextEncoder().encode(JSON.stringify([accessKey, secretKey]));
    const hash = await crypto.subtle.digest('SHA-256', data);
    const fingerprint = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
    return remote === fingerprint ? { state: 'matched' } : { state: 'update', fingerprint };
}

export function operatorAccountLabel(account?: OperatorAccount) {
    if (!account?.checkedAt || !Number.isFinite(Date.parse(account.checkedAt))) return '미확인';
    if (account.state === 'connected') return '마지막 확인 시 로그인됨';
    return account.state === 'login-required' ? '재로그인 필요' : '미확인';
}

export async function operatorRequest(user: string, action: 'status' | 'coupang' | 'login' | 'check', payload?: Record<string, string>): Promise<OperatorStatus> {
    if (!isListedOperator(user) || loadSession()?.userId !== user) throw Error('운영자 계정으로 로그인해 주세요.');
    const response = await fetch(BRIDGE_BASE + '/v1/affiliate-operator/' + action, {
        method: payload ? 'POST' : 'GET', credentials: 'omit', cache: 'no-store',
        headers: { 'X-Leword-User': encodeURIComponent(user), ...(payload ? { 'Content-Type': 'application/json' } : {}) },
        body: payload ? JSON.stringify(payload) : undefined,
        signal: AbortSignal.timeout(payload ? 120000 : 5000),
    });
    const result = await response.json();
    if (loadSession()?.userId !== user || !response.ok || result.ok !== true || !result.operator
        || ((action === 'status' || action === 'check' || result.operatorUserId !== undefined) && result.operatorUserId !== user)) {
        throw Error(typeof result.message === 'string' ? result.message : '운영 PC의 LEWORD 앱을 열고 운영자 계정을 확인해 주세요.');
    }
    return result;
}
