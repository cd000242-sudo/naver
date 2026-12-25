/** One search of the radar. It lives outside the screen: another tab does not stop it, and the last result is still there tomorrow. */
import { auditBlogPosts, fetchKeywordVolumes, fetchRadarSearch, searchKinQuestions, type RadarGatedSite } from './keywordApi';
import { askRadarAi, readPostWithAi } from './radarAi';
import { mergePlaces, placesFromKin, placesFromSweep, sortPlaces, type Place } from './radarPlaces';
import { loadAudit } from './rankAudit';
import { SEARCHED_FROM, leadForms, searchCandidates, searchedWords, titleTokens, volumeKey } from './titleWords';

const KEY = 'leaderspro.radar.last.v1';
const PLACES_KEPT = 80;
const WORDS_OFFERED = 5;
const WORDS_FIRST = 2;
const SHORT_SUBJECT = 3;
const POSTS_READ = 100;

export interface RadarWord { word: string; volume: number | null }
export interface RadarResult {
    /** `url` is empty when a subject was typed instead of an address. */
    topic: { title: string; url: string };
    words: RadarWord[]; used: string[]; places: Place[]; checkedAt: string;
    gated: RadarGatedSite[]; communityOff: boolean; byAi: boolean;
}
export type RadarPhase = 'idle' | 'read' | 'words' | 'search' | 'ai';
export interface RadarView { result: RadarResult | null; phase: RadarPhase; error: string }

function load(): RadarResult | null {
    try { const saved = JSON.parse(localStorage.getItem(KEY) || 'null'); return Array.isArray(saved?.places) && Array.isArray(saved?.words) && saved?.topic ? saved : null; } catch { return null; }
}
let view: RadarView | null = null;
let turn = 0;
/** An address whose title could not be read. The subject typed next belongs to it. */
let waitingUrl = '';
const listeners = new Set<() => void>();
export const radarView = (): RadarView => (view ??= { result: load(), phase: 'idle', error: '' });
export const subscribeRadar = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
function show(next: Partial<RadarView>) {
    view = { ...radarView(), ...next };
    if ('result' in next) try { if (view.result) localStorage.setItem(KEY, JSON.stringify({ ...view.result, places: view.result.places.slice(0, PLACES_KEPT) })); } catch { /* full storage: the screen still has it */ }
    listeners.forEach((listener) => listener());
}
const change = (next: (result: RadarResult) => Partial<RadarResult>) => { const { result } = radarView(); if (result) show({ result: { ...result, ...next(result) } }); };
const add = (found: readonly Place[]) => change(({ places, topic }) => ({ places: sortPlaces(mergePlaces(places, found), topic.title) }));

