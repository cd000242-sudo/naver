/** Where the videos come from: our own rising board first (fields are already sorted there), then YouTube's popular chart. */
import { sleep } from './naver-measure.mjs';

const BOARD_URL = 'https://leaderspro.kr/data/youtube-rising.json';
const BOARD_MAX_AGE = 24 * 3_600_000;
/** 사람들이 만든 이야기나 외국 집 영상은 네이버에서 찾는 말로 이어지지 않는다. */
const SKIP_GENRES = new Set(['web-drama', 'prank', 'house-world']);
/*
 * 카테고리 — 블로그 글감이 나오는 것만. 음악은 글로벌 뮤비라 재료가 안 된다.
 * 유튜브 호출은 카테고리당 1단위라 11개를 다 불러도 하루 10,000 중 11단위다.
 */
const CATEGORIES = ['24', '25', '22', '26', '1', '17', '20', '28', '23', '19', '15'];

export async function boardVideos(now) {
  try {
    const response = await fetch(BOARD_URL, { signal: AbortSignal.timeout(30_000) });
    if (!response.ok) return [];
    const board = await response.json();
    if (now - Date.parse(board.builtAt) > BOARD_MAX_AGE) return [];
    return [...(board.items || []), ...(board.more || [])]
      .filter((item) => item.videoId && !SKIP_GENRES.has(item.genre))
      .map(({ videoId, title, channel, publishedAt, thumbnail, viewCount, categoryId, form, genre }) => ({
        videoId, title: String(title || ''), channel: String(channel || ''), publishedAt, thumbnail: thumbnail || '',
        viewCount: Number(viewCount) || null, categoryId: String(categoryId || ''), form: form === 'short' ? 'short' : 'long', genre: genre || '',
      }));
  } catch { return []; }
}

async function popularIn(categoryId, key) {
  const url = 'https://www.googleapis.com/youtube/v3/videos'
    + `?part=snippet,statistics&chart=mostPopular&regionCode=KR&maxResults=50&key=${key}&videoCategoryId=${categoryId}`;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    const data = await response.json();
    // 한국 급상승에 없는 카테고리는 404 를 준다 — 빈 배열로 넘긴다.
    if (!response.ok || !Array.isArray(data.items)) return [];
    return data.items.map((item) => ({
      videoId: item.id, title: String(item.snippet?.title || ''), channel: String(item.snippet?.channelTitle || ''),
      publishedAt: String(item.snippet?.publishedAt || ''), thumbnail: item.snippet?.thumbnails?.medium?.url || '',
      viewCount: Number(item.statistics?.viewCount) || null, categoryId, form: '', genre: '',
    }));
  } catch { return []; }
}

export async function popularVideos(key) {
  if (!key) return [];
  const found = [];
  for (const categoryId of CATEGORIES) { found.push(...await popularIn(categoryId, key)); await sleep(120); }
  return found;
}

/**
 * 숏폼인지 확인한다. 재생시간으로는 못 가린다 — 예고편·뮤비가 1~3분이라 짧지만 숏폼이 아니다(실측).
 * 유튜브가 /shorts/ 주소를 200 으로 받아 주는지가 유일하게 확실한 신호다. 못 재면 빈 값으로 둔다.
 */
export async function shortFormOf(videoId) {
  try {
    const response = await fetch(`https://www.youtube.com/shorts/${videoId}`, { method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(10_000) });
    return response.status === 200 ? 'short' : 'long';
  } catch { return ''; }
}
