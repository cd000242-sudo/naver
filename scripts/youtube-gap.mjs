/**
 * 유튜브에서 뜨는 것 → 네이버에서 지금 쓸 만한 글감.
 *
 * 영상 목록이 아니라 **글감**을 준다(사장님 판정 2026-08-20 "유튜브는 별로 실용적이지 않은 것 같은데"):
 *   ① 우리 떡상 보드와 유튜브 인기 차트에서 한국어 영상을 가져온다
 *   ② 제목의 덩어리를 네이버 자동완성에 물어 **실제 검색어**를 얻는다(제목은 문장이라 그대로는 검색어가 아니다)
 *   ③ 검색량을 재고, 글로 쓸 만한 말만 남긴다(채널 이름 · 재방송 시간 · 게임 은어 · 정치는 뺀다)
 *   ④ 쌓인 글과 최근 7일 새 글을 재서 "찾는 사람은 많은데 새 글이 적은" 순서로 세운다
 *
 * 내보내는 것은 둘이다. picks = 사이트 화면. rows = 이미 깔린 앱이 읽는 예전 목록(검색량 > 전체 글 수).
 * 모든 숫자는 실측이다. 못 재면 그 행을 버리고, 거의 못 잰 회차는 직전 목록을 그대로 둔다(2026-12-24).
 */
import { writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isUsefulYoutubeLead, isRelevantYoutubeTopic, isWritableYoutubeTopic } from '../spa/src/lib/youtubeTopicQuality.mjs';
import { fetchAutocomplete, fetchBlogSupply, fetchBusyWeek, fetchVolumeDetails, missingNaverCredentials, sleep } from './lib/naver-measure.mjs';
import { openMeasureCache } from './lib/measure-cache.mjs';
import { chooseGapRows, choosePicks, compact, leadsOfTitle, liftSupply, PICK_RULE, publishDecision, suggestionsFor, usableVideos, WORTH_COUNTING } from './lib/youtube-gap-pick.mjs';
import { openDocumentCounter } from './lib/document-counter.mjs';
import { searchLimitsApply } from './lib/naver-search-limits.mjs';
import { supplyAfterLimits, TOTALS_A_DAY } from './lib/youtube-supply-after-limits.mjs';
import { boardVideos, popularVideos, shortFormOf } from './lib/youtube-gap-sources.mjs';
import { probeShoppingClicks } from './shopping-insight.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'spa/public/data/youtube-gap.json');
const CACHE = join(ROOT, '.cache/naver-measures.json');
const HOUR = 3_600_000;
const env = (name, fallback = '') => String(process.env[name] || fallback).trim();

const MIN_VOLUME = Number(env('YTGAP_MIN_VOLUME', 100));
const MAX_DOCS = Number(env('YTGAP_MAX_DOCS', 5000));
const MIN_RATIO = Number(env('YTGAP_MIN_RATIO', 1));
const MAX_ROWS = Number(env('YTGAP_MAX_ROWS', 150));
const MAX_PER_VIDEO = Number(env('YTGAP_MAX_PER_VIDEO', 3));
const MAX_VIDEOS = Number(env('YTGAP_MAX_VIDEOS', 420));
/** 한 회차에 새로 묻는 글 수 조회. 하루 25,000회를 여러 수집기가 나눠 쓴다 — 나머지는 다음 회차가 이어서 잰다. */
const MAX_LOOKUPS = Number(env('YTGAP_MAX_LOOKUPS', 150));
const SUPPLY_AGE = 8 * HOUR;
const SHOPPING_AGE = 60 * HOUR;
/*
 * 시간 상한(2026-08-22). 이 수집기가 25분 예산을 다 먹고 job 이 취소되면서, 이미 끝난 지식인·황금보드
 * 수집물까지 커밋되지 못했다. 단계마다 마감을 두고, 몇 개를 못 봤는지는 반드시 로그에 남긴다.
 */
const BUDGET_MS = Number(env('YTGAP_BUDGET_MS', 8 * 60_000));
const STARTED_AT = Date.now();
const past = (share) => Date.now() - STARTED_AT > BUDGET_MS * share;
const log = (message) => console.log(message);

