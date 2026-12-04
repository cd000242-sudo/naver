/**
 * 방문자 개인 API 키 보관소.
 *
 * 어디에 저장하나: **이 브라우저의 localStorage 에만** 둔다. 우리 서버에 저장하지
 * 않고, 조회할 때만 요청 본문에 실어 보낸다(GET 쿼리로 보내면 URL 로그·브라우저
 * 기록에 키가 남는다). 서버는 요청 하나가 끝나면 버린다.
 *
 * 왜 개인 키를 받나: 자기 키로 돌리면 자기 쿼터를 쓰므로 조회 제한이 없다.
 * 사장님 키로 돌리는 무료 이용자와 쿼터가 섞이지 않는다.
 */

import { purgeLegacyClaudeStorage, stripLegacyClaudeFields } from './legacyClaudeState.mjs';
import { loadSession } from './lewordAuth';

const STORE_KEY = 'leaderspro.keyword.userKeys.v1';

export type UserKeyField =
    | 'searchAdLicense'
    | 'searchAdSecret'
    | 'searchAdCustomer'
    | 'openApiId'
    | 'openApiSecret'
    | 'youtubeKey'
    | 'coupangAccessKey'
    | 'coupangSecretKey'
    | 'coupangSubId'
    /** 사용자가 고른 생성 엔진(claude|codex|gemini|grok). 비면 클로드 우선. */
    | 'aiProvider'
    | 'geminiKey'
    | 'openaiKey'
    /** 그록(xAI) API 키 — 앱 없이 서버가 부른다. */
    | 'xaiKey'
    | 'brandconnectSpaceId'
    | 'apihubKeyId'
    | 'apihubKey'
    /*
     * Bright Data 토큰 — 네이버 밖 커뮤니티를 훑을 때만 쓴다.
     *
     * **반드시 방문자 본인 것이어야 한다.** 서버에 하나 박아 두면 누가 레이더를
     * 돌리든 그 한 사람의 크레딧이 나간다(사장님 지적 2026-08-21 "내 BD를 다른
     * 사용자들이 쓰면 안 되잖아"). 레이더 한 회차가 26건이라 몇 사람만 써도
     * 월 예산이 사라진다. 키는 이 브라우저에만 있고 호출할 때만 서버로 간다.
     */
    | 'brightDataToken';

export type UserKeys = Partial<Record<UserKeyField, string>>;

const affiliateFields: readonly UserKeyField[] = ['coupangAccessKey', 'coupangSecretKey', 'coupangSubId', 'brandconnectSpaceId'];

export function currentKeyOwner(): string {
    return loadSession()?.userId.trim() || '';
}

export function affiliateKeys(keys: UserKeys): UserKeys {
    return Object.fromEntries(affiliateFields.filter(field => typeof keys[field] === 'string' && keys[field]?.trim()).map(field => [field, keys[field]]));
}

export function sharedKeys(keys: UserKeys): UserKeys {
    const shared = { ...keys };
    for (const field of affiliateFields) delete shared[field];
    return shared;
}

function memberStore(owner: string): string {
    return `leaderspro.keyword.affiliateKeys.v1.${encodeURIComponent(owner)}`;
}

export type KeyGroup = {
    id: 'searchad' | 'openapi' | 'apihub' | 'youtube' | 'coupang' | 'brandconnect' | 'brightdata';
    label: string;
    desc: string;
    /** 어디서 발급받는지. 사용자가 바로 갈 수 있어야 한다. */
    issueUrl: string;
    fields: Array<{ key: UserKeyField; label: string; secret: boolean; placeholder: string; minLength: number }>;
};

