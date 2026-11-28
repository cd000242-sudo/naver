/**
 * Original-channel table of the "떡상 영상 보드" (2026-11-29). Pure data + validation; the collection itself is in
 * youtube-rising-channel-search.mjs.
 *
 * Why: the owner wants videos that a broadcaster or producer made itself (an entertainment show, a drama, a sketch) because
 * those can be re-cut into Shorts. Re-edits of other people's videos (summary, binge, review) and news are not wanted, and
 * a genre search finds many of them. A channel in this table is trusted as an original source, so its uploads are collected
 * directly (playlistItems.list on the channel's "uploads" playlist, 1 unit) and are not judged by title.
 *
 * Source of every number below: the channelId fields of the live board of 2026-11-28 (the 1,000 items of that day).
 * Owner's rule: originals only, no news. When you add a channel, add only a number you saw on a real board or on the
 * channel's official page - never a guessed one. A row is { id: 'UC' + 22 characters, name, genre }, genre being one of
 * the rows of the genre table (youtube-rising-genres.mjs) so the board header counts it there.
 */
import { GENRES } from './youtube-rising-genres.mjs';

/** Only uploads of this age or younger are collected. */
export const CHANNEL_WINDOW_MS = 14 * 24 * 60 * 60_000;
/** At most this many videos of one channel stay on the board (separate from GENRE_CAP). */
export const CHANNEL_CAP = 15;
/** playlistItems.list asks for this many of a channel's newest uploads (1 unit per call). */
export const UPLOADS_PAGE = 50;
/** Shortest video kept, in seconds (4 minutes); a video must also be 'long' by the board's form rule. */
export const LONGFORM_MIN_SEC = 240;

const FIELDS = new Set(['id', 'name', 'genre']);
const CHANNEL_ID = /^UC[A-Za-z0-9_-]{22}$/;

/** The first thing wrong with one table row (`seen` = ids of the rows before it), or '' when the row is fine. */
function problemOf(row, seen, genreIds) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return 'must be an object';
  const unknown = Object.keys(row).find((key) => !FIELDS.has(key));
  if (unknown) return `unknown field "${unknown}"`;
  if (typeof row.id !== 'string' || !CHANNEL_ID.test(row.id)) return 'id must be UC + 22 characters';
  if (seen.has(row.id)) return 'duplicate id';
  if (typeof row.name !== 'string' || row.name.trim() === '') return 'name must be a non-empty string';
  if (!genreIds.includes(row.genre)) return `genre must be one of ${genreIds.join(', ')}`;
  return '';
}

/** Table → new frozen rows; throws a clear error naming the first broken row. Input is untouched. */
export function normalizeChannels(rows, genreIds = GENRES.map((genre) => genre.id)) {
  if (!Array.isArray(rows) || rows.length === 0) throw new Error('youtube-rising channels: the table must be a non-empty array');
  const seen = new Set();
  return rows.map((row, index) => {
    const problem = problemOf(row, seen, genreIds);
    if (problem) throw new Error(`youtube-rising channels: row ${index} ("${String(row?.id ?? '').slice(0, 40)}"): ${problem}`);
    seen.add(row.id);
    return Object.freeze({ id: row.id, name: row.name, genre: row.genre });
  });
}

/* The first 17 rows: entertainment / comedy channels, then the two drama channels. The last 12 were added on 2026-11-29 (owner: web
   dramas, web entertainment and sketches that took off are originals too, and more broadcaster channels). Names are as the board showed them. */