/** 같은 일을 여러 줄로 나눠 한다. stop 이 참이 되면 남은 것은 두고 몇 개인지 돌려준다. */
async function inLanes(items, lanes, stop, work) {
    let cursor = 0;
    let skipped = 0;
    const lane = async () => {
        while (cursor < items.length) {
            const item = items[cursor++];
            if (stop()) { skipped += 1; continue; }
            await work(item);
        }
    };
    await Promise.all(Array.from({ length: lanes }, lane));
    return skipped;
}

function readPrevious() {
    try {
        const saved = JSON.parse(readFileSync(OUT, 'utf8'));
        return { rows: saved.rows || [], picks: saved.picks || [] };
    } catch { return { rows: [], picks: [] }; }
}

/*
 * 글감 주제 — 유튜브 카테고리와 별개의 축(사장님 지시 2026-08-21). 판정 근거 낱말만 쓰고, 없으면 안 붙인다.
 * AI 는 두 글자라 부분일치가 오탐을 만든다 — 키워드 자체에서 낱말 경계로만 판정한다.
 */
const POLICY_TERMS = ['지원금', '보조금', '환급', '정책', '복지', '수당', '연금', '바우처', '소비쿠폰', '민생회복', '신청방법', '신청기간', '지급일', '근로장려금', '청년도약', '내일배움', '육아휴직'];
const AI_RE = /(^|[^a-z0-9])(ai|챗gpt|gpt|인공지능|클로드|제미나이|gemini|미드저니|딥페이크|생성형|오픈ai|openai|코파일럿)([^a-z0-9]|$)/;

/** 쇼핑각은 사는 사람 쪽에서 본다(2026-08-23): 쇼핑인사이트 실측, 못 물어봤으면 광고 경쟁도. */
function topicsOf(keyword, expansions, compIdx, shoppingHit) {
    const words = [keyword, ...expansions].join(' ').toLowerCase();
    return [
        POLICY_TERMS.some((term) => words.includes(term)) && 'policy',
        AI_RE.test(keyword.toLowerCase()) && 'ai',
        (shoppingHit || (shoppingHit === undefined && compIdx === '높음')) && 'shopping',
    ].filter(Boolean);
}

/** ② 제목 → 자동완성 → 실제 검색어. 키워드마다 그것을 만들어 낸 영상(제일 먼저 만난 것)을 붙인다. */
async function searchWordsOf(videos) {
    const source = new Map();
    // 약속을 담아 둔다 — 값을 담으면 여러 줄이 동시에 같은 말을 물어본다.
    const asked = new Map();
    const ask = (lead) => {
        if (!asked.has(lead)) asked.set(lead, fetchAutocomplete(lead).then(async (found) => { await sleep(90); return suggestionsFor(lead, found); }));
        return asked.get(lead);
    };
    // 자동완성은 남의 서버다 — 줄을 4개까지만 쓴다.
    const skipped = await inLanes(videos, 4, () => past(0.45), async (video) => {
        const leads = leadsOfTitle(video.title).filter(isUsefulYoutubeLead).slice(0, 8);
        for (const lead of leads) {
            for (const keyword of (await ask(lead)).filter((word) => isRelevantYoutubeTopic(word, video.title)).slice(0, 6)) {
                if (!source.has(keyword)) source.set(keyword, video);
            }
        }
    });
    if (skipped > 0) log(`!! 검색어 확장 단계 상한 — 영상 ${videos.length}편 중 ${skipped}편은 못 봤습니다`);
    return source;
}

/** ③ 검색량 — 검색광고 API 는 한 번에 5개. */
async function volumesOf(keywords) {
    const volumes = new Map();
    for (let index = 0; index < keywords.length; index += 5) {
        if (past(0.75)) { log(`!! 검색량 단계 상한 — 검색어 ${keywords.length}개 중 ${index}개까지만 쟀습니다`); break; }
        for (const [name, detail] of await fetchVolumeDetails(keywords.slice(index, index + 5))) volumes.set(name, detail);
        await sleep(220);
    }
    return volumes;
}

