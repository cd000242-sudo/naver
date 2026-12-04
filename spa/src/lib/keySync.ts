/**
 * 계정별 API 키 동기화 — "로그인한 계정마다 api 값을 기억 못 하네요? 모바일은 또 따로 입력해야 되나요?"(사장님 2026-09-09).
 *
 * 키는 여전히 이 브라우저(localStorage)에 산다. 여기에 더해 **로그인 비밀번호로 잠근 암호문**을 워커 KV 에 두어
 * 다른 기기에서 같은 계정으로 로그인하면 풀어서 채운다. 서버는 비밀번호도 평문 키도 모른다:
 *   유도 키 = PBKDF2-SHA256(비밀번호, 소금 = 아이디, 150,000회) → 256비트
 *   slot(주소) = SHA-256(유도 키 ‖ "slot") 의 16진수 — 비밀번호를 모르면 주소도 못 만든다
 *   blob = base64(IV ‖ AES-GCM(유도 키, JSON(keys)))
 * 유도 키는 이 브라우저 localStorage 에 남는다(비밀번호가 아니라 그 파생값). 로그아웃하면 지운다.
 * 정책: 로그인 시 원격 blob 이 있고 로컬이 비었으면 채운다. 로컬에 키가 있으면 로컬을 올린다(마지막 저장 기기가 이긴다).
 * 이후 '내 API 키'에서 저장할 때마다 다시 올린다(userKeys.saveUserKeys 가 쏘는 이벤트).
 */
import { affiliateKeys, currentKeyOwner, hasAnyUserKey, sharedKeys, loadUserKeys, saveUserKeys, type UserKeys } from './userKeys';
import { callWorkerRaw } from './keywordApi';
import { hasLegacyClaudeFields, stripLegacyClaudeFields } from './legacyClaudeState.mjs';

const SYNC_KEY = 'leaderspro.keysync.v1';
const PBKDF2_ITERATIONS = 150_000;

interface SyncRecord { slot: string; key: string; userId: string }

const enc = new TextEncoder();
const dec = new TextDecoder();
const toB64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromB64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const toHex = (bytes: Uint8Array) => Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');

function cryptoOk(): boolean {
    return typeof crypto !== 'undefined' && !!crypto.subtle;
}

function loadRecord(): SyncRecord | null {
    try {
        const parsed = JSON.parse(localStorage.getItem(SYNC_KEY) || 'null');
        return parsed && typeof parsed.slot === 'string' && typeof parsed.key === 'string'
            && parsed.userId && parsed.userId === currentKeyOwner() ? parsed : null;
    } catch { return null; }
}

function currentRecord(record: SyncRecord): boolean {
    const active = loadRecord();
    return active?.slot === record.slot && active.userId === record.userId;
}

export function clearKeySync(): void {
    try { localStorage.removeItem(SYNC_KEY); } catch { /* 계속 */ }
}

export function keySyncEnabled(): boolean {
    return loadRecord() !== null;
}

async function deriveRecord(userId: string, password: string): Promise<SyncRecord> {
    const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits(
        { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(`leaderspro:${userId.trim().toLowerCase()}`), iterations: PBKDF2_ITERATIONS },
        base,
        256,
    );
    const key = new Uint8Array(bits);
    const slotBytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array([...key, ...enc.encode('slot')])));
    return { slot: toHex(slotBytes), key: toB64(key), userId: userId.trim() };
}

async function aesKey(record: SyncRecord, usage: KeyUsage[]): Promise<CryptoKey> {
    return crypto.subtle.importKey('raw', fromB64(record.key), { name: 'AES-GCM' }, false, usage);
}

async function encryptKeys(record: SyncRecord, keys: unknown): Promise<string> {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(record, ['encrypt']), enc.encode(JSON.stringify(keys))));
    return toB64(new Uint8Array([...iv, ...ct]));
}

async function decryptKeys(record: SyncRecord, blob: string): Promise<UserKeys | null> {
    try {
        const bytes = fromB64(blob);
        const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, await aesKey(record, ['decrypt']), bytes.slice(12));
        const parsed = JSON.parse(dec.decode(pt));
        return parsed && typeof parsed === 'object' ? parsed as UserKeys : null;
    } catch { return null; }
}

/**
 * 같은 유도 키로 다른 판(내 블로그 앱 실측 등)을 잠근다 — 동기화가 꺼져 있으면 null.
 * 워커는 슬롯별 암호문만 보관하므로 여기서 잠근 것은 비밀번호를 아는 브라우저만 연다(2026-09-30 플랜 B).
 */
