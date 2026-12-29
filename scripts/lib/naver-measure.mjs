/**
 * 네이버 실측 도구 — 검색량·문서수·자동완성.
 *
 * 여기 있는 값은 전부 네이버가 준 것이다. 못 재면 null 을 돌려준다.
 * 추정으로 채우지 않는다 — 화면에서 빈 칸이 되는 편이 거짓 숫자보다 낫다.
 *
 * (refresh-golden-briefing.mjs 에 같은 일을 하는 사본이 있다. 15분 크론의
 *  심장이라 이번 회차에 건드리지 않았다 — 나중에 그쪽도 이 파일로 모은다.)
 */
import { createHmac } from 'node:crypto';
import { isTotalCapped, searchLimitsApply } from './naver-search-limits.mjs';

const env = (name) => String(process.env[name] || '').trim();

const SEARCHAD_LICENSE = env('NAVER_SEARCHAD_ACCESS_LICENSE');
const SEARCHAD_SECRET = env('NAVER_SEARCHAD_SECRET_KEY');
const SEARCHAD_CUSTOMER = env('NAVER_SEARCHAD_CUSTOMER_ID');
const SEARCH_CLIENT_ID = env('NAVER_CLIENT_ID');
const SEARCH_CLIENT_SECRET = env('NAVER_CLIENT_SECRET');
const HUB_CLIENT_ID = env('NAVER_APIHUB_KEY_ID');
const HUB_CLIENT_SECRET = env('NAVER_APIHUB_KEY');

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** 검색량에 필요한 자격증명이 빠졌으면 이름만 알려 준다(값은 절대 찍지 않는다). */
export function missingNaverCredentials() {
    const missing = [];
    if (!SEARCHAD_LICENSE) missing.push('NAVER_SEARCHAD_ACCESS_LICENSE');
    if (!SEARCHAD_SECRET) missing.push('NAVER_SEARCHAD_SECRET_KEY');
    if (!SEARCHAD_CUSTOMER) missing.push('NAVER_SEARCHAD_CUSTOMER_ID');
    if (!SEARCH_CLIENT_ID && !HUB_CLIENT_ID) missing.push('NAVER_CLIENT_ID 또는 NAVER_APIHUB_KEY_ID');
    return missing;
}

/**
 * 검색 API 자격증명 — 개발자센터 키를 먼저, 막히면 API HUB 로 넘어간다.
 * [2026-11-03] 순서를 뒤집었다. 앱(Better Life Naver)이 HUB 를 먼저 쓰는데 이 크론(매시간 160개 문서수 · 유튜브 빈자리)도
 * HUB 를 먼저 써서 같은 HUB 하루 한도를 함께 깎았다 — 사장님 앱에서 모든 검색이 429(같은 키가 11/1 엔 정상).
 * 크론은 개발자센터 한도를, 앱은 HUB 한도를 먼저 쓰게 나눈다.
 */
function searchCredentials() {
    const creds = [];
    if (SEARCH_CLIENT_ID && SEARCH_CLIENT_SECRET) {
        creds.push({
            url: (type, qs) => `https://openapi.naver.com/v1/search/${type}.json?${qs}`,
            headers: { 'X-Naver-Client-Id': SEARCH_CLIENT_ID, 'X-Naver-Client-Secret': SEARCH_CLIENT_SECRET },
        });
    }
    if (HUB_CLIENT_ID && HUB_CLIENT_SECRET) {
        creds.push({
            url: (type, qs) => `https://naverapihub.apigw.ntruss.com/search/v1/${type}?${qs}`,
            headers: { 'X-NCP-APIGW-API-KEY-ID': HUB_CLIENT_ID, 'X-NCP-APIGW-API-KEY': HUB_CLIENT_SECRET },
        });
    }
    return creds;
}