export const KEY_GROUPS: readonly KeyGroup[] = [
    {
        id: 'searchad',
        label: '네이버 검색광고',
        desc: '월간 검색량·경쟁도를 조회합니다.',
        issueUrl: 'https://manage.searchad.naver.com/customers',
        fields: [
            { key: 'searchAdLicense', label: '액세스 라이선스', secret: true, placeholder: '0100000000...' , minLength: 60 },
            { key: 'searchAdSecret', label: '비밀키', secret: true, placeholder: 'AQAAAAA...' , minLength: 40 },
            { key: 'searchAdCustomer', label: '고객 ID', secret: true, placeholder: '1234567' , minLength: 5 },
        ],
    },
    {
        /*
         * 개발자센터 신규 발급이 막혀 새 사용자는 API HUB 키만 받을 수 있다(2026-07 개편).
         * 그래서 이 그룹이 기본이고, 아래 '오픈 API(구키)'는 기존 발급자 전용이다.
         * 둘 중 하나만 있으면 된다 — 서버가 HUB 키를 먼저 쓴다.
         */
        id: 'apihub',
        label: '네이버 API HUB (신규 발급은 여기)',
        desc: '블로그 문서수·노출 순위를 조회합니다. 네이버클라우드에서 API HUB 이용 신청 후 발급받은 키 2개를 넣으세요.',
        issueUrl: 'https://console.ncloud.com/naver-api-hub/application/create',
        fields: [
            { key: 'apihubKeyId', label: 'API HUB Key ID', secret: true, placeholder: 'ijh6o1...' , minLength: 8 },
            { key: 'apihubKey', label: 'API HUB Key', secret: true, placeholder: '••••••••' , minLength: 20 },
        ],
    },
    {
        id: 'openapi',
        label: '네이버 오픈 API (기존 발급자용 구키)',
        desc: '2026년 7월 이전에 개발자센터에서 발급받은 키가 있는 분만 쓰세요. 신규 발급은 위 API HUB 로만 됩니다.',
        issueUrl: 'https://developers.naver.com/apps/#/register',
        fields: [
            { key: 'openApiId', label: '클라이언트 ID', secret: true, placeholder: 'abcdEFGH...' , minLength: 12 },
            { key: 'openApiSecret', label: '클라이언트 시크릿', secret: true, placeholder: '••••••••' , minLength: 8 },
        ],
    },
    {
        id: 'youtube',
        label: '유튜브 Data API',
        desc: '급상승 영상을 조회합니다. 무료이며 하루 10,000유닛입니다.',
        issueUrl: 'https://console.cloud.google.com/apis/credentials',
        fields: [
            { key: 'youtubeKey', label: 'API 키', secret: true, placeholder: 'AIzaSy...' , minLength: 30 },
        ],
    },
    {
        id: 'coupang',
        label: '쿠팡 파트너스',
        desc: '제휴 링크 생성과 상품 검색에 씁니다. 파트너스 승인 후 발급됩니다.',
        issueUrl: 'https://partners.coupang.com/#affiliate/ws/apikey',
        fields: [
            { key: 'coupangAccessKey', label: 'ACCESS KEY', secret: true, placeholder: '00000000-0000-0000-...', minLength: 20 },
            { key: 'coupangSecretKey', label: 'SECRET KEY', secret: true, placeholder: '영문·숫자 30자 이상', minLength: 30 },
            // sub_id 는 비밀이 아니라 실적을 가르는 꼬리표다. 짧아도 정상이라 길이를 안 본다.
            { key: 'coupangSubId', label: 'sub_id (선택)', secret: false, placeholder: 'leword', minLength: 0 },
        ],
    },
    {
        /*
         * 브랜드커넥트는 API 키가 없다. 상품 페이지 주소에 **내 크리에이터 스페이스 ID**가
         * 들어가야만 열린다(없으면 "삭제되었거나 존재하지 않는 페이지" — 실측).
         * 이 값을 넣어 두면 '상품 확인 및 링크발급' 버튼이 사장님 계정의 그 상품 화면으로
         * 바로 열려서, 로그인된 상태 그대로 링크를 발급받을 수 있다.
         * 비밀이 아니라 주소 조각이라 secret 이 아니다.
         */
        id: 'brandconnect',
        label: '네이버 브랜드커넥트',
        desc: '내 스페이스 ID를 넣으면 상품별 링크발급 화면으로 바로 갑니다. 브랜드커넥트에 로그인한 뒤 주소창의 숫자를 복사하세요 — brandconnect.naver.com/[이 숫자]/affiliate/products',
        issueUrl: 'https://brandconnect.naver.com/',
        fields: [
            { key: 'brandconnectSpaceId', label: '내 스페이스 ID', secret: false, placeholder: '876491907827712', minLength: 8 },
        ],
    },
    {
        id: 'brightdata',
        label: 'Bright Data (외부유입 레이더)',
        desc: '네이버 밖 커뮤니티 31판을 훑을 때만 씁니다. 가입하면 매달 5,000건이 공짜라 레이더를 190회쯤 돌릴 수 있습니다. 키가 없으면 네이버 4판만 훑습니다.',
        issueUrl: 'https://brightdata.com/cp/setting/users',
        fields: [
            { key: 'brightDataToken', label: 'API 토큰', secret: true, placeholder: '계정 설정 → API tokens', minLength: 20 },
        ],
    },
];
/*
 * AI 추론에는 API 키 그룹이 없다(사장님 지시 2026-08-17: "API 키를 여기 두지
 * 말고 클로드코드를 웹에서 쓰게 하라"). 웹의 AI 는 사용자 PC 의 LEWORD 앱
 * 브리지(127.0.0.1)를 통해 그 사람의 클로드코드 구독으로 돈다 — lib/bridge.ts.
 */