export async function sealWithKeySync(value: unknown): Promise<{ slot: string; blob: string } | null> {
    const record = loadRecord();
    if (!record || !cryptoOk()) return null;
    return { slot: record.slot, blob: await encryptKeys(record, value as UserKeys) };
}

/** sealWithKeySync 로 잠근 암호문을 연다. 동기화가 꺼져 있거나 키가 다르면 null. */
export async function openWithKeySync<T = unknown>(blob: string): Promise<T | null> {
    const record = loadRecord();
    if (!record || !cryptoOk() || !blob) return null;
    return (await decryptKeys(record, blob)) as T | null;
}

/** 동기화 슬롯 주소(있을 때만) — 워커에서 잠근 판을 찾는 열쇠. */
export function keySyncSlot(): string | null {
    const record = loadRecord();
    return record ? record.slot : null;
}

/** 지금 저장된 키를 올린다. 동기화가 켜져 있지 않으면 아무것도 안 한다. 실패는 조용히(다음 저장 때 다시). */
export async function pushUserKeys(keys: UserKeys = loadUserKeys()): Promise<boolean> {
    return (await pushUserKeysDetailed(keys)).ok;
}

/** 올린 키 개수까지 돌려준다 — "올렸습니다"인데 0개였던 경우를 화면이 구분해야 한다. */
export async function pushUserKeysDetailed(keys: UserKeys = loadUserKeys()): Promise<{ ok: boolean; count: number; slotId: string | null }> {
    const record = loadRecord();
    if (!record || !cryptoOk()) return { ok: false, count: 0, slotId: null };
    try {
        // 옛 클로드 구독 토큰 칸은 암호문에 싣지 않는다(사장님 결정 2026-09-16) — 넘어온 묶음에 섞여 있어도 여기서 뺀다.
        // Only member-scoped storage can supply affiliate credentials for this slot.
        const clean = stripLegacyClaudeFields(keys);
        const shared = sharedKeys(clean);
        const member = affiliateKeys(loadUserKeys());
        const count = Object.values({ ...shared, ...member }).filter((v) => typeof v === 'string' && v.trim()).length;
        const payload = Object.keys(member).length ? { ...shared, memberAffiliate: { owner: record.userId, keys: member } } : shared;
        const blob = count > 0 ? await encryptKeys(record, payload) : '';
        if (!currentRecord(record)) return { ok: false, count: 0, slotId: null };
        const res = await callWorkerRaw('user-keys-put', { slot: record.slot, blob });
        return { ok: Boolean(res && res.ok), count, slotId: record.slot.slice(0, 6) };
    } catch { return { ok: false, count: 0, slotId: record.slot.slice(0, 6) }; }
}

export type KeySyncOutcome = 'pulled' | 'pushed' | 'nothing' | 'wrong-password' | 'unavailable';

/**
 * 로그인 직후 — 비밀번호로 유도 키를 만들고 기억한 뒤, 원격과 로컬을 맞춘다.
 * 로컬이 비었고 원격이 있으면 채운다(pulled). 로컬에 키가 있으면 올린다(pushed).
 */
export async function enableKeySync(userId: string, password: string): Promise<KeySyncOutcome> {
    if (!cryptoOk() || !userId.trim() || userId.trim() !== currentKeyOwner() || !password) return 'unavailable';
    const record = await deriveRecord(userId, password);
    if (record.userId !== currentKeyOwner()) return 'unavailable';
    try { localStorage.setItem(SYNC_KEY, JSON.stringify(record)); } catch { /* 기억 못 해도 이번 동기화는 한다 */ }
    // 로컬과 원격을 합친다(로컬 칸 우선, 빈 칸만 원격으로) → 합친 결과를 올린다. 어느 기기가 먼저였든 잃는 칸이 없다.
    const pulled = await pullUserKeys();
    if (!currentRecord(record)) return 'unavailable';
    if (pulled.status === 'merged') return pulled.filled > 0 ? 'pulled' : 'pushed';
    if (pulled.status === 'wrong-password') return 'wrong-password';
    const local = loadUserKeys();
    if (hasAnyUserKey(local) || Object.keys(affiliateKeys(local)).length) return (await pushUserKeys(local)) ? 'pushed' : 'nothing';
    return 'nothing';
}

/** 동기화 상태 — 화면(내 API 키)의 안내용. */
export function keySyncInfo(): { enabled: boolean; userId: string | null; slotId: string | null } {
    const record = loadRecord();
    // slotId = 저장 주소 앞 6자리 — 두 기기에서 다르면 계정 아이디나 비밀번호가 다르게 들어간 것(2026-09-10 실사고 진단용).
    return { enabled: record !== null, userId: record ? record.userId : null, slotId: record ? record.slot.slice(0, 6) : null };
}