/** 검색광고 API 는 HMAC 서명을 요구한다. */
function searchAdHeaders(method, path) {
    const timestamp = Date.now().toString();
    return {
        'X-Timestamp': timestamp,
        'X-API-KEY': SEARCHAD_LICENSE,
        'X-Customer': SEARCHAD_CUSTOMER,
        'X-Signature': createHmac('sha256', SEARCHAD_SECRET).update(`${timestamp}.${method}.${path}`).digest('base64'),
    };
}

/**
 * 월간 검색량(PC+모바일). 한 번에 5개까지.
 * 키는 공백을 뺀 형태다 — 네이버가 그렇게 돌려준다.
 */
export async function fetchVolumes(keywords) {
    const path = '/keywordstool';
    const hint = keywords.map((keyword) => keyword.replace(/\s+/g, '')).join(',');
    const url = `https://api.searchad.naver.com${path}?hintKeywords=${encodeURIComponent(hint)}&showDetail=1`;
    try {
        const response = await fetch(url, { headers: searchAdHeaders('GET', path) });
        if (!response.ok) return new Map();
        const data = await response.json();
        const out = new Map();
        for (const row of data.keywordList || []) {
            const name = String(row.relKeyword || '').trim();
            // "< 10" 처럼 문자로 오는 값이 있다. 숫자가 아니면 버린다.
            const pc = Number(row.monthlyPcQcCnt);
            const mobile = Number(row.monthlyMobileQcCnt);
            if (!name || !Number.isFinite(pc) || !Number.isFinite(mobile)) continue;
            out.set(name.replace(/\s+/g, ''), pc + mobile);
        }
        return out;
    } catch {
        return new Map();
    }
}

/**
 * 검색량 + 광고 경쟁도(compIdx). 한 번에 5개까지.
 *
 * compIdx('높음'/'중간'/'낮음')는 검색광고 API 실측 — 광고주가 입찰로 몰리는
 * 검색어인지의 신호다. 쇼핑 검색 API 가 2026-07-31 종료돼(대체 없음) 상품수
 * 실측이 불가능해진 뒤, "돈이 걸린 검색어" 판정의 남은 실측 소스가 이것이다.
 */
export async function fetchVolumeDetails(keywords) {
    const path = '/keywordstool';
    const hint = keywords.map((keyword) => keyword.replace(/\s+/g, '')).join(',');
    const url = `https://api.searchad.naver.com${path}?hintKeywords=${encodeURIComponent(hint)}&showDetail=1`;
    try {
        const response = await fetch(url, { headers: searchAdHeaders('GET', path) });
        if (!response.ok) return new Map();
        const data = await response.json();
        const out = new Map();
        for (const row of data.keywordList || []) {
            const name = String(row.relKeyword || '').trim();
            const pc = Number(row.monthlyPcQcCnt);
            const mobile = Number(row.monthlyMobileQcCnt);
            if (!name || !Number.isFinite(pc) || !Number.isFinite(mobile)) continue;
            out.set(name.replace(/\s+/g, ''), { volume: pc + mobile, compIdx: String(row.compIdx || '') });
        }
        return out;
    } catch {
        return new Map();
    }
}

/**
 * 블로그 검색 한 번. 인증 실패와 한도(429)는 다음 키로 넘긴다 — 개발자센터와 HUB 는 앱이 달라 한도가 따로다(2026-11-03).
 * 2027-01-25 부터는 한도가 끝났다고 다른 키로 넘기지 않는다. 네이버가 여러 키로 한도를 피하는 것을 제한한다.
 */
async function searchBlog(qs) {
    const creds = searchCredentials();
    const nextKeyOn = searchLimitsApply() ? [401, 403, 404] : [401, 403, 404, 429];
    for (let index = 0; index < creds.length; index += 1) {
        try {
            const response = await fetch(creds[index].url('blog', qs), { headers: creds[index].headers });
            if (!response.ok) {
                if (nextKeyOn.includes(response.status) && index < creds.length - 1) continue;
                return null;
            }
            return await response.json();
        } catch {
            return null;
        }
    }
    return null;
}

