import { useEffect, useRef, useState } from 'react';
import { fetchRankByTabs, type TabRank } from '../../../lib/keywordApi';
import { RowFigure } from '../now/PickBoard';
import KeywordGraph from '../shared/KeywordGraph';
import type { Patient } from './useDoctor';

type Result = NonNullable<Awaited<ReturnType<typeof fetchRankByTabs>>['data']>;
const TABS = [{ id: 'all', label: '통합검색' }, { id: 'blog', label: '블로그' }, { id: 'web', label: '웹사이트' }] as const;
const STEP = 5;
const SECTION_VERSION = 3;

/** Titles come back with their HTML entities. A parsed text node is never run as markup. */
const plain = (text: string) => new DOMParser().parseFromString(text, 'text/html').body.textContent ?? text;
const named = (tabs: ReadonlyArray<{ label: string }>) => tabs.map(({ label }) => label).join(' · ');

function verdict(tabs: Record<string, TabRank>): string {
    const seen = TABS.filter(({ id }) => tabs[id]?.rank);
    const missed = TABS.filter(({ id }) => !tabs[id]);
    const absent = TABS.filter(({ id }) => tabs[id] && !tabs[id].rank);
    if (seen.length) return `${seen.map(({ id, label }) => `${label} ${tabs[id]!.rank}위`).join(', ')}입니다.`;
    if (!missed.length) return '이 말로는 세 곳 모두에 없습니다.';
    return absent.length ? `${named(absent)}에는 없습니다. ${named(missed)}는 이번에 못 쟀습니다.` : '검색 화면이 열리지 않아 이번에는 못 쟀습니다.';
}

const rankText = (value: TabRank | undefined) => (!value ? '못 잼' : value.rank ? `${value.rank}위` : '없음');
const tabUrl = (tab: string, query: string) => `https://search.naver.com/search.naver?${tab === 'all' ? '' : `ssc=tab.${tab}.all&`}query=${encodeURIComponent(query)}`;
/** The blocks of the results page from top to bottom. null = the page could not be read, which is not "no blocks". */
const blocksOf = (tabs: Record<string, TabRank>) => (tabs.all?.sectionMarkerVersion === SECTION_VERSION && Array.isArray(tabs.all.sections) ? tabs.all.sections : null);

export interface PostAsk { link: string; query: string }

