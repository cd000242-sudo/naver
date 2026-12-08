/**
 * Genre table and limits for the per-genre search of the "떡상 영상 보드" (2026-11-10; rows reworked 2026-11-27 toward
 * entertainment / issue / funny / drama / movie videos that are longer than a Short; 2026-11-28: movie and comedy search
 * by Korean text instead of a category number, two long rows added, everything a search found is kept, board 1,000;
 * 2026-11-29: re-edit and news rows dropped, web drama / web entertainment rows added = 9 rows; originals come from the channel table;
 * 2026-12-08: the house row searches the house words people watch instead of one interior phrase, and a world house row is added = 10 rows;
 * 2026-12-09: after the first real round the house row leaves 한옥마을 clips out and the world row drops hometour).
 * One data list: add, rename or drop a genre here only — the search, the board header (genres, genresKey) and the
 * per-genre cap all read this table.
 *
 * A row says how it searches: { id, name, q?, categoryId?, duration }. `q` is the search text, `categoryId` the video
 * category (videoCategoryId), `duration` is 'short' (under 4 min) | 'medium' (4-20 min) | 'long' (over 20 min) and
 * defaults to 'short'. A row needs q or categoryId or both. The table is validated once, when this module loads.
 *
 * Quota (YouTube Data API, 10,000 units/day shared with other features): search.list costs 100 units, so one genre
 * search = 10 genres x 100 = 1,000. The original-channel table (youtube-rising-channels.mjs) is collected in the same round:
 * playlistItems.list is 1 unit a channel and the newest 50 uploads of a channel are one videos.list call, so
 * 71 channels x 2 = 142. One round = 1,142 units. A round runs at most once per SEARCH_REFRESH_MS (6 h) = at most 4 a day =
 * 4,568 units. videos.list costs 1 unit per call (50 ids): a rebuild is 14 chart calls + at most 10 search-id calls
 * (10 genres x 50 ids = 500 ids) + at most 15 channel-id calls (71 channels x 10 videos = 710 ids) = 39 units, and a
 * rebuild needs a previous board older than 25 minutes (<= 57 a day) -> at most 2,223 units.
 * Worst case 6,791 units/day (4,568 + 2,223); a normal day with a handful of deploys is ~4,800.
 * A changed table (genresKey) searches at once: one extra round, +1,142 units on the day of the change, so that
 * day's worst case is 7,933 — under 8,000, and it leaves about 2,067 units for the other features.
 */
import { createHash } from 'node:crypto';

export const DEFAULT_DURATION = 'short';
const DURATIONS = Object.freeze(['short', 'medium', 'long']);
const FIELDS = new Set(['id', 'name', 'q', 'categoryId', 'duration']);
const ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const isText = (value) => typeof value === 'string' && value.trim() !== '';

/** The first thing wrong with one table row (`seen` = ids of the rows before it), or '' when the row is fine. */
function problemOf(row, seen) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return 'must be an object';
  const unknown = Object.keys(row).find((key) => !FIELDS.has(key));
  if (unknown) return `unknown field "${unknown}"`;
  if (typeof row.id !== 'string' || !ID_PATTERN.test(row.id)) return 'id must be lowercase letters, digits and hyphens';
  if (seen.has(row.id)) return 'duplicate id';
  if (!isText(row.name)) return 'name must be a non-empty string';
  if (row.q !== undefined && !isText(row.q)) return 'q must be a non-empty string';
  if (row.categoryId !== undefined && !(typeof row.categoryId === 'string' && /^\d{1,3}$/.test(row.categoryId))) return 'categoryId must be digits in a string';
  if (row.q === undefined && row.categoryId === undefined) return 'needs q or categoryId';
  if (row.duration !== undefined && !DURATIONS.includes(row.duration)) return `duration must be one of ${DURATIONS.join(', ')}`;
  return '';
}

/** Table → new frozen rows with `duration` filled in; throws a clear error naming the first broken row. Input is untouched. */
export function normalizeGenres(rows) {
  if (!Array.isArray(rows) || rows.length === 0) throw new Error('youtube-rising genres: the table must be a non-empty array');
  const seen = new Set();
  return rows.map((row, index) => {
    const problem = problemOf(row, seen);
    if (problem) throw new Error(`youtube-rising genres: row ${index} ("${String(row?.id ?? '').slice(0, 40)}"): ${problem}`);
    seen.add(row.id);
    return Object.freeze({
      id: row.id,
      name: row.name,
      ...(row.q !== undefined ? { q: row.q } : {}),
      ...(row.categoryId !== undefined ? { categoryId: row.categoryId } : {}),
      duration: row.duration ?? DEFAULT_DURATION,
    });
  });
}

