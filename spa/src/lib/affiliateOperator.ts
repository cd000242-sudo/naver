/// <reference types="vite/client" />
import { BRIDGE_BASE } from './bridge';
import { loadSession } from './lewordAuth';

export function isListedOperator(user?: string, configured = import.meta.env.VITE_AFFILIATE_OPERATOR || ''): boolean {
    return !!user?.trim() && user.trim().toLowerCase() === configured.trim().toLowerCase();
}

export type OperatorStatus = {
    operator: boolean; running?: boolean; coupangConfigured?: boolean;
    spaceId?: string; lastRunAt?: string; message?: string;
};

export async function operatorRequest(user: string, action: 'status' | 'coupang' | 'login', payload?: Record<string, string>): Promise<OperatorStatus> {
    if (!isListedOperator(user) || loadSession()?.userId !== user) throw Error('운영자 계정으로 로그인해 주세요.');
    const response = await fetch(BRIDGE_BASE + '/v1/affiliate-operator/' + action, {
        method: payload ? 'POST' : 'GET', credentials: 'omit', cache: 'no-store',
        headers: { 'X-Leword-User': encodeURIComponent(user), ...(payload ? { 'Content-Type': 'application/json' } : {}) },
        body: payload ? JSON.stringify(payload) : undefined,
        signal: AbortSignal.timeout(payload ? 120000 : 5000),
    });
    const result = await response.json();
    if (!response.ok || result.ok !== true || !result.operator || (action === 'status' && result.operatorUserId !== user)) {
        throw Error(typeof result.message === 'string' ? result.message : '운영 PC의 LEWORD 앱을 열고 운영자 계정을 확인해 주세요.');
    }
    return result;
}