/** 쌓인 글과 이번 주 새 글. week null 은 "많아서 다 세지 않았다", 통째로 null 은 답을 못 받은 것이다. */
async function countPosts(word, volume) {
    const { total, week } = await fetchBlogSupply(word) || {};
    if (total === undefined) return null;
    if (week < 100) return { total, week };
    if (volume < WORTH_COUNTING) return { total, week: null };
    const most = PICK_RULE.maxWeekPosts;
    const exact = await fetchBusyWeek(word, { most });
    return exact === null ? null : { total, week: exact < most ? exact : null };
}

/** ④ 글 수. 몇 시간 안에 잰 것은 다시 묻지 않는다. 연달아 답이 없으면 하루 한도가 끝난 것이라 멈춘다. */
async function supplyOf(volumes, cache) {
    const words = [...volumes.keys()];
    // 2027-01-25 부터 최신순과 200 넘는 수가 없어진다. 이번 주 새 글은 네이버 블로그 탭을 한 쪽 열어 센다.
    if (searchLimitsApply()) {
        const counter = await openDocumentCounter({ cache, name: 'youtube', share: TOTALS_A_DAY });
        const supply = await supplyAfterLimits(words, { cache, counter, stop: () => past(0.95) });
        log(`글 수: 필요한 ${words.length}개 중 아는 것 ${supply.found.size} · 이번에 연 쪽 ${supply.asked} · 읽은 쪽 ${supply.answered}`);
        return supply;
    }
    const found = new Map();
    let asked = 0, answered = 0, silent = 0;
    const known = (word) => cache.get(`supply:${compact(word)}`, SUPPLY_AGE);
    // week 100 은 100 에서 멈춘 예전 값이라 다시 센다.
    for (const word of words) { const value = known(word); if (value && value.week !== 100) found.set(word, value); }
    const fresh = words.filter((word) => !found.has(word)).slice(0, MAX_LOOKUPS);
    await inLanes(fresh, 4, () => past(0.95) || silent >= 8, async (word) => {
        asked += 1;
        const value = await countPosts(word, volumes.get(word));
        await sleep(140);
        if (!value) { silent += 1; return; }
        silent = 0; answered += 1;
        found.set(word, value);
        cache.set(`supply:${compact(word)}`, value);
    });
    log(`글 수: 필요한 ${words.length}개 중 기억해 둔 것 ${found.size - answered} · 새로 물은 것 ${asked} · 답 ${answered}`);
    return { found, asked, answered };
}

/** 살아남은 행에만 이어지는 검색어와 쇼핑 여부를 붙인다 — 떨어질 것에 호출을 쓰지 않는다. */
async function finish(rows, cache) {
    await inLanes(rows, 4, () => false, async (row) => {
        row.expansions = suggestionsFor(row.keyword, await fetchAutocomplete(row.keyword))
            .filter((word) => word !== row.keyword && isRelevantYoutubeTopic(word, row.video.title)).slice(0, 6);
        const key = `shopping:${compact(row.keyword)}`;
        let bought = cache.get(key, SHOPPING_AGE);
        if (bought === undefined && !past(0.98)) {
            const hit = await probeShoppingClicks(row.keyword, env('NAVER_APIHUB_KEY_ID'), env('NAVER_APIHUB_KEY'));
            if (hit !== undefined) { bought = Boolean(hit); cache.set(key, bought); }
        }
        row.topics = topicsOf(row.keyword, row.expansions, row.compIdx, bought);
        if (!row.video.form) row.video = { ...row.video, form: await shortFormOf(row.video.videoId) };
        await sleep(90);
    });
}