export function loadUserKeys(): UserKeys {
    try {
        const parsed = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
        // 옛 클로드 구독 토큰 칸은 읽는 순간 뺀다(사장님 결정 2026-09-16) — 어떤 호출부도 그 값을 들고 나가지 못하게.
        const clean = stripLegacyClaudeFields(parsed);
        const shared = sharedKeys(clean);
        if (affiliateFields.some(field => field in clean)) localStorage.setItem(STORE_KEY, JSON.stringify(shared));
        const owner = currentKeyOwner();
        const member = owner ? JSON.parse(localStorage.getItem(memberStore(owner)) || '{}') : {};
        return { ...shared, ...affiliateKeys(member || {}) };
    } catch {
        return {};
    }
}

/*
 * 앱 ↔ 사이트 키 한 몸(2026-10-07) — 마지막에 저장한 쪽이 이긴다(사장님 결정). 그래서 사이트도 "사람이 마지막으로 저장한 시각"과
 * "아직 앱에 못 넘긴 저장이 있나(pendingToApp)"를 기억한다.
 *   source 'user'  : 이 화면에서 사람이 저장 → 시각 갱신 · 앱에 넘길 것 있음
 *   source 'app'   : 앱에서 받아 맞춘 저장 → 앱의 시각을 그대로(핑퐁 방지) · 넘길 것 없음
 *   source 'cloud' : 다른 기기 암호문을 합친 저장(로그인마다) → 시각 · 넘길 것 그대로. 이걸 사람 저장으로 치면
 *                    로그인할 때마다 사이트가 "가장 최근"이 되어 앱에서 막 바꾼 키를 옛 값으로 덮는다.
 */
const META_KEY = 'leaderspro.keyword.userKeys.meta.v1';
export type UserKeysMeta = { savedAt: string; pendingToApp: boolean };
export type UserKeysSaveSource = 'user' | 'app' | 'cloud';

export function loadUserKeysMeta(): UserKeysMeta {
    try {
        const parsed = JSON.parse(localStorage.getItem(META_KEY) || 'null');
        return { savedAt: typeof parsed?.savedAt === 'string' ? parsed.savedAt : '', pendingToApp: parsed?.pendingToApp === true };
    } catch {
        return { savedAt: '', pendingToApp: false };
    }
}

function saveUserKeysMeta(meta: UserKeysMeta): void {
    try { localStorage.setItem(META_KEY, JSON.stringify(meta)); } catch { /* 기억 못 해도 저장은 됐다 */ }
}

/** 앱에 다 넘겼다 — 다음부터는 시각으로만 판정한다. */
export function markKeysSyncedToApp(): void {
    saveUserKeysMeta({ ...loadUserKeysMeta(), pendingToApp: false });
}

