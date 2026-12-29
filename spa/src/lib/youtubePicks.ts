import { homeInstruction } from './homeWriting';
import { searchInstruction } from './searchWriting';
import { isWritableYoutubeTopic, subjectOf } from './youtubeTopicQuality.mjs';

/** YouTube board, screen side: one shape for the new picks and for the rows of an older file, groups, and the two guides. */
export interface YoutubeVideo {
    videoId: string;
    title: string;
    channel: string;
    publishedAt: string;
    thumbnail: string;
    viewCount: number | null;
    categoryId?: string;
    form?: string;
    genre?: string;
}
export interface YoutubePick {
    keyword: string;
    expansions?: string[];
    searchVolume: number;
    /** null = not known: from 2027-01-25 NAVER says no more than "200 or more" (manyPosts). */
    documentCount: number | null;
    manyPosts?: boolean;
    /** The day documentCount was made, when it comes from the ledger. */
    docsAt?: string;
    /** Blog posts written in the last 7 days. Missing in files made before 2026-12-24. */
    weekPosts?: number;
    /** weekPosts is a pace read from one page of newest posts, not a count. */
    weekAbout?: boolean;
    compIdx?: string;
    topics?: string[];
    /** When this word first came on the board. */
    since?: string;
    video: YoutubeVideo;
}
export interface YoutubeBoard { collectedAt: string; picks: YoutubePick[] }

const DAY = 86_400_000;
const LEAST_SEARCHES = 500;
const rowsOf = (value: unknown): YoutubePick[] => (Array.isArray(value) ? value.filter((row) => row?.keyword && row?.video?.videoId && Number.isFinite(row.searchVolume)) : []);

/** Picks as measured; an older file has only `rows`, so the same rules are applied to those here. */
export function readYoutubeBoard(json: { collectedAt?: string; picks?: unknown; rows?: unknown } | null | undefined): YoutubeBoard {
    const picks = rowsOf(json?.picks);
    if (picks.length > 0) return { collectedAt: json?.collectedAt ?? '', picks };
    const seen = new Set<string>();
    const old = rowsOf(json?.rows)
        .filter((row) => row.searchVolume >= LEAST_SEARCHES && isWritableYoutubeTopic(row.keyword, row.video, row.expansions))
        .filter((row) => { const subject = subjectOf(row.keyword); if (seen.has(subject)) return false; seen.add(subject); return true; });
    return { collectedAt: json?.collectedAt ?? '', picks: old };
}

/*
 * The uploader chooses the YouTube category, and variety clips are often filed under film (owner 2026-08-22), so a
 * clear word in the title goes first and the board genre second.
 */
const KINDS: readonly { name: string; words?: RegExp; genres?: RegExp; ids: string }[] = [
    { name: '스포츠', words: /축구|야구|농구|배구|골프|kbo|k리그|올림픽|월드컵|ufc|격투|epl/i, ids: '17' },
    { name: '연예 · 예능', words: /예능|개그맨|개그우먼|나혼산|런닝맨|무한도전|라디오스타|아는형님|놀면뭐하니|유퀴즈|아이돌|콘서트/, genres: /^(?:ent|ent-long|variety|web-ent|comedy)$/, ids: '24 23 10' },
    { name: '드라마 · 영화', words: /드라마|영화|개봉|예고편|명장면|시즌\s*\d/, genres: /^drama$/, ids: '1' },
    { name: 'IT · 기계', words: /아이폰|갤럭시|챗gpt|gpt|인공지능|테슬라|노트북/i, ids: '28 2' },
    { name: '게임', ids: '20' },
    { name: '집 · 살림', words: /요리|레시피|살림|청소|다이소/, genres: /^house$/, ids: '26' },
    { name: '여행 · 동물', ids: '19 15' },
    { name: '뉴스', ids: '25' },
];
export function youtubeKind({ keyword, video }: YoutubePick): string {
    const text = `${keyword} ${video.title}`;
    return (KINDS.find(({ words }) => words?.test(text)) ?? KINDS.find(({ genres }) => genres?.test(video.genre ?? '')) ?? KINDS.find(({ ids }) => ids.split(' ').includes(video.categoryId ?? '')))?.name ?? '사람 · 일상';
}
export const YOUTUBE_KINDS = [...KINDS.map(({ name }) => name), '사람 · 일상'];