async function main() {
    const missing = missingNaverCredentials();
    if (missing.length > 0) return log(`네이버 자격증명 없음(${missing.join(', ')}) — 건너뜁니다(기존 파일 유지).`);
    const now = Date.now();
    const cache = openMeasureCache(CACHE);
    const previous = readPrevious();

    const board = await boardVideos(now), chart = await popularVideos(env('YOUTUBE_API_KEY'));
    const videos = usableVideos([...board, ...chart], now, MAX_VIDEOS);
    log(`영상: 떡상 보드 ${board.length} · 인기 차트 ${chart.length} → 쓸 만한 ${videos.length}편`);
    if (videos.length === 0) return log('영상을 하나도 못 가져왔습니다 — 기존 파일 유지');

    const source = await searchWordsOf(videos);
    const volumes = await volumesOf([...source.keys()]);
    const words = [...source.keys()]
        .map((keyword) => ({ keyword, video: source.get(keyword), detail: volumes.get(compact(keyword)) }))
        .filter(({ detail }) => detail && detail.volume >= MIN_VOLUME)
        // 게임 말은 이어지는 검색어까지 봐야 알 수 있어 여기서는 두고, 마지막에 가린다.
        .filter(({ keyword, video }) => isWritableYoutubeTopic(keyword, { ...video, categoryId: '' }))
        .sort((a, b) => b.detail.volume - a.detail.volume);
    log(`검색어 ${source.size}개 → 검색량 ${MIN_VOLUME}+ 이고 글로 쓸 만한 것 ${words.length}개`);
    log(`  앞쪽: ${words.slice(0, 40).map(({ keyword, detail }) => `${keyword} ${detail.volume}`).join(' · ')}`);

    const supply = await supplyOf(new Map(words.map(({ keyword, detail }) => [keyword, detail.volume])), cache);
    const counted = words.filter(({ keyword }) => supply.found.has(keyword)).map(({ keyword, video, detail }) => {
        const { total, week, about, at, many } = supply.found.get(keyword);
        return { keyword, expansions: [], searchVolume: detail.volume, compIdx: detail.compIdx || '', topics: [],
            documentCount: total, weekPosts: week, ...(about ? { weekAbout: true } : {}), ...(at ? { docsAt: at } : {}), ...(many ? { manyPosts: true } : {}), ratio: 0, video };
    });
    const measured = liftSupply(counted)
        .map((row) => ({ ...row, ratio: row.documentCount === null ? null : Math.round((row.searchVolume / Math.max(1, row.documentCount)) * 10) / 10 }));
    // 게임 말은 이어지는 검색어를 받아야 가릴 수 있다. 여기서는 있다고 치고 뽑고, 받은 뒤(finish) 다시 고른다.
    const likely = choosePicks(measured.map((row) => ({ ...row, expansions: [`${row.keyword} 공략`] })), { now }).map((row) => row.keyword);
    const gap = chooseGapRows(measured, { maxDocs: MAX_DOCS, minRatio: MIN_RATIO, perVideo: MAX_PER_VIDEO, limit: MAX_ROWS });
    const kept = measured.filter((row) => likely.includes(row.keyword) || gap.includes(row));
    await finish(kept, cache);
    const picks = choosePicks(kept, { now, previous: previous.picks });
    log(`기억해 둔 값 ${cache.save()}개 저장`);

    const decision = publishDecision({ picks, previousPicks: previous.picks.length, asked: supply.asked, answered: supply.answered });
    if (!decision.publish) return log(`!! ${decision.why} — 직전 목록을 그대로 둡니다`);

    const rows = chooseGapRows(kept, { maxDocs: MAX_DOCS, minRatio: MIN_RATIO, perVideo: MAX_PER_VIDEO, limit: MAX_ROWS });
    mkdirSync(dirname(OUT), { recursive: true });
    writeFileSync(OUT, JSON.stringify({
        collectedAt: new Date(now).toISOString(),
        gate: { minVolume: MIN_VOLUME, maxDocs: MAX_DOCS, minRatio: MIN_RATIO },
        videoCount: videos.length,
        candidateCount: source.size,
        picks,
        // 앱 화면이 비지 않게, 이번에 예전 기준을 넘은 말이 없으면 직전 것을 둔다.
        rows: rows.length > 0 ? rows : previous.rows,
    }, null, 1), 'utf8');
    log(`글감 ${picks.length}건 · 앱 목록 ${rows.length}건 발행`);
    picks.slice(0, 10).forEach((row) => log(`  · ${row.keyword} — 검색 ${row.searchVolume} / 이번 주 새 글 ${row.weekPosts} / 쌓인 글 ${row.documentCount ?? (row.manyPosts ? '200 이상' : '모름')}`));
}

main().catch((error) => {
    console.error('유튜브 글감 수집 실패:', error);
    process.exitCode = 0; // 크론의 다른 단계를 막지 않는다
});
