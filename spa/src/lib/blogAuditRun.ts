/**
 * The measuring of a whole blog. It lives outside the screen, so moving to another tab does not stop it;
 * a reload does, and the posts not measured yet can be continued.
 */
import { auditBlogCheck, auditBlogPosts, fetchKeywordVolumes, type EngineExposure } from './keywordApi';
import { bestWord, FIRST_PAGE, loadAudit, saveAudit, type AuditRow, type AuditState, type MeasuredWord } from './rankAudit';
import { loadHistory, saveHistory, seoulDay, withMark } from './rankHistory';
import { searchCandidates, searchedWords, volumeKey } from './titleWords';

export const POSTS_STEP = 30;
const LANES = 4;
const WORDS_AT_ONCE = 100;
const VOLUME_LANES = 2;

export type Phase = 'idle' | 'list' | 'words' | 'ranks';
export interface AuditView { audit: AuditState | null; phase: Phase; error: string; more: boolean }

type Check = {
    rank: number | null;
    keyword?: { query: string; rank: number | null; sampled?: number; live?: boolean };
    engines?: EngineExposure;
    indexed?: { indexed: boolean; siteIndexed: boolean } | null;
};

let view: AuditView | null = null;
let turn = 0;
const listeners = new Set<() => void>();

export const auditView = (): AuditView => (view ??= { audit: loadAudit(), phase: 'idle', error: '', more: false });
export const subscribeAudit = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
function show(next: Partial<AuditView>) {
    view = { ...auditView(), ...next };
    if ('audit' in next) saveAudit(view.audit);
    listeners.forEach((listener) => listener());
}
const putRow = (row: AuditRow) => {
    const { audit } = auditView();
    if (audit) show({ audit: { ...audit, rows: audit.rows.map((old) => (old.link === row.link ? row : old)) } });
};

async function volumesFor(titles: string[]): Promise<Record<string, number>> {
    const words = [...new Map(titles.flatMap(searchCandidates).map((word) => [volumeKey(word), word])).values()];
    const parts = Array.from({ length: Math.ceil(words.length / WORDS_AT_ONCE) }, (_, i) => words.slice(i * WORDS_AT_ONCE, (i + 1) * WORDS_AT_ONCE));
    const found: Record<string, number> = {};
    const lane = async () => { for (let part = parts.shift(); part; part = parts.shift()) Object.assign(found, (await fetchKeywordVolumes(part)).data?.volumes ?? {}); };
    await Promise.all(Array.from({ length: VOLUME_LANES }, lane));
    return found;
}

/** The searched word goes in the place of the title, so the rank comes back for that word and not for the first two words. */
async function rankOf(word: string, link: string): Promise<{ rank: number | null; live: boolean } | null> {
    const response = await auditBlogCheck(word, link);
    const seat = (response.data as Check | null)?.keyword;
    // Nothing sampled is a page that did not open. It is not "out of the first hundred".
    if (!response.ok || !seat || (seat.rank === null && seat.sampled === 0)) return null;
    return { rank: seat.rank, live: seat.live === true };
}

async function measureRow(row: AuditRow, volumes: Record<string, number>, mine: number): Promise<void> {
    putRow({ ...row, status: 'checking' });
    const words: MeasuredWord[] = [];
    let failed = false;
    for (const candidate of searchedWords(row.title, volumes)) {
        const seat = await rankOf(candidate.word, row.link);
        if (mine !== turn) return;
        if (!seat) { failed = true; continue; }
        words.push({ ...candidate, ...seat });
        if (seat.rank !== null && seat.rank <= FIRST_PAGE) break;
    }
    let next: AuditRow = { ...row, words, status: 'done', titleRank: null, titleChecked: false, indexed: null, engines: null };
    if (!words.some((word) => word.rank !== null)) {
        const response = await auditBlogCheck(row.title, row.link);
        if (mine !== turn) return;
        const check = response.ok ? response.data as Check : null;
        next = check ? { ...next, titleRank: check.rank, titleChecked: true, indexed: check.indexed ?? null, engines: check.engines ?? null } : { ...next, status: 'error' };
        if (failed && !words.length) next = { ...next, status: 'error' };
    }
    putRow(next);
    const best = bestWord(next);
    if (best && next.status === 'done') saveHistory(withMark(loadHistory(), row.link, { day: seoulDay(Date.now()), word: best.word, rank: best.rank }));
}

async function measureRows(rows: AuditRow[], mine: number): Promise<void> {
    show({ phase: 'words' });
    const volumes = await volumesFor(rows.map((row) => row.title));
    if (mine !== turn) return;
    show({ phase: 'ranks' });
    const queue = [...rows];
    const lane = async () => {
        for (let row = queue.shift(); row; row = queue.shift()) {
            if (mine !== turn) return;
            try { await measureRow(row, volumes, mine); } catch { putRow({ ...row, status: 'error' }); }
        }
    };
    await Promise.all(Array.from({ length: LANES }, lane));
    if (mine === turn) show({ phase: 'idle' });
}

const waiting = (rows: AuditRow[]) => rows.filter((row) => row.status !== 'done');

/** Measures the newest `limit` posts. `fresh` measures them all again; otherwise posts already measured are kept. */
export async function measureBlog(address: string, limit = POSTS_STEP, fresh = true): Promise<void> {
    const url = address.trim();
    if (!url) return;
    const mine = ++turn;
    show({ phase: 'list', error: '' });
    const listed = await auditBlogPosts(url, limit);
    if (mine !== turn) return;
    if (!listed.ok || !listed.data?.posts?.length) { show({ phase: 'idle', error: listed.message || '이 주소에서 글을 찾지 못했습니다. 블로그 첫 화면 주소인지 확인해 주세요.' }); return; }
    const before = !fresh && auditView().audit?.url === url ? new Map(auditView().audit!.rows.map((row) => [row.link, row])) : new Map<string, AuditRow>();
    const rows = listed.data.posts.slice(0, limit).map((post): AuditRow => before.get(post.link) ?? { ...post, status: 'wait', words: [], titleRank: null, titleChecked: false });
    show({ audit: { url, platform: listed.data.platform, checkedAt: new Date().toISOString(), by: 'searched', rows }, more: listed.data.posts.length >= limit });
    await measureRows(waiting(rows), mine);
}

/** After a reload: only what was not measured. */
export async function continueBlog(): Promise<void> {
    const { audit } = auditView();
    if (audit) await measureRows(waiting(audit.rows), ++turn);
}
export async function measureAgain(link: string): Promise<void> {
    const row = auditView().audit?.rows.find((item) => item.link === link);
    if (!row || auditView().phase !== 'idle') return;
    await measureRows([row], ++turn);
}
export function stopBlog(): void {
    turn += 1;
    const { audit } = auditView();
    show({ phase: 'idle', audit: audit && { ...audit, rows: audit.rows.map((row) => (row.status === 'checking' ? { ...row, status: 'wait' } : row)) } });
}
export function forgetBlog(): void { turn += 1; show({ audit: null, phase: 'idle', error: '', more: false }); }