/* 2026-11-29: rows that searched for re-edits and news are gone (드라마 몰아보기, 영화 리뷰 / 결말포함, 이슈 정리, 사건 사고,
   연예 이슈, 웃긴 영상 모음, 사연 썰); web drama and web entertainment rows are in. */
export const GENRES = Object.freeze(normalizeGenres([
  { id: 'ent', name: '연예·예능', categoryId: '24', duration: 'medium' },
  { id: 'ent-long', name: '연예·예능 긴 영상', categoryId: '24', duration: 'long' },
  { id: 'variety', name: '예능 레전드', q: '예능 레전드', duration: 'medium' },
  { id: 'web-ent', name: '웹예능', q: '웹예능', duration: 'medium' },
  { id: 'drama', name: '드라마', q: '드라마', duration: 'medium' },
  { id: 'web-drama', name: '웹드라마', q: '웹드라마', duration: 'medium' },
  { id: 'comedy', name: '개그·코미디', q: '개그 코미디', duration: 'medium' },
  { id: 'prank', name: '몰래카메라', q: '몰래카메라', duration: 'medium' },
  /* Another screen of the app (LDB 3D 건축 쇼츠 [소재 추천]) takes its house topics from these two rows, by the word in the title. 2026-12-08 (owner: "만들면 반응 오는
     초특급 소재"): the old phrase '집 인테리어 #shorts' found 50 shorts of which 8 were gaining views (fastest 945 an hour, half under 1,400 views in all), so the row
     now asks for any of the house words (q takes `|` as OR, search.list) and a second row asks the same of the world's house shorts. The ids stay `house*`.
     2026-12-09, read from the first round on the live board (house: median 36,517 views, fastest 3,835 an hour; world: median 626,420): 4 of the 50 house shorts
     were 전주 한옥마을 trips and shows, so that word is excluded (q takes `-` as NOT); `hometour` brought vlog and song clips, so the world row drops it. */
  { id: 'house', name: '집·건축', q: '전원주택|단독주택|집짓기|협소주택|한옥|타이니하우스|집인테리어|셀프인테리어 -한옥마을', duration: 'short' },
  { id: 'house-world', name: '해외 집·건축', q: 'tinyhouse|housetour|architecture|dreamhouse', duration: 'short' },
]));

/** The house rows: read by another screen as they are found, so the re-edit / news filter leaves them alone (youtube-rising-rework.mjs). */
export const HOUSE_GENRE_IDS = Object.freeze(GENRES.filter((genre) => genre.id === 'house' || genre.id.startsWith('house-')).map((genre) => genre.id));

/** Short stable fingerprint of what the table searches (ids + q + categoryId + duration, in order; not the shown name). */
export function genresKeyOf(genres) {
  const rows = genres.map((genre) => [genre.id, genre.q ?? null, genre.categoryId ?? null, genre.duration ?? DEFAULT_DURATION]);
  return createHash('sha256').update(JSON.stringify(rows)).digest('hex').slice(0, 12);
}
/** Written into the board header; a previous board with another (or no) key is searched again at once. */
export const GENRES_KEY = genresKeyOf(GENRES);

/** A search round is repeated only when the previous one is at least this old (quota). */
export const SEARCH_REFRESH_MS = 6 * 60 * 60_000;
/** Each search asks for videos published within this window. */
export const SEARCH_WINDOW_MS = 7 * 24 * 60 * 60_000;
/** Search ids are carried over (re-fetched for fresh numbers) only while their search is younger than this. */
export const SEARCH_CARRY_MAX_MS = SEARCH_WINDOW_MS;
/** No genre may fill more than this many board slots. */
export const GENRE_CAP = 50;
/** The fastest this-many items of every genre stay on the board even when the popular chart alone would fill it (= GENRE_CAP: all a search found). */
export const GENRE_FLOOR = 50;
/** Board size once the search is in (chart-only callers keep MAX_ITEMS). */
export const BOARD_MAX_ITEMS = 1000;
