import type { BlogAuditPost, EngineExposure } from './keywordApi';
import { markBefore, moveOf, type RankHistory, type RankMove } from './rankHistory';
import type { SearchWord } from './titleWords';

export interface MeasuredWord extends SearchWord { rank: number | null; live: boolean }
export type AuditRow = BlogAuditPost & {
    status: 'wait' | 'checking' | 'done' | 'error';
    /** Words of the title people search, each with the seat of this post. Empty = none of them is searched. */
    words: MeasuredWord[];
    /** Seat when the whole title is typed. Only asked when no word found the post: it tells "alive" from "missing". */
    titleRank: number | null;
    titleChecked: boolean;
    indexed?: { indexed: boolean; siteIndexed: boolean } | null;
    engines?: EngineExposure | null;
};
/** `by` marks ranks measured with searched words. Older saves used the first words of the title and are not shown again. */
export type AuditState = { url: string; platform: string; checkedAt: string; by: 'searched'; rows: AuditRow[] };

const KEY = 'leaderspro.leword.blogAudit.v1';
export const FIRST_PAGE = 10;
const NEAR = 30;

export function loadAudit(): AuditState | null {
    try {
        const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
        return saved?.by === 'searched' && Array.isArray(saved.rows) ? saved : null;
    } catch { return null; }
}
/** The address outlives a change of method, so it is not asked twice. */
export function savedBlogUrl(): string {
    try { const saved = JSON.parse(localStorage.getItem(KEY) || 'null'); return typeof saved?.url === 'string' ? saved.url : ''; } catch { return ''; }
}
export function saveAudit(state: AuditState | null): void {
    try { if (state) localStorage.setItem(KEY, JSON.stringify(state)); else localStorage.removeItem(KEY); } catch { /* the screen keeps working */ }
}

/** The word this post does best with; before any seat is found, the most searched one. */
export function bestWord(row: AuditRow): MeasuredWord | null {
    const seated = row.words.filter((word) => word.rank !== null).sort((a, b) => a.rank! - b.rank! || b.volume - a.volume);
    return seated[0] ?? row.words[0] ?? null;
}

export type RowKind = 'top' | 'near' | 'far' | 'out' | 'quiet' | 'missing' | 'wait' | 'error';
export function kindOf(row: AuditRow): RowKind {
    if (row.status === 'wait' || row.status === 'checking') return 'wait';
    if (row.status === 'error') return 'error';
    const rank = bestWord(row)?.rank ?? null;
    if (rank !== null) return rank <= FIRST_PAGE ? 'top' : rank <= NEAR ? 'near' : 'far';
    if (row.titleChecked && row.titleRank === null && row.indexed?.indexed === false) return 'missing';
    return row.words.length ? 'out' : 'quiet';
}

export const KIND_LABEL: Record<RowKind, string> = {
    top: '첫 화면', near: '첫 화면 바로 밖', far: '30위 밖', out: '100위 밖', quiet: '찾는 말 없음', missing: '안 잡힘', wait: '재는 중', error: '못 잼',
};

/** Posts a small change can carry onto the first page, the most searched word first. */
export function fixFirst(rows: readonly AuditRow[]): AuditRow[] {
    const volume = (row: AuditRow) => bestWord(row)?.volume ?? 0;
    return rows.filter((row) => kindOf(row) === 'near').sort((a, b) => volume(b) - volume(a));
}

const count = (value: number) => value.toLocaleString('ko-KR');

/** What was measured, in one line, and what it means for the writer. */
export function rowReason(row: AuditRow): string {
    const word = bestWord(row);
    switch (kindOf(row)) {
        case 'top': return `한 달 ${count(word!.volume)}번 찾는 말의 첫 화면에 있습니다.`;
        case 'near': return `${word!.rank! - FIRST_PAGE}칸만 오르면 첫 화면입니다.`;
        case 'far': return '첫 화면까지는 멉니다. 새 글로 다시 노리는 편이 낫습니다.';
        case 'out': return '이 말로는 100위 안에 없습니다.';
        case 'quiet': return row.titleRank !== null ? '검색에는 잡히지만, 제목에 사람들이 찾는 말이 없습니다.' : '제목에 사람들이 찾는 말이 없습니다.';
        case 'missing': return '제목을 그대로 쳐도 나오지 않습니다.';
        case 'error': return '네이버가 답하지 않아 못 쟀습니다.';
        default: return '';
    }
}

/**
 * "Naver does not hold this blog at all" is said only for the blog: three or more titles typed whole, none found and none
 * of its posts seated anywhere. It used to stand beside single posts while their neighbours were on the first page.
 */
export function blogNotHeld(rows: readonly AuditRow[]): boolean {
    const checked = rows.filter((row) => row.status === 'done' && row.titleChecked);
    return checked.length >= 3 && checked.every((row) => row.titleRank === null && row.indexed?.siteIndexed === false)
        && !rows.some((row) => row.words.some((word) => word.rank !== null));
}

export function rowMove(row: AuditRow, history: RankHistory, day: string): RankMove | null {
    const word = bestWord(row);
    return word && row.status === 'done' ? moveOf(markBefore(history, row.link, word.word, day), word.rank) : null;
}

export function headline(rows: readonly AuditRow[]): string {
    const done = rows.filter((row) => kindOf(row) !== 'wait' && kindOf(row) !== 'error');
    const top = done.filter((row) => kindOf(row) === 'top').length;
    if (!done.length) return '글을 하나씩 재고 있습니다.';
    return top ? `글 ${done.length}개 가운데 ${top}개가 첫 화면에 있습니다.` : `글 ${done.length}개 가운데 첫 화면에 있는 글은 아직 없습니다.`;
}
