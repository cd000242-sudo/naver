import { useMemo, useState, useSyncExternalStore } from 'react';
import { auditView, continueBlog, forgetBlog, measureAgain, measureBlog, POSTS_STEP, stopBlog, subscribeAudit } from '../../lib/blogAuditRun';
import { bestWord, savedBlogUrl, type AuditRow } from '../../lib/rankAudit';
import { loadHistory, seoulDay } from '../../lib/rankHistory';
import { DeepBoard } from './now/PickBoard';
import PostDoctor from './rank/PostDoctor';
import PostRank, { type PostAsk } from './rank/PostRank';
import RankList from './rank/RankList';
import RankSummary from './rank/RankSummary';
import RankTable from './rank/RankTable';
import useDoctor from './rank/useDoctor';
import './now/now.css';
import './now/picks.css';
import './analyze/analyze.css';
import './rank/rank.css';

/**
 * 노출 추적 — 블로그 주소 하나로, 내 글이 사람들이 찾는 말에서 몇 위인지 재고 지난번과 견준다.
 * 순위는 블로그 탭 100위 안에서 직접 센 것이고, 못 잰 것은 못 쟀다고 적는다.
 */
export default function RankTab({ initialKeyword, onAnalyze }: { initialKeyword: string; onAnalyze?: (keyword: string) => void }) {
    const { audit, phase, error, more } = useSyncExternalStore(subscribeAudit, auditView, auditView);
    const [mode, setMode] = useState<'blog' | 'post'>('blog');
    const [url, setUrl] = useState(savedBlogUrl);
    const [ask, setAsk] = useState<PostAsk>({ link: '', query: initialKeyword });
    const doctor = useDoctor();
    const now = Date.now();
    const day = seoulDay(now);
    // Read again whenever a row lands: that is when a mark is written.
    const history = useMemo(loadHistory, [audit]);
    const busy = phase !== 'idle';

    const examine = (row: AuditRow) => {
        const word = bestWord(row);
        const second = row.words.find((item) => item !== word);
        void doctor.examine({
            title: row.title, link: row.link, platform: audit?.platform, kwQuery: word?.word, kwRank: word?.rank ?? null,
            extQuery: second?.word, extRank: second?.rank ?? null, titleRank: row.titleRank, titleRankMeasured: row.titleChecked, engines: row.engines ?? null,
        });
    };
    const askTabs = (row: AuditRow) => { setAsk({ link: row.link, query: bestWord(row)?.word ?? '' }); setMode('post'); };

    return (
        <div className="nw pb rk">
            <header className="nw-head an-head">
                <h1>노출 추적</h1>
                <div className="an-modes" role="tablist" aria-label="추적 방식">
                    <button type="button" role="tab" aria-selected={mode === 'blog'} onClick={() => setMode('blog')}>블로그 전체</button>
                    <button type="button" role="tab" aria-selected={mode === 'post'} onClick={() => setMode('post')}>글 하나</button>
                </div>
            </header>
            {mode === 'post' ? <PostRank ask={ask} onDoctor={(patient) => void doctor.examine(patient)} /> : (
                <>
                    <form className="an-search" onSubmit={(event) => { event.preventDefault(); void measureBlog(url); }}>
                        <input type="text" inputMode="url" value={url} onChange={(event) => setUrl(event.target.value)} placeholder="blog.naver.com/내아이디" aria-label="점검할 블로그 주소" />
                        <button type="submit" disabled={busy || !url.trim()}>{busy ? '재는 중…' : '재 보기'}</button>
                    </form>
                    {error && <p className="nw-note" role="alert">{error}</p>}
                    {!audit && (
                        <div className="nw-card is-wide rk-card">
                            <div className="nw-card-copy">
                                <h2>{phase === 'list' ? '발행한 글을 가져오는 중입니다' : '내 글, 지금 몇 위에 있을까요?'}</h2>
                                <p className="nw-proof">블로그 주소만 넣으면 최근 글 {POSTS_STEP}개에서 사람들이 찾는 말을 골라 순위를 재고, 조금만 고치면 첫 화면에 갈 글부터 알려 드립니다. 다음에 다시 재면 오르고 내린 것도 보입니다.</p>
                                <p className="rk-when">네이버 블로그 · 티스토리 · 워드프레스 · 블로그스팟</p>
                            </div>
                        </div>
                    )}
                    {audit && (
                        <>
                            <RankSummary audit={audit} phase={phase} more={more} history={history} day={day} now={now}
                                onAgain={() => void measureBlog(audit.url, Math.max(POSTS_STEP, audit.rows.length))} onMore={() => void measureBlog(audit.url, audit.rows.length + POSTS_STEP, false)}
                                onContinue={() => void continueBlog()} onStop={stopBlog} />
                            <RankList rows={audit.rows} history={history} day={day} busy={busy} onDoctor={examine} onTabs={askTabs} onAgain={(link) => void measureAgain(link)} onAnalyze={onAnalyze} />
                            <DeepBoard label={`글 ${audit.rows.length}개를 표로 보기`}>
                                <RankTable rows={audit.rows} />
                                <div className="nw-more"><button type="button" onClick={forgetBlog} disabled={busy}>이 블로그 기록 지우기</button></div>
                            </DeepBoard>
                        </>
                    )}
                </>
            )}
            {doctor.patient && <PostDoctor patient={doctor.patient} finding={doctor.finding} onClose={doctor.close} />}
        </div>
    );
}