export const isAddress = (text: string) => /^(https?:\/\/)?[^\s/]+\.[^\s/]+/i.test(text.trim()) && !/\s/.test(text.trim());
/** The same post written four ways: with or without m., as a path or as a query. */
export function postKey(address: string): string {
    const naver = address.match(/blog\.naver\.com\/(?:PostView\.\w+\?(?:.*&)?blogId=([\w-]+)&(?:.*&)?logNo=(\d+)|([\w-]+)\/(\d+))/i);
    if (naver) return `${(naver[1] || naver[3]).toLowerCase()}/${naver[2] || naver[4]}`;
    return address.trim().replace(/^https?:\/\/(www\.|m\.)?/i, '').replace(/[?#].*$/, '').replace(/\/+$/, '').toLowerCase();
}

async function titleOf(url: string): Promise<string> {
    const key = postKey(url);
    const known = loadAudit()?.rows.find((row) => postKey(row.link) === key);
    if (known) return known.title;
    const listed = await auditBlogPosts(url, POSTS_READ);
    return listed.data?.posts?.find((post) => postKey(post.link) === key)?.title ?? '';
}

/** The words people search in this title; when there is none, the first neighbours of it, so that something is asked. */
async function wordsOf(subject: string): Promise<{ words: RadarWord[]; used: string[] }> {
    // Two or three words typed by hand are a search already.
    const typed = titleTokens(subject).length <= SHORT_SUBJECT && subject.length <= 20;
    const leads = leadForms(subject);
    const candidates = typed ? [subject] : searchCandidates(subject);
    const volumes = (await fetchKeywordVolumes([...new Set([...leads, ...candidates])].slice(0, 100))).data?.volumes ?? {};
    const withVolume = (word: string): RadarWord => ({ word, volume: volumes[volumeKey(word)] ?? null });
    const searched = typed ? [] : searchedWords(subject, volumes, WORDS_OFFERED);
    const words = searched.length ? searched : (candidates.length ? candidates : [subject]).slice(0, WORDS_FIRST).map(withVolume);
    // The subject alone ("민생지원금") finds questions a longer word misses, and many that are off the point: offered, never used unasked.
    const lead = leads.find((word) => volumeKey(word) in volumes) ?? leads[0];
    const offered = lead && (withVolume(lead).volume ?? SEARCHED_FROM) >= SEARCHED_FROM && !words.some(({ word }) => word === lead);
    return { words: offered ? [...words, withVolume(lead)] : words, used: words.slice(0, WORDS_FIRST).map(({ word }) => word) };
}

/** Newest questions first: they are the ones being read. The most fitting ones of all time are asked for the main word only. */
async function searchKin(words: readonly string[], deep: readonly string[], mine: number): Promise<number> {
    const jobs = [...words.map((word) => ({ word, recent: true })), ...deep.map((word) => ({ word, recent: false }))];
    const answers = await Promise.all(jobs.map(async ({ word, recent }) => {
        const response = await searchKinQuestions(word, recent).catch(() => null);
        if (mine === turn && response?.ok) add(placesFromKin(response.data?.questions ?? [], word, Date.now()));
        return response?.ok ? 1 : 0;
    }));
    return answers.filter(Boolean).length;
}
async function sweep(queries: readonly string[], words: readonly string[], mine: number): Promise<boolean> {
    const response = await fetchRadarSearch([...queries], [...words], [...words]).catch(() => null);
    if (mine !== turn || !response?.ok || !response.data) return false;
    const { items, gatedSites, providerStatus } = response.data;
    add(placesFromSweep(items, words));
    change(() => ({ gated: gatedSites ?? [], communityOff: providerStatus?.community === 'needs-token' }));
    return true;
}

export async function findPlaces(input: string): Promise<void> {
    const text = input.trim();
    if (!text) return;
    const mine = ++turn;
    const asAddress = isAddress(text);
    show({ phase: asAddress ? 'read' : 'words', error: '' });
    const url = asAddress ? (/^https?:/i.test(text) ? text : `https://${text}`) : waitingUrl;
    const title = asAddress ? await titleOf(url).catch(() => '') : text;
    if (mine !== turn) return;
    waitingUrl = title ? '' : url;
    if (!title) { show({ phase: 'idle', error: '이 주소에서 글 제목을 읽지 못했습니다. 글의 주제를 말로 넣어 주세요. 주소는 기억해 두겠습니다.' }); return; }
    show({ phase: 'words' });
    const { words, used } = await wordsOf(title);
    if (mine !== turn) return;
    show({ phase: 'search', result: { topic: { title, url }, words, used, places: [], checkedAt: new Date().toISOString(), gated: [], communityOff: false, byAi: false } });
    const [asked, swept] = await Promise.all([searchKin(used, used.slice(0, 1), mine), sweep(used, used, mine)]);
    if (mine === turn) show({ phase: 'idle', error: asked || swept ? '' : '네이버가 답하지 않았습니다. 잠시 뒤 다시 눌러 주세요.' });
}

/** One more word of the same post. What was found stays. */
export async function addWord(word: string): Promise<void> {
    const { result, phase } = radarView();
    if (!result || phase !== 'idle' || result.used.includes(word)) return;
    const mine = ++turn;
    show({ phase: 'search', error: '', result: { ...result, used: [...result.used, word] } });
    const asked = await searchKin([word], [word], mine);
    if (mine === turn) show({ phase: 'idle', error: asked ? '' : '네이버가 답하지 않았습니다. 잠시 뒤 다시 눌러 주세요.' });
}

/** The reader's own AI (through the app) reads the post, names more words, and says which places are worth an answer. */
export async function askAi(): Promise<void> {
    const { result, phase } = radarView();
    if (!result || phase !== 'idle') return;
    const mine = ++turn;
    show({ phase: 'ai', error: '' });
    let gist = '';
    if (result.topic.url) {
        const read = await readPostWithAi(result.topic.url);
        if (mine !== turn) return;
        if (!read.ok) { show({ phase: 'idle', error: read.message }); return; }
        gist = read.gist;
        const fresh = read.words.filter(({ word }) => !result.used.includes(word)).slice(0, WORDS_FIRST);
        const names = fresh.map(({ word }) => word);
        change(({ words, used }) => ({ words: [...words, ...fresh.filter(({ word }) => !words.some((old) => old.word === word))], used: [...used, ...names] }));
        await Promise.all([searchKin(names, [], mine), sweep(read.queries, [...result.used, ...names], mine)]);
        if (mine !== turn) return;
    }
    const verdict = await askRadarAi(radarView().result?.places ?? [], result.topic.title, gist);
    if (mine !== turn) return;
    if (verdict.ok) { add(verdict.places); change(() => ({ byAi: true })); }
    show({ phase: 'idle', error: verdict.ok ? '' : verdict.message });
}

export function stopRadar(): void { turn += 1; show({ phase: 'idle' }); }
export function forgetRadar(): void { turn += 1; waitingUrl = ''; try { localStorage.removeItem(KEY); } catch { /* nothing kept */ } show({ result: null, phase: 'idle', error: '' }); }
