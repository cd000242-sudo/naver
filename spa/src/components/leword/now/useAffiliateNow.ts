import { useEffect, useState } from 'react';
import { loadAffiliateNow, type AffiliateNowData } from '../../../lib/affiliateNow.mjs';

/** Keep a usable board while revalidating it. Do not poll background tabs. */
export function useAffiliateNow() {
    const [data, setData] = useState<AffiliateNowData | null | undefined>(undefined);
    const [failed, setFailed] = useState(false);
    const [attempt, retry] = useState(0);
    useEffect(() => {
        let alive = true;
        const refresh = async () => {
            if (document.hidden) return;
            const next = await loadAffiliateNow();
            if (!alive) return;
            setFailed(!next);
            setData(previous => next ?? previous ?? null);
        };
        void refresh();
        const timer = window.setInterval(refresh, 5 * 60_000);
        document.addEventListener('visibilitychange', refresh);
        return () => {
            alive = false;
            window.clearInterval(timer);
            document.removeEventListener('visibilitychange', refresh);
        };
    }, [attempt]);
    return { data, failed, reload: () => retry(n => n + 1) };
}
