import { bridgeCall, type BridgeCallResult, type BridgeFailure } from './bridge';
import { syncBoardPreference } from './boardPreferences';
import { chooseBoard, mergeBriefTitles, type BoardChoice, type BoardKind, type BoardRecord, type SavedBriefTitle } from './boardFallback';
export interface SavedBoardResult { board: BoardRecord | null; source: 'app'; generatedAt: string | null; state: 'ready' | 'empty' }
export interface BoardLoad extends BoardChoice { appFailure: BridgeFailure | null; recovery?: 'cached' | 'previous' | 'unavailable' }
const PUBLIC_PATH: Record<BoardKind, string> = {'topic-briefs':'/data/topic-briefs.json','issue-niche':'/data/issue-niche-board.json','brief-titles':'/data/brief-titles.json'};
async function publicBoard(kind: BoardKind): Promise<unknown> {
    try {
        const response = await fetch(PUBLIC_PATH[kind], {cache:'no-store',signal:AbortSignal.timeout(10000)});
        return response.ok ? await response.json() : null;
    } catch { return null; }
}
const lastGood = new Map<BoardKind, BoardChoice>();
let briefRequest: Promise<BoardLoad> | null = null;

// Revalidate the public file in the browser's HTTP cache. No app result enters that cache.
async function fetchBriefs(timeout: number, cache: 'no-cache' | 'only-if-cached' = 'no-cache') {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
        const response = await fetch(PUBLIC_PATH['topic-briefs'], {
            cache, mode: 'same-origin', credentials: 'omit', redirect: 'error', signal: controller.signal,
        });
        if (!response.ok) return { board: null, retry: response.status === 408 || response.status >= 500, removed: [401, 403, 404, 410].includes(response.status) };
        const { board } = chooseBoard('topic-briefs', await response.json(), null);
        return { board, retry: !board };
    } catch {
        return { board: null, retry: true };
    } finally {
        clearTimeout(timer);
    }
}

async function appBriefs(): Promise<BridgeCallResult<SavedBoardResult>> {
    try {
        const app = await bridgeCall<SavedBoardResult>('/v1/bridge/boards/topic-briefs', undefined, 3500);
        return app.status === 'ok' && !app.result ? { status: 'error', message: '앱 저장본을 읽을 수 없습니다.' } : app;
    } catch {
        return { status: 'offline' };
    }
}

async function loadTopicBriefs(): Promise<BoardLoad> {
    const kind = 'topic-briefs';
    void syncBoardPreference();
    const [site, app] = await Promise.all([fetchBriefs(20_000), appBriefs()]);
    const appFailure = app.status === 'ok' ? null : app;
    if (site.removed && lastGood.get(kind)?.source === 'site') lastGood.delete(kind);
    const previous = lastGood.get(kind);
    let current = chooseBoard(kind, site.board, app.status === 'ok' && app.result.state === 'ready' ? app.result.board : null);
    if (previous && (!current.board || Date.parse(previous.generatedAt!) > Date.parse(current.generatedAt!))) {
        return { ...previous, appFailure, recovery: 'previous' };
    }
    let recovery: BoardLoad['recovery'];
    // Don't delay a usable result. Retry once only when there's nothing to show.
    if (!current.board && site.retry) {
        const retry = await fetchBriefs(10_000);
        current = chooseBoard(kind, retry.board, null);
        if (!current.board && retry.retry) {
            const cached = await fetchBriefs(1500, 'only-if-cached');
            if (cached.board && Date.now() - Date.parse(cached.board.builtAt) <= 7 * 86_400_000) {
                current = chooseBoard(kind, cached.board, null);
                recovery = 'cached';
            }
        }
    }
    if (current.board) lastGood.set(kind, current);
    return { ...current, appFailure, recovery: current.board ? recovery : 'unavailable' };
}

export async function loadSavedBoard(kind: BoardKind): Promise<BoardLoad> {
    if (kind === 'topic-briefs') {
        if (!briefRequest) briefRequest = loadTopicBriefs().finally(() => { briefRequest = null; });
        return briefRequest;
    }
    const [site, app] = await Promise.all([publicBoard(kind), bridgeCall<SavedBoardResult>(`/v1/bridge/boards/${kind}`, undefined, 3500)]);
    const current = chooseBoard(kind, site, app.status === 'ok' && app.result.state === 'ready' ? app.result.board : null);
    const previous = lastGood.get(kind);
    // Re-read validity (including the issue TTL); an offline retry must not replace a newer saved result.
    const supplementsFresh = kind !== 'issue-niche' || !previous?.supplementedIssues || (previous.board?.issues || []).every((issue: BoardRecord) =>
        issue.briefSource !== 'app' || (Number.isFinite(Date.parse(issue.briefGeneratedAt)) && Date.now() - Date.parse(issue.briefGeneratedAt) <= 48 * 3600000));
    const previousAt = Date.parse(previous?.generatedAt || '');
    const currentAt = Date.parse(current.generatedAt || '');
    const keepPrevious = previous && supplementsFresh && chooseBoard(kind, previous.board, null).board
        && (!current.board || previousAt > currentAt || (previousAt === currentAt && (previous.supplementedIssues || 0) > (current.supplementedIssues || 0)));
    const selected = keepPrevious ? previous : current;
    if (selected.board) lastGood.set(kind, selected);
    return {...selected, appFailure:app.status === 'ok' ? null : app};
}
let titleRequest: Promise<SavedBriefTitle[]> | null = null;
let titleExpires = 0;
export function loadSavedBriefTitles(): Promise<SavedBriefTitle[]> {
    if (!titleRequest || Date.now() >= titleExpires) {
        titleExpires = Date.now() + 30000;
        titleRequest = Promise.all([publicBoard('brief-titles'), bridgeCall<SavedBoardResult>('/v1/bridge/boards/brief-titles', undefined, 3500)])
            .then(([site, app]) => {
                const titles = mergeBriefTitles(site, app.status === 'ok' && app.result.state === 'ready' ? app.result.board : null);
                if (!titles.length) titleExpires = 0;
                return titles;
            }).catch(() => { titleExpires = 0; return []; });
    }
    return titleRequest;
}
export async function createAppBriefTitle(keyword: string) {
    const result = await bridgeCall<SavedBoardResult>('/v1/bridge/brief-titles', {method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({keyword})}, 300000);
    titleRequest = null;
    return result;
}
export function boardSourceNote(result: BoardChoice & Pick<BoardLoad, 'recovery'>): string {
    if (result.recovery === 'unavailable') return '공개 자료와 앱 저장본을 확인할 수 없습니다.';
    if (!result.source) return '공개 자료와 앱 저장 결과를 불러오지 못했습니다. 앱을 켠 뒤 다시 확인하세요.';
    const at = result.generatedAt ? new Date(result.generatedAt).toLocaleString('ko-KR', {timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}) : '';
    if (result.recovery === 'cached') return `브라우저에 남은 공개 저장본 · ${at} 생성 · 연결 후 다시 확인하세요.`;
    if (result.recovery === 'previous') return `마지막 정상 자료 · ${result.source === 'app' ? '이 PC의 앱' : '사이트 공개판'} · ${at} 생성 · 최신 여부를 다시 확인하세요.`;
    return result.source === 'app' ? `앱에서 가져온 결과 · ${at} 생성 · 이 PC에서 확인 중` : `사이트 공개 결과 · ${at} 생성${result.supplementedIssues ? ` · 누락된 이슈 브리프 ${result.supplementedIssues}건은 앱 저장본으로 보강` : ''}`;
}