/**
 * 원격을 끌어와 로컬과 합친다 — 로컬에 있는 칸은 로컬이 이기고, 빈 칸만 원격으로 채운다.
 * 로그인 없이도 '내 API 키'의 [다른 기기 키 가져오기]가 부른다. 합친 결과는 다시 올린다.
 */
export interface PullResult {
    /** merged=합침 · none=원격에 없음 · wrong-password=원격은 있는데 이 비밀번호로 못 풂 · unavailable=동기화 꺼짐/오류 */
    status: 'merged' | 'none' | 'wrong-password' | 'unavailable';
    filled: number;
    /** 원격이 올라간 시각(서버 기준). 없으면 null. */
    savedAt: number | null;
}

/**
 * 원격을 끌어와 로컬과 합친다 — 로컬에 있는 칸은 로컬이 이기고, 빈 칸만 원격으로 채운다.
 * KV 는 엣지끼리 늦게 퍼진다(최대 1분) — 폰이 PC 직후에 부르면 비어 보일 수 있어 3번(약 8초) 다시 본다.
 */
export async function pullUserKeys(options: { waitMs?: number; onWait?: (elapsedMs: number) => void } = {}): Promise<PullResult> {
    const record = loadRecord();
    if (!record || !cryptoOk()) return { status: 'unavailable', filled: 0, savedAt: null };
    try {
        let blob = '';
        let savedAt: number | null = null;
        // KV 전파 상한(1분)까지 몇 초마다 다시 본다 — 사람이 시계 보며 기다리지 않게(사장님 2026-09-10 "1분이나 있어야 돼?").
        const waitMs = options.waitMs ?? 8_000;
        const started = Date.now();
        for (let attempt = 0; !blob; attempt += 1) {
            if (attempt > 0) {
                if (Date.now() - started >= waitMs) break;
                await new Promise((r) => setTimeout(r, 3000));
                options.onWait?.(Date.now() - started);
            }
            if (!currentRecord(record)) return { status: 'unavailable', filled: 0, savedAt: null };
            const res = await callWorkerRaw('user-keys-get', { slot: record.slot });
            blob = res && res.ok && typeof res.blob === 'string' ? res.blob : '';
            savedAt = res && typeof res.savedAt === 'number' ? res.savedAt : null;
        }
        if (!blob) return { status: 'none', filled: 0, savedAt: null };
        const received = await decryptKeys(record, blob);
        if (!currentRecord(record)) return { status: 'unavailable', filled: 0, savedAt: null };
        if (!received) return { status: 'wrong-password', filled: 0, savedAt };
        /*
         * 옛 사이트가 올린 암호문에는 클로드 구독 토큰이 들어 있을 수 있다(사장님 결정 2026-09-16).
         * 받은 묶음에서 버리고, 동기화가 켜진(로그인한) 상태이므로 뺀 묶음을 곧바로 다시 올려 서버 암호문에서도 없앤다.
         */
        const legacy = hasLegacyClaudeFields(received);
        // Old flat blobs were built from a shared browser store. Their affiliate fields have no verified owner.
        const { memberAffiliate, ...flat } = stripLegacyClaudeFields(received) as UserKeys & { memberAffiliate?: { owner: string; keys: UserKeys } };
        const remote = { ...sharedKeys(flat), ...(memberAffiliate?.owner === record.userId && memberAffiliate.keys ? affiliateKeys(memberAffiliate.keys) : {}) };
        if (!hasAnyUserKey(remote) && !Object.keys(affiliateKeys(remote)).length) {
            if (legacy) await pushUserKeys(loadUserKeys());
            return { status: 'none', filled: 0, savedAt };
        }
        const local = loadUserKeys();
        let filled = 0;
        const merged: UserKeys = { ...remote, ...local };
        for (const [field, value] of Object.entries(remote)) {
            if (!local[field as keyof UserKeys] && value) filled += 1;
        }
        saveUserKeys(merged, { source: 'cloud', owner: record.userId });
        if (legacy) await pushUserKeys(loadUserKeys());
        return { status: 'merged', filled, savedAt };
    } catch { return { status: 'unavailable', filled: 0, savedAt: null }; }
}

/** userKeys.saveUserKeys 가 쏘는 이벤트를 받아 올린다 — 앱 어디서 저장하든 한 곳에서. */
export function installKeySyncListener(): void {
    if (typeof window === 'undefined') return;
    window.addEventListener('leword:keys-saved', () => { void pushUserKeys(); });
}