export const CHANNELS = Object.freeze(normalizeChannels([
  { id: 'UCXVfodmlGhUpLREncSjuYAw', name: 'KBS COMEDY: 크큭티비', genre: 'comedy' },
  { id: 'UCzT7nHtzVqwiarTH8sqHaJA', name: '개그콘서트', genre: 'comedy' },
  { id: 'UCiwQRG2sCcfjKkgxMEdJGPg', name: '엠뚜루마뚜루 : MBC 공식 종합 채널', genre: 'variety' },
  { id: 'UCT3usBwYM36YFlJmsLY7bIA', name: '옛능: OBS 예능', genre: 'variety' },
  { id: 'UCx6jsZ02B4K3SECUrkgPyzg', name: '놀면 뭐하니?', genre: 'variety' },
  { id: 'UCK1sVuXaDvJeNwl9noN5nOA', name: 'KBS Entertain', genre: 'variety' },
  { id: 'UCWYzc_p0GgfCepIWDHGFmEg', name: '디글 :Diggle', genre: 'variety' },
  { id: 'UCRMA_Nb5VF-YoWApSVeXPVA', name: '디글 클래식 :Diggle Classic', genre: 'variety' },
  { id: 'UCaZS_XwAu1yBMNoQDD1mR7g', name: 'play 채널A', genre: 'variety' },
  { id: 'UCXIgINn0-8z51wfIOQPnbtA', name: '오은영리포트 결혼지옥', genre: 'variety' },
  { id: 'UCikSO7mSQl-lx3BJOBzqA8w', name: '짠한형 신동엽', genre: 'variety' },
  { id: 'UCUj6rrhMTR9pipbAWBAMvUQ', name: '침착맨', genre: 'variety' },
  { id: 'UCU8uafr_iROxRVI6c23Q_bA', name: '흔한남매', genre: 'comedy' },
  { id: 'UCIwwoVAosjU8uE7pgNj_vAQ', name: '스튜디오시원 StudioC1', genre: 'variety' },
  { id: 'UC2B5onlYkZ7IaVekR9yIB6w', name: 'GONGSAM TABLE 이공삼', genre: 'variety' },
  { id: 'UC9w-h_ciMmX64TcLRcb1xPg', name: 'tvN DRAMA', genre: 'drama' },
  { id: 'UChpjIaEgwtDZtmWEkzFulSA', name: 'KBS Drama', genre: 'drama' },
  { id: 'UC1B6SalAoiJD7eHfMUA9QrA', name: '숏박스', genre: 'comedy' },
  { id: 'UCPqAop0fxZU3UH_i5Nmindg', name: '웹플릭(WebFlick)', genre: 'web-drama' },
  { id: 'UChgOgRNxrtCcVARDQT_c-Zg', name: '짧은대본', genre: 'web-drama' },
  { id: 'UCV0qsJkUQXeaxiHsTcXsutw', name: '하트콤', genre: 'web-drama' },
  { id: 'UCePdAFPZ5985Y7nPuUcx7uw', name: '십이층', genre: 'web-drama' },
  { id: 'UCReO0narAXjFs59KFqqtE8g', name: 'VIVO TV - 비보티비', genre: 'web-ent' },
  { id: 'UC-uIpGINZDL-VIHQQzJW8jw', name: 'TEO 테오', genre: 'web-ent' },
  { id: 'UChK2DhvPSG3sY0jIYYngVBA', name: '지켜츄 Chuu Can Do It', genre: 'web-ent' },
  { id: 'UCFL1sCAksD6_7JIZwwHcwjQ', name: 'JTBC Entertainment', genre: 'variety' },
  { id: 'UC78PMQprrZTbU0IlMDsYZPw', name: 'tvN Joy', genre: 'variety' },
  { id: 'UCnx4Fi4cmkLGDiFfZ311wWw', name: '스브스 예능맛집', genre: 'variety' },
  { id: 'UC6erIDuvbOaAO-OT5rB2Xew', name: 'SBS 스브스 Drama', genre: 'drama' },
]));

const BY_ID = new Map(CHANNELS.map((channel) => [channel.id, channel]));
/** The table row of a channel number, or undefined. */
export const channelById = (id) => BY_ID.get(id);

/** The "uploads" playlist of a channel: "UU" + the channel number from its third character on. */
export function uploadsPlaylistOf(channelId) {
  if (typeof channelId !== 'string' || !CHANNEL_ID.test(channelId)) throw new Error('youtube-rising channels: not a channel id');
  return `UU${channelId.slice(2)}`;
}