/** 네이버가 말한 전체 글 수. 2027-01-25 부터 200 은 "200개 이상"이라는 뜻이다(isTotalCapped). */
export async function fetchBlogTotal(keyword) {
    const data = await searchBlog(`query=${encodeURIComponent(keyword)}&display=1`);
    const total = Number(data?.total);
    return data && Number.isFinite(total) ? total : null;
}

/** 블로그 문서 총건수 — 이게 곧 경쟁이다. 정확히 모르면 null. */
export async function fetchDocumentCount(keyword) {
    const total = await fetchBlogTotal(keyword);
    return total !== null && isTotalCapped(total) ? null : total;
}

/**
 * 지금까지 쌓인 글과 **최근 7일에 새로 올라온 글**(2026-12-24). 조회는 똑같이 한 번이다.
 * 새로 뜬 소재는 전체 글 수로는 빈자리가 안 보인다 — 옛 글이 섞이기 때문이다.
 * week 는 100 에서 멈춘다(한 번에 100개까지만 준다). 못 재면 null.
 */
export async function fetchBlogSupply(keyword, now = Date.now()) {
    const data = await searchBlog(`query=${encodeURIComponent(keyword)}&display=100&sort=date`);
    const total = Number(data?.total);
    if (!data || !Number.isFinite(total)) return null;
    return { total, week: countSince(data, weekStart(now)) };
}

/** 최근 7일의 첫날. 글 날짜는 한국 날짜(20261224)로 온다. */
const weekStart = (now) => new Date(now + 9 * 3_600_000 - 6 * 86_400_000).toISOString().slice(0, 10).replace(/-/g, '');
const countSince = (data, since) => (data?.items || []).filter((item) => String(item.postdate || '') >= since).length;

/**
 * 이번 주 새 글이 100개를 넘는 말을 most 개까지 마저 센다(2026-12-25). 100 에서 멈추면 한 달에 11만 번
 * 찾고 새 글이 105개뿐인 말도 꽉 찬 말과 함께 버려진다. 최신순 쪽을 반씩 좁혀 두세 번만 묻는다.
 * most 를 돌려주면 "그 이상"이라는 뜻이다. 한 번이라도 답을 못 받으면 null.
 */
export async function fetchBusyWeek(keyword, { now = Date.now(), most = 500 } = {}) {
    const since = weekStart(now);
    let low = 1, high = most / 100 - 1, last = null;
    while (low <= high) {
        const page = Math.floor((low + high) / 2);
        const data = await searchBlog(`query=${encodeURIComponent(keyword)}&display=100&sort=date&start=${page * 100 + 1}`);
        if (!data) return null;
        const count = countSince(data, since);
        if (count === 100) { low = page + 1; continue; }
        last = page * 100 + count;
        if (count > 0) return last;
        high = page - 1;
    }
    return last ?? most;
}

/**
 * 네이버 자동완성 — 사람들이 실제로 치는 말만 돌아온다.
 *
 * 이 프로젝트에서 자동완성은 '검증'이 아니라 '공급원'이다. 영상 제목은
 * 문장이라 검색어가 아니지만, 제목에서 뽑은 덩어리를 자동완성에 물으면
 * 그 덩어리로 시작하는 **실제 검색어**가 나온다.
 */
export async function fetchAutocomplete(query) {
    const url = `https://ac.search.naver.com/nx/ac?q=${encodeURIComponent(query)}`
        + '&con=0&frm=nv&ans=2&r_format=json&r_enc=UTF-8&r_unicode=0&t_koreng=1&run=2&rev=4&q_enc=UTF-8&st=100';
    try {
        const response = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0', Referer: 'https://search.naver.com/' } });
        if (!response.ok) return [];
        const data = await response.json();
        return ((data.items && data.items[0]) || []).map((row) => String(row[0] || '').trim()).filter(Boolean);
    } catch {
        return [];
    }
}