/** One post, three result pages: the same post can stand third among blogs and be absent from the main page. */
export default function PostRank({ ask, onDoctor }: { ask: PostAsk; onDoctor: (patient: Patient) => void }) {
    const [link, setLink] = useState(ask.link);
    const [query, setQuery] = useState(ask.query);
    const [result, setResult] = useState<Result | null>(null);
    const [busy, setBusy] = useState(false);
    const [note, setNote] = useState('');
    const [shown, setShown] = useState(STEP);
    const turn = useRef(0);

    const measure = async (word: string, address: string) => {
        if (!address.trim()) { setNote('글 주소를 넣어 주세요.'); return; }
        const mine = ++turn.current;
        setBusy(true);
        setNote('');
        const response = await fetchRankByTabs(word.trim(), address.trim());
        if (mine !== turn.current) return;
        setBusy(false);
        setShown(STEP);
        if (response.ok && response.data) setResult(response.data);
        else setNote(response.message || '순위를 재지 못했습니다. 잠시 뒤 다시 눌러 주세요.');
    };
    // A post sent from the list is measured at once.
    useEffect(() => {
        if (!ask.link) return;
        setLink(ask.link); setQuery(ask.query);
        void measure(ask.query, ask.link);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [ask]);

    const words = [...(result?.candidates ?? [])].sort((a, b) => (a.bestRank ?? 999) - (b.bestRank ?? 999) || (b.volume ?? 0) - (a.volume ?? 0));
    const caught = words.filter((word) => word.bestRank !== null).length;
    const measured = words.filter((word) => TABS.some(({ id }) => word.tabs?.[id])).length;
    const blocks = result ? blocksOf(result.tabs) : null;
    const doctor = () => {
        if (!result?.postTitle) return;
        const measured = result.tabs.blog || result.tabs.all;
        onDoctor({ title: plain(result.postTitle), link: result.link, kwQuery: result.query, kwRank: measured ? measured.rank : null, titleRank: null, titleRankMeasured: false });
    };
    return (
        <>
            <form className="an-search rk-two" onSubmit={(event) => { event.preventDefault(); void measure(query, link); }}>
                <input type="text" inputMode="url" value={link} onChange={(event) => setLink(event.target.value)} placeholder="글 주소" aria-label="순위를 볼 글 주소" />
                <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="검색어 (비우면 글에서 찾음)" aria-label="확인할 검색어" />
                <button type="submit" disabled={busy || !link.trim()}>{busy ? '재는 중…' : '재 보기'}</button>
            </form>
            {note && <p className="nw-note" role="alert">{note}</p>}
            {busy && <p className="an-wait" role="status">{query.trim() ? '검색 화면 세 곳에서 자리를 세는 중입니다.' : '글 제목에서 검색어를 찾아 하나씩 재는 중입니다. 30초쯤 걸립니다.'}</p>}
            {!result && !busy && !note && <p className="an-wait">글 주소만 넣으면 제목에서 검색어를 찾아 통합검색 · 블로그 · 웹사이트 순위를 따로 재 드립니다. 로그인하지 않은 PC 화면이 기준입니다.</p>}
            {result && !busy && (
                <>
                    <div className="nw-card is-wide rk-card">
                        <div className="nw-card-copy">
                            <h2>{result.query}</h2>
                            <p className="an-verdict">{verdict(result.tabs)}</p>
                            {result.postTitle && <p className="nw-proof">{plain(result.postTitle)}</p>}
                            <div className="rk-tabs">
                                {TABS.map(({ id, label }) => <a key={id} className={result.tabs[id]?.rank ? 'is-on' : ''} href={tabUrl(id, result.query)} target="_blank" rel="noreferrer"><span>{label} ↗</span><b>{rankText(result.tabs[id])}</b></a>)}
                            </div>
                            {blocks && blocks.length > 0 && <p className="rk-blocks"><b>통합검색에 나오는 순서</b> {blocks.join(' → ')}</p>}
                            <div className="nw-actions">
                                <button type="button" className="is-main" onClick={doctor} disabled={!result.postTitle}>고칠 점 보기</button>
                                <button type="button" onClick={() => void measure(result.query, result.link)}>고친 뒤 다시 재기</button>
                                <a href={result.link} target="_blank" rel="noreferrer">글 열기 ↗</a>
                            </div>
                        </div>
                    </div>
                    {words.length > 1 && (
                        <section className="nw pb rk-words" aria-labelledby="rk-words-title">
                            <header className="nw-head"><h2 id="rk-words-title">{caught ? <>이 글이 잡힌 말 <b>{caught}</b></> : '아직 잡힌 말이 없습니다'}</h2><p>제목에서 뽑은 말 {words.length}개 가운데 {measured}개를 쟀습니다.</p></header>
                            <ol className="nw-list">
                                {words.slice(0, shown).map((word) => (
                                    <li key={word.keyword} className="nw-row">
                                        <span className="nw-row-word"><strong>{word.keyword} <KeywordGraph keyword={word.keyword} /></strong><small>{typeof word.volume === 'number' ? `한 달 ${word.volume.toLocaleString('ko-KR')}번` : '검색량 자료 없음'}{blocksOf(word.tabs)?.length ? ` · ${blocksOf(word.tabs)!.slice(0, 4).join(' → ')}` : ''}</small></span>
                                        {TABS.map(({ id, label }) => <RowFigure key={id} label={label}>{rankText(word.tabs?.[id])}</RowFigure>)}
                                    </li>
                                ))}
                            </ol>
                            {words.length > shown && <div className="nw-more"><button type="button" onClick={() => setShown(words.length)}>{words.length}개 모두 보기</button></div>}
                        </section>
                    )}
                </>
            )}
        </>
    );
}