/** Advertisers bid high on the word, or the app judged it a thing one can buy. */
export const sellsGoods = (row: YoutubePick, judged: ReadonlySet<string>) => judged.has(row.keyword) || (row.compIdx === '높음' && (row.topics ?? []).includes('shopping'));
export const isNewToday = (row: YoutubePick, now: number) => now - Date.parse(row.since ?? '') < DAY;

export const watchUrl = ({ videoId, form }: Pick<YoutubeVideo, 'videoId' | 'form'>) => (form === 'short' ? `https://www.youtube.com/shorts/${videoId}` : `https://www.youtube.com/watch?v=${videoId}`);
/** 6402125 -> "640만" */
export function spokenViews(value: number | null | undefined): string {
    if (typeof value !== 'number' || !Number.isFinite(value)) return '';
    if (value >= 100_000_000) return `${(value / 100_000_000).toFixed(1).replace(/\.0$/, '')}억`;
    if (value >= 10_000) return `${Math.floor(value / 10_000).toLocaleString('ko-KR')}만`;
    return value.toLocaleString('ko-KR');
}
export function spokenDays(publishedAt: string, now: number): string {
    const kst = (ms: number) => Math.floor((ms + 9 * 3_600_000) / DAY);
    const at = Date.parse(publishedAt);
    if (!Number.isFinite(at)) return '';
    const days = kst(now) - kst(at);
    return days <= 0 ? '오늘' : days === 1 ? '어제' : `${days}일 전`;
}

/** "1,178", "200개 이상", or a dash when nobody counted. */
export const postsText = (row: YoutubePick): string => row.documentCount?.toLocaleString('ko-KR') ?? (row.manyPosts ? '200개 이상' : '–');
export const weekText = (row: YoutubePick): string => (typeof row.weekPosts === 'number' ? `${row.weekAbout ? '약 ' : ''}${row.weekPosts.toLocaleString('ko-KR')}` : '–');

/** The sentence on the open card: demand against what has been written, as counted. */
export function roomSentence(row: YoutubePick): string {
    const asked = `한 달에 ${row.searchVolume.toLocaleString('ko-KR')}번 찾는데`;
    if (typeof row.weekPosts !== 'number') return row.documentCount === null ? `한 달에 ${row.searchVolume.toLocaleString('ko-KR')}번 찾습니다.` : `${asked}, 블로그 글은 모두 ${row.documentCount.toLocaleString('ko-KR')}개입니다.`;
    return row.weekPosts === 0 ? `${asked}, 이번 주에 올라온 블로그 글이 없습니다.` : `${asked}, 이번 주에 올라온 블로그 글은 ${weekText(row)}개입니다.`;
}

const HOME_KIT: Readonly<Record<string, string>> = { 스포츠: '스포츠', '연예 · 예능': '연예', '드라마 · 영화': '문화', 'IT · 기계': 'IT', 게임: '게임', '집 · 살림': '생활', '여행 · 동물': '여행', 뉴스: '이슈' };
const WATCH_FIRST = '영상을 직접 보고 확인한 장면 하나와 그 시각(몇 분 몇 초)';
const NOT_COPIED = '영상의 자막이나 내레이션을 그대로 옮긴 문장, 영상 줄거리만 적은 문단';
const nextWords = (row: YoutubePick) => (row.expansions ?? []).filter((word) => word !== row.keyword).slice(0, 6);

export function youtubeSearchGuide(row: YoutubePick): string {
    const { video } = row;
    return searchInstruction({
        keyword: row.keyword, next: nextWords(row),
        source: [`지금 많이 보는 영상: ${video.title}`, `채널: ${video.channel}`, `영상 주소: ${watchUrl(video)}`, '이 영상을 본 사람들이 위의 말을 네이버에서 찾고 있습니다. 영상이 말하지 않은 것을 채워 주는 글이면 좋습니다.'],
        care: [`${WATCH_FIRST}을 본문에 한 번 넣습니다.`, `${NOT_COPIED}은 넣지 않습니다.`],
    });
}

export function youtubeHomeGuide(row: YoutubePick): string {
    const { video } = row;
    return homeInstruction({
        category: HOME_KIT[youtubeKind(row)] ?? '이슈', title: '', written: false, headline: video.title, url: watchUrl(video),
        summary: `유튜브 채널 '${video.channel}'의 영상. 네이버에서는 '${row.keyword}'로 찾는 사람이 많습니다.`,
        include: [WATCH_FIRST], avoid: [NOT_COPIED], verify: ['영상 속 말이 다른 보도나 공식 발표와 같은지'], terms: [row.keyword, ...nextWords(row)],
    });
}
