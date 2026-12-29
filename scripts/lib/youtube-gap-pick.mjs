/** Pure rules of the YouTube board: titles to search words, which words have room, what is published. No network, no files. */
import { isUsefulYoutubeTopic, isWritableYoutubeTopic, subjectOf } from '../../spa/src/lib/youtubeTopicQuality.mjs';

const DAY = 86_400_000;
export const compact = (value) => String(value || '').replace(/\s+/g, '');

/*
 * 제목 맨 앞이 흔한 부사면 자동완성이 엉뚱한 데로 샌다 — "과연" 을 물으면
 * "과연한우" 가 온다(실측). 사람 이름·작품명이 아닌 게 확실한 것만 막는다.
 */
const STOP_LEADS = new Set([
  '과연', '진짜', '결국', '이제', '오늘', '드디어', '충격', '단독', '속보', '긴급', '이거', '그냥', '우리', '여기', '이런', '갑자기', '사실',
  '방금', '역대급', '레전드', '실화', 'full', 'live', 'mv', 'official', 'shorts', 'sub', 'eng', 'ep', 'en',
]);

/** 제목을 구분자로 잘라 '검색될 법한 덩어리'를 만든다. 판단은 자동완성이 한다. */
export function chunksOf(title) {
  return String(title)
    .replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, ' ')
    .split(/[|ㅣ｜/[\]()《》〈〉＜＞<>「」『』'"“”‘’•·,!?~\-–—_:;#]+/)
    .map((chunk) => chunk.replace(/\s+/g, ' ').trim())
    .filter((chunk) => chunk.length >= 2);
}

/** 덩어리의 앞 1~3 어절 — 개체 이름은 거의 앞에 온다. */
export function leadsOf(chunk) {
  const words = chunk.split(' ');
  return Array.from({ length: Math.min(3, words.length) }, (_, index) => words.slice(0, index + 1).join(' '))
    .filter((lead) => lead.length >= 2 && lead.length <= 20 && !STOP_LEADS.has(lead.toLowerCase()));
}

/** 괄호 속 작품 이름 — 〈인디안 인형처럼〉 은 통째로 하나의 이름이다. */
const WORK_NAME = /[＜〈《「『<]\s*([^＜＞〈〉《》「」『』<>]{2,20}?)\s*[＞〉》」』>]/g;

/**
 * 제목 하나에서 자동완성에 물어볼 말. 작품 이름은 쪼개지 않고 통째로만 묻는다 —
 * "인디안" 만 떼어 물으면 노래가 아니라 옷 상표 "인디안 패딩" 이 온다(실측 2026-12-25).
 */
export function leadsOfTitle(title) {
  const works = [...String(title).matchAll(WORK_NAME)].map((match) => match[1].replace(/\s+/g, ' '));
  return [...new Set([...works, ...chunksOf(String(title).replace(WORK_NAME, ' | ')).flatMap(leadsOf)])];
}

/**
 * 짧은 말로 찾은 글 수는, 그 말이 든 긴 말로 찾은 글 수보다 적을 수 없다. 그런데 네이버는
 * "혼마니" 에 6개, "혼마니 아리가또네" 에 459개를 준다(실측 2026-12-25). 적게 나온 쪽을 끌어올린다.
 * weekPosts null 은 많아서 다 세지 않은 말이다 — 그 말이 든 짧은 말도 몇 개인지 말할 수 없다.
 * documentCount null 은 2027-01-25 뒤의 "200개 이상"이다. 아는 수가 200 을 넘을 때만 그 수를 쓴다.
 */
function mostOf(counts) {
  const known = Math.max(...counts.filter((count) => count !== null));
  return counts.includes(null) && known < 200 ? null : known;
}

export function liftSupply(rows) {
  const words = rows.map((row) => new Set(row.keyword.split(/\s+/)));
  return rows.map((row, index) => {
    const wider = rows.filter((_, other) => [...words[index]].every((word) => words[other].has(word)));
    const unknown = wider.some((item) => item.weekPosts === null);
    return { ...row, documentCount: mostOf(wider.map((item) => item.documentCount)), weekPosts: unknown ? null : Math.max(...wider.map((item) => item.weekPosts)) };
  });
}

/**
 * 자동완성 결과 중 후보로 **시작하는** 것만 취한다. 경계까지 본다 — "도파" 로 물으면
 * "도파민 뜻" 이 오는데 이건 다른 말이다(실측).
 */
export function suggestionsFor(lead, suggestions) {
  const head = lead.toLowerCase();
  return suggestions.filter((suggestion) => {
    const text = suggestion.toLowerCase();
    return isUsefulYoutubeTopic(suggestion) && text.startsWith(head) && ['', ' '].includes(text.charAt(head.length));
  });
}

/** 지어낸 이야기를 다룬 영상 — 제목의 말이 실제 사건이나 물건이 아니다. */
const FICTION = /사연\s*드라마|#사연|숏\s*드라마|스케치\s*코미디|웹드라마/;

/** 볼 만한 영상부터 — 한국어 제목, 2주 안에 올라온 것, 한 시간에 많이 보는 순. */
export function usableVideos(videos, now, limit) {
  const pace = (video) => (video.viewCount || 0) / Math.max(6, (now - Date.parse(video.publishedAt)) / 3_600_000);
  const seen = new Set();
  return videos
    .filter((video) => /[가-힣]{2}/.test(video.title) && !FICTION.test(video.title) && now - Date.parse(video.publishedAt) <= 14 * DAY)
    .filter((video) => !seen.has(video.videoId) && seen.add(video.videoId))
    .sort((a, b) => pace(b) - pace(a))
    .slice(0, limit);
}

/** 새 글 한 편에 찾는 사람이 몇인가. 한 달 검색량을, 이번 주 속도로 한 달 동안 올라올 글 수로 나눈다. */
export function readersPerPost({ searchVolume, weekPosts }) {
  return Math.round(searchVolume / Math.max(1, (weekPosts * 30) / 7));
}

/** 이번 주에 500개 넘게 올라온 말은 붐비는 말이다. 그 아래는 찾는 사람 수로 견준다. */
export const PICK_RULE = Object.freeze({ minVolume: 500, maxWeekPosts: 500, minReaders: 30, perVideo: 2, perSubject: 2, limit: 60 });

/** 새 글이 100개를 넘을 때, 이만큼은 찾아야 새 글 한 편에 돌아가는 사람이 기준을 넘는다. 그 아래 말은 마저 세지 않는다. */
export const WORTH_COUNTING = Math.ceil((PICK_RULE.minReaders * 100 * 30) / 7);

/** 오늘 쓸 만한 것 — 찾는 사람은 많은데 이번 주에 올라온 새 글이 적은 순서. 며칠 안 된 영상에 무게를 둔다. */
export function choosePicks(rows, { now, previous = [], rule = PICK_RULE }) {
  const since = new Map(previous.map((row) => [compact(row.keyword), row.since]).filter(([, at]) => at));
  const weight = (row) => {
    const days = (now - Date.parse(row.video.publishedAt)) / DAY;
    return row.readers * (days <= 3 ? 1.5 : days <= 7 ? 1 : 0.6);
  };
  const video = new Map(), subject = new Map();
  const take = (map, key, most) => { const used = map.get(key) || 0; if (used >= most) return false; map.set(key, used + 1); return true; };
  return rows
    .filter((row) => Number.isFinite(row.weekPosts) && row.searchVolume >= rule.minVolume && row.weekPosts < rule.maxWeekPosts)
    .filter((row) => isWritableYoutubeTopic(row.keyword, row.video, row.expansions))
    .map((row) => ({ ...row, readers: readersPerPost(row) }))
    .filter((row) => row.readers >= rule.minReaders)
    .sort((a, b) => weight(b) - weight(a))
    .filter((row) => (video.get(row.video.videoId) || 0) < rule.perVideo && take(subject, subjectOf(row.keyword), rule.perSubject) && take(video, row.video.videoId, rule.perVideo))
    .slice(0, rule.limit)
    .map((row) => ({ ...row, since: since.get(compact(row.keyword)) || new Date(now).toISOString() }));
}

/** 앱이 읽는 예전 목록 — 검색량이 전체 글 수보다 많은 말. 자리가 넓은 순, 영상 하나에 셋까지. */
export function chooseGapRows(rows, { maxDocs, minRatio, perVideo, limit }) {
  const used = new Map();
  return rows
    .filter((row) => Number.isFinite(row.documentCount) && row.documentCount <= maxDocs && row.ratio >= minRatio)
    .sort((a, b) => b.ratio - a.ratio)
    .filter((row) => { const count = used.get(row.video.videoId) || 0; used.set(row.video.videoId, count + 1); return count < perVideo; })
    .slice(0, limit);
}

/**
 * 새 목록을 내보낼지. 글 수를 못 잰 회차(하루 조회 한도)의 빈 목록으로 멀쩡한 목록을 덮지 않는다.
 * 예전에는 "못 쟀다"를 "빈자리가 없다"로 적어 저녁마다 화면이 비었다(2026-12-24).
 */
export function publishDecision({ picks, previousPicks, asked, answered }) {
  if (picks.length === 0) return { publish: false, why: answered === 0 && asked > 0 ? '글 수를 하나도 못 쟀다' : '고른 것이 없다' };
  if (asked > 0 && answered < asked / 2 && picks.length < previousPicks / 2) return { publish: false, why: `글 수를 ${asked}개 중 ${answered}개만 쟀다` };
  return { publish: true, why: '' };
}
