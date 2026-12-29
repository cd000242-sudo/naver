import { GAS_URL } from './siteOps';
import type { RecurringConsent } from '../components/store/ProductStore';
import type { FOUNDER } from './founderOffer';

const TOSS_CLIENT_KEY = 'live_ck_mBZ1gQ4YVX9M4BDM7a0Rrl2KPoqN';
// v2/standard — 원본 pricing.html과 동일 SDK URL. v1 은 API 시그니처가 다름.
const TOSS_SDK_URL = 'https://js.tosspayments.com/v2/standard';

declare global {
    interface Window { TossPayments?: (key: string) => any; }
}

// SDK 싱글톤 로더 — 페이지 리마운트 시 중복 로드 방지
let sdkLoadingPromise: Promise<void> | null = null;
function loadTossSdk(): Promise<void> {
    if (typeof window !== 'undefined' && window.TossPayments) return Promise.resolve();
    if (sdkLoadingPromise) return sdkLoadingPromise;
    sdkLoadingPromise = new Promise((resolve, reject) => {
        const existing = document.querySelector(`script[src="${TOSS_SDK_URL}"]`);
        if (existing) {
            existing.addEventListener('load', () => resolve(), { once: true });
            existing.addEventListener('error', () => reject(new Error('Toss SDK load failed')), { once: true });
            if ((existing as HTMLScriptElement).getAttribute('data-loaded') === '1') resolve();
            return;
        }
        const s = document.createElement('script');
        s.src = TOSS_SDK_URL;
        s.async = true;
        s.onload = () => { s.setAttribute('data-loaded', '1'); resolve(); };
        s.onerror = () => reject(new Error('Toss SDK load failed'));
        document.head.appendChild(s);
    });
    return sdkLoadingPromise;
}

export const generateOrderId = () => {
    const ts = Date.now();
    const rand = Math.random().toString(36).substring(2, 8).toUpperCase();
    return `LP-${ts}-${rand}`;
};

export async function loadTossPayments() {
    await loadTossSdk();
    if (!window.TossPayments) throw new Error('Toss SDK unavailable');
    return window.TossPayments(TOSS_CLIENT_KEY);
}

type BillingConsent = RecurringConsent | {
    productId: string; amount: number; version: typeof FOUNDER.consent;
} | {
    productId: string; amount: number; version: 'resume-30d-v1' | typeof FOUNDER.backConsent; lookupToken: string; licenseCode: string;
};

function requestBillingIntent(customerKey: string, email: string, consent: BillingConsent, onRefused?: (reason: string) => void): Promise<string> {
    return new Promise(resolve => {
        const callback = '__billingIntent_' + crypto.randomUUID().replace(/-/g, '');
        const callbacks = window as unknown as Record<string, unknown>;
        const script = document.createElement('script');
        const timer = window.setTimeout(() => finish(''), 15000);
        function finish(intent: string) {
            window.clearTimeout(timer);
            delete callbacks[callback];
            script.remove();
            resolve(intent);
        }
        callbacks[callback] = (reply: { ok?: boolean; intent?: string; error?: string }) => {
            if (reply?.ok !== true && reply?.error) onRefused?.(String(reply.error));
            finish(reply?.ok === true && typeof reply.intent === 'string' && /^[a-f0-9]{64}$/.test(reply.intent) ? reply.intent : '');
        };
        const params = new URLSearchParams({
            action: 'billing-intent', customerKey, email, product: consent.productId,
            amount: String(consent.amount), consent: consent.version, callback,
        });
        if ('lookupToken' in consent) {
            params.set('lookupToken', consent.lookupToken);
            params.set('licenseCode', consent.licenseCode);
        }
        script.onerror = () => finish('');
        script.src = GAS_URL + '?' + params;
        document.head.appendChild(script);
    });
}

export async function prepareBillingAuth(customerKey: string, email: string, orderId: string, orderName: string, consent: BillingConsent, onRefused?: (reason: string) => void) {
    const intent = await requestBillingIntent(customerKey, email, consent, onRefused);
    if (!intent) return null;
    const origin = window.location.origin;
    const query = new URLSearchParams({ email, productId: consent.productId, amount: String(consent.amount), orderName,
        customerKey, orderId, consent: consent.version, intent });
    return { method: 'CARD', successUrl: origin + '/success.html?' + query, failUrl: origin + '/fail.html' };
}
