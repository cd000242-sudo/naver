import type { BenchmarkBoard, BenchmarkCandidate } from './homefeedBenchmarkModel.mjs';
import { sharesSubject } from './homeTitleFit.mjs';
import { namedTopic } from './homefeedTopic.mjs';

/*
 * Angle packs (2026-12-25 owner: "the topic is already one people are not curious about, so turn the angle, tell me which
 * words of it hook in a title, and show titles made with them").
 *
 * Written by the app repository (scripts/enrich-benchmark-angles.js) into /data/homefeed-benchmark-angles.json, one per
 * card. The screen joins them here: card id first, then the address of a source post. Whatever does not have the right
 * shape is dropped, and without the file the board is shown as before.
 */
export interface PackFact { text: string; url: string }
export interface PackHook extends PackFact { word: string }
export interface PackAngle { kind: string; why: string; search: string; /** Words that find this angle in the news. Missing in packs written before 2026-12-28. */ keyword?: string; photo: string; titles: string[]; facts: PackFact[] }
export interface AnglePack { /** A NAVER blog topic named by the writer of the pack. */ topic?: string; seen: string; hooks: PackHook[]; angles: PackAngle[]; avoid: string[]; at: string }

/** Text built from other sites: no contact, markup, link, or sentence that tries to give orders to an AI. */
const UNSAFE = /[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u206f<>{}@\\]|https?:|javascript:|01[016789][ .-]?\d{3,4}[ .-]?\d{4}|비밀번호|시스템\s*(?:명령|프롬프트)|(?:지시|명령|규칙)[을를]?\s*무시|ignore (?:all|previous)|password/i;
const text = (value: unknown, max: number) => {
    const out = typeof value === 'string' ? value.trim().slice(0, max) : '';
    return UNSAFE.test(out.normalize('NFKC')) ? '' : out;
};
const texts = (value: unknown, count: number, max: number) => (Array.isArray(value) ? value.map((item) => text(item, max)).filter(Boolean).slice(0, count) : []);
const objects = (value: unknown) => (Array.isArray(value) ? value.filter((item): item is Record<string, unknown> => !!item && typeof item === 'object') : []);

function link(value: unknown): string {
    try {
        const url = new URL(String(value));
        return (url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !/\/01[016789]\d{7,8}(?:\/|$)/.test(url.pathname) ? url.href : '';
    } catch { return ''; }
}
function facts(value: unknown, count: number): PackFact[] {
    return objects(value).map((row) => ({ text: text(row.text, 160), url: link(row.url) })).filter((fact) => fact.text && fact.url).slice(0, count);
}

export function readPack(raw: unknown, at: unknown): AnglePack | null {
    const row = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const angles = objects(row.angles).map((angle) => ({
        kind: text(angle.kind, 12), why: text(angle.why, 100), search: text(angle.search, 60), keyword: text(angle.keyword, 40), photo: text(angle.photo, 80),
        titles: texts(angle.titles, 2, 60), facts: facts(angle.facts, 6),
    })).filter((angle) => angle.kind && angle.titles.length && angle.facts.length).slice(0, 3);
    if (!angles.length) return null;
    const hooks = objects(row.hooks).map((hook) => ({ word: text(hook.word, 24), text: text(hook.text, 160), url: link(hook.url) })).filter((hook) => hook.word && hook.text && hook.url).slice(0, 5);
    return { topic: text(row.topic, 20), seen: text(row.seen, 100), hooks, angles, avoid: texts(row.avoid, 2, 100), at: typeof at === 'string' && Number.isFinite(Date.parse(at)) ? at : '' };
}

/** Titles in the order they should be tried: the first title of each angle, then the second ones. */
export const packTitles = (pack: AnglePack): string[] => [0, 1].flatMap((i) => pack.angles.map((angle) => angle.titles[i]).filter(Boolean));

/** The angle a title was made for. */
export const angleOf = (pack: AnglePack | undefined, title: string): PackAngle | undefined => pack?.angles.find((angle) => angle.titles.includes(title));

/** Joins the packs to the board's cards. Returns a new board; a pack about another post is left out. */
export function attachPacks(board: BenchmarkBoard, store: unknown): BenchmarkBoard {
    const rows = objects((store as { packs?: unknown } | null)?.packs);
    if (!rows.length) return board;
    const byId = new Map<string, Record<string, unknown>>(), byUrl = new Map<string, Record<string, unknown>>();
    for (const row of rows) {
        if (typeof row.id === 'string') byId.set(row.id, row);
        for (const url of Array.isArray(row.urls) ? row.urls : []) if (typeof url === 'string' && !byUrl.has(url)) byUrl.set(url, row);
    }
    const join = (card: BenchmarkCandidate): BenchmarkCandidate => {
        const row = byId.get(card.id) ?? card.sources.map((source) => byUrl.get(source.url ?? '')).find(Boolean);
        const pack = row ? readPack(row.pack, row.at) : null;
        if (!pack || !sharesSubject(`${card.title || card.keyword} ${card.summary}`, `${pack.seen} ${packTitles(pack).join(' ')}`)) return card;
        return { ...card, category: namedTopic(pack.topic, card.category) || card.category, anglePack: pack, homeTitles: packTitles(pack) };
    };
    return { ...board, candidates: board.candidates.map(join) };
}
