import { adminPost, hasAffiliateAdminSession } from './adminApi';

export async function restoreAffiliateOwner(
    account: string,
    check = () => adminPost('analytics-daily', { days: 1 }) as Promise<unknown>,
): Promise<boolean> {
    if (!hasAffiliateAdminSession(account)) return false;
    // GAS validates adminToken on this read-only action. A stored expiry alone cannot authorize a restore.
    await check();
    return hasAffiliateAdminSession(account);
}