export function saveUserKeys(keys: UserKeys, options: { source?: UserKeysSaveSource; savedAt?: string; owner?: string } = {}): void {
    const owner = currentKeyOwner();
    if (options.owner !== undefined && options.owner !== owner) return;
    const source: UserKeysSaveSource = options.source || 'user';
    if (source === 'user') saveUserKeysMeta({ savedAt: new Date().toISOString(), pendingToApp: true });
    if (source === 'app') saveUserKeysMeta({ savedAt: options.savedAt || loadUserKeysMeta().savedAt, pendingToApp: false });
    try {
        // 빈 값은 저장하지 않는다. 빈 문자열이 남아 있으면 서버가 "넣었다"고
        // 착각해 사장님 키로 넘어가는 폴백을 막아 버린다.
        const cleaned: UserKeys = {};
        // 옛 클로드 구독 토큰 칸은 다시 저장하지 않는다 — 넘어온 묶음에 섞여 있어도 여기서 빠진다.
        for (const [field, value] of Object.entries(stripLegacyClaudeFields(keys))) {
            const trimmed = String(value || '').trim();
            if (trimmed) cleaned[field as UserKeyField] = trimmed;
        }
        localStorage.setItem(STORE_KEY, JSON.stringify(sharedKeys(cleaned)));
        if (owner && source !== 'app') localStorage.setItem(memberStore(owner), JSON.stringify(affiliateKeys(cleaned)));
        // 계정 동기화(keySync)가 이 이벤트를 받아 암호문을 올린다 — 저장 지점이 여럿이라 여기서 한 번.
        // detail.source — 앱 맞춤('app')으로 생긴 저장은 앱 맞춤을 다시 부르지 않는다(무한 반복 방지).
        try { window.dispatchEvent(new CustomEvent('leword:keys-saved', { detail: { source } })); } catch { /* 이벤트가 없어도 저장은 됐다 */ }
    } catch {
        // 저장이 안 되더라도 이번 세션 조회는 되게 둔다.
    }
}

export function clearUserKeys(owner = currentKeyOwner()): void {
    if (currentKeyOwner() !== owner) return;
    try {
        localStorage.removeItem(STORE_KEY);
        if (owner) localStorage.removeItem(memberStore(owner));
    } catch {
        // noop
    }
}

/**
 * 새 사이트가 열릴 때 옛 클로드 구독 토큰과 그 표식을 저장소에서 지운다(사장님 결정 2026-09-16 "브리지 전용으로 정리").
 * 키 묶음에서 토큰 칸을 실제로 지웠으면 참 — 계정 동기화가 켜져 있으면 뺀 묶음을 다시 올려 서버 암호문에서도 없애야 한다.
 */
export function purgeLegacyClaudeState(): boolean {
    try {
        return purgeLegacyClaudeStorage(localStorage, STORE_KEY);
    } catch {
        return false;
    }
}

/** 그룹 하나가 쓸 수 있는 상태인지(필수 항목이 전부 찼는지). */
export function isGroupReady(group: KeyGroup, keys: UserKeys): boolean {
    // 네이버·쿠팡 등은 키 세트가 한 몸이라 전부 있어야 한다(AI 는 위 엔진 목록 소관).
    return group.fields.every((field) => field.minLength === 0 || String(keys[field.key] || '').trim().length > 0);
}

/** 하나라도 자기 키를 넣었는지. 화면 문구를 바꾸는 데 쓴다. */
export function hasAnyUserKey(keys: UserKeys = loadUserKeys()): boolean {
    return KEY_GROUPS.some((group) => isGroupReady(group, keys));
}

/**
 * 넣은 값이 그 자리에 들어갈 물건으로 보이는가.
 *
 * 왜 필요한가: 브라우저 비밀번호 관리자가 `type="password"` 를 보고 **사이트
 * 로그인 아이디·비번을 여기에 자동으로 채웠다**(실제로 사장님 화면에서 일어났다).
 * 그대로 저장하면 사이트 비번이 "검색광고 비밀키"로 서버에 전송된다.
 * 네이버 키는 전부 길다 — 길이만 봐도 걸러진다.
 *
 * 형식을 완벽히 검증하지는 않는다. 자동완성 사고를 잡는 것이 목적이다.
 */
export function checkKeyShape(keys: UserKeys): { field: UserKeyField; label: string; reason: string }[] {
    const problems: { field: UserKeyField; label: string; reason: string }[] = [];
    for (const group of KEY_GROUPS) {
        for (const field of group.fields) {
            const value = (keys[field.key] || '').trim();
            if (!value) continue;
            if (value.length < field.minLength) {
                problems.push({
                    field: field.key,
                    label: `${group.label} · ${field.label}`,
                    reason: `${value.length}자 — 이 자리에 발급되는 값은 ${field.minLength}자 이상입니다. 브라우저가 자동으로 채운 로그인 정보가 아닌지 확인해 주세요`,
                });
            }
        }
    }
    return problems;
}
