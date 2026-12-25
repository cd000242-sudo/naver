/**
 * Places where people are asking what one post already answers.
 *
 * Measured 2026-12-25: the old sweep brought 123 cafe posts (mostly daily news) and 5 questions for one post. Searching the
 * questions themselves brings ones read thousands of times within two days, with their views and answers. So questions come
 * first, ordered by how often they are read now, and a cafe post is kept only when its title really asks about the subject.
 */
import type { KinSearchQuestion, RadarCandidate } from './keywordApi';
import { cleanKinTitle, kinDocId, roomOf, viewsPerDay } from './kinPicks.mjs';
import { titleTokens } from './titleWords';

export type Fit = 'full' | 'near';
export interface AiView { action: 'NOW' | 'WATCH' | 'SKIP'; score: number; why: string }
export interface Place {
    id: string; link: string; title: string; excerpt: string;
    source: 'kin' | 'cafearticle' | 'community';
    /** "지식인", the name of the cafe, the name of the community. */
    where: string;
    /** YYYY-MM-DD, '' when unknown. */
    day: string;
    views: number | null; perDay: number | null; answers: number | null; expert: boolean;
    word: string; fit: Fit;
    linkPolicy?: RadarCandidate['linkPolicy']; policyWhy?: string;
    ai?: AiView;
}

const NUMBERISH = /^\d+(년|월|일|시|분|위|탄|회|차)?$/;
const REGION = /(도|시|군|구)$/;
const ASKING = /\?|까요|나요|가요|은가|인가|어디|어떻게|궁금|질문|알려|도와|부탁|조언|추천\s*(해|좀|받|이요|요)|있을까|계신|(으?실|있는|아시는)\s*분/;
/** Without views a cafe post cannot be weighed against a question; it stands below questions a hundred people read a day. */
const ROOM_FOR_EXPERT = 0.4;

const compact = (text: string) => text.replace(/\s+/g, '').toLowerCase();
/** "제주도 겨울 여행" -> 제주, 겨울, 여행. Bare numbers say nothing about the subject. */
export const keyParts = (word: string) => word.toLowerCase().split(/\s+/).filter((part) => part.length >= 2 && !NUMBERISH.test(part)).map((part) => (part.length >= 3 ? part.replace(REGION, '') : part));

/** full = asks about this subject. near = shares its first word, the one that names it. null = something else. */
export function fitOf(word: string, title: string): Fit | null {
    const parts = keyParts(word);
    const text = compact(title);
    const hits = parts.map((part) => text.includes(part));
    const count = hits.filter(Boolean).length;
    if (!count) return null;
    if (count === parts.length || (hits[0] && count * 2 >= parts.length)) return 'full';
    return hits[0] ? 'near' : null;
}
export const isAsking = (title: string) => ASKING.test(title);

export const placeId = (source: string, link: string) => (source === 'kin' ? `kin:${kinDocId(link)}` : link.replace(source === 'cafearticle' ? /[?#].*$/ : /#.*$/, ''));

export function placesFromKin(rows: readonly KinSearchQuestion[], word: string, now: number): Place[] {
    return rows.flatMap((row) => {
        const title = cleanKinTitle(row.title);
        const fit = fitOf(word, title);
        if (!fit) return [];
        const askedAt = row.askedAt ?? undefined;
        return [{
            id: placeId('kin', row.link), link: row.link, title, excerpt: '', source: 'kin' as const, where: '지식인', day: (askedAt ?? '').replace(/\./g, '-'),
            views: row.views, perDay: row.views === null ? null : viewsPerDay({ views: row.views, askedAt }, now), answers: row.answers, expert: row.expertAnswered === true, word, fit,
        }];
    });
}

export function placesFromSweep(items: readonly RadarCandidate[], words: readonly string[]): Place[] {
    return items.flatMap((item) => {
        // Questions come from their own search, with views. Blogs and web pages belong to people who came to promote, too.
        if (item.source !== 'cafearticle' && item.source !== 'community') return [];
        const title = item.title.replace(/\s+/g, ' ').trim();
        const word = words.find((each) => fitOf(each, title) === 'full') ?? words.find((each) => fitOf(each, title));
        const fit = word ? fitOf(word, title) : null;
        if (!word || !fit || (item.source === 'cafearticle' && (fit === 'near' || !isAsking(title)))) return [];
        return [{
            id: placeId(item.source, item.link), link: item.link, title, excerpt: item.excerpt || '', source: item.source, where: (item.source === 'community' ? item.siteName : item.cafeName) || (item.source === 'community' ? '커뮤니티' : '카페'), day: item.postdate || '',
            views: null, perDay: null, answers: null, expert: false, word, fit, linkPolicy: item.linkPolicy, policyWhy: item.policyWhy,
        }];
    });
}

/** Same place found by two words: the closer fit stays, and what the AI said about it is not lost. */
export function mergePlaces(...lists: readonly (readonly Place[])[]): Place[] {
    const found = new Map<string, Place>();
    for (const place of lists.flat()) {
        const old = found.get(place.id);
        if (!old) found.set(place.id, place);
        else if (old.fit === 'near' && place.fit === 'full') found.set(place.id, { ...place, ai: place.ai ?? old.ai });
        else if (place.ai) found.set(place.id, { ...old, ai: place.ai });
    }
    return [...found.values()];
}

/** Asked about the subject first; inside that, how often it is read a day and how much room its answers leave. */
export function sortPlaces(places: readonly Place[], postTitle: string): Place[] {
    const extras = titleTokens(postTitle).flatMap(keyParts);
    const worth = (place: Place) => {
        const text = compact(place.title);
        const shared = Math.min(3, extras.filter((part) => text.includes(part)).length);
        return (place.perDay ?? 0) * roomOf(place.answers) * (place.expert ? ROOM_FOR_EXPERT : 1) * (1 + 0.25 * shared);
    };
    const step = (place: Place) => (place.ai?.action === 'SKIP' ? 3 : place.ai?.action === 'NOW' ? 0 : place.fit === 'full' ? 1 : 2);
    return [...places].sort((a, b) => step(a) - step(b) || worth(b) - worth(a) || b.day.localeCompare(a.day));
}

const count = (value: number) => value.toLocaleString('ko-KR');
const spokenDay = (day: string) => { const [, month, date] = day.match(/^\d{4}-(\d{2})-(\d{2})/) ?? []; return month ? `${Number(month)}월 ${Number(date)}일` : ''; };

/** What was measured about the place, in one or two sentences. */
export function placeProof(place: Place): string {
    const day = spokenDay(place.day);
    if (place.source !== 'kin') return `${day ? `${day}에 ` : ''}${place.where}에 올라온 글입니다. 몇 명이 읽었는지는 그 안에서만 보입니다.`;
    const answers = place.answers === 0 ? '아직 답변이 없습니다.' : place.answers === null ? '답변 수는 확인하지 못했습니다.' : `답변은 ${count(place.answers)}개입니다.`;
    if (place.views === null) return `${day ? `${day}에 올라온 질문입니다. ` : ''}${answers}`;
    return `${day ? `${day}에 올라와 ` : ''}${count(place.views)}번 읽혔습니다. ${answers}`;
}
