import { useState } from 'react';
import { articlePrompt, buildArticleGuide } from '../../lib/articleGuide';
import { expansionTier } from '../../lib/expansionTier';
import { formatCount, getStoredLicense, setStoredLicense } from '../../lib/keywordApi';
import { ledgerNote } from '../../lib/postCounts.mjs';
import { betterWord, rankNextWords, standingOf } from '../../lib/keywordVerdict';
import AnalyzeSearch from './analyze/AnalyzeSearch';
import AnalyzeStart from './analyze/AnalyzeStart';
import IdeasList from './analyze/IdeasList';
import MeasuringCard from './analyze/MeasuringCard';
import NextWords from './analyze/NextWords';
import VerdictCard from './analyze/VerdictCard';
import WordTables from './analyze/WordTables';
import useKeywordAnalysis from './analyze/useKeywordAnalysis';
import { ErrorNote, UsageBar } from './LewordShared';
import { DeepBoard } from './now/PickBoard';
import ArticleGuide from './shared/ArticleGuide';
import KeySetupNote from './shared/KeySetupNote';
import TrendCsvPanel from './TrendCsvPanel';
import './now/now.css';
import './now/picks.css';
import './analyze/analyze.css';

/**
 * 키워드 분석 — "이 말로 써도 되나"에 한 줄로 답하고, 안 되면 대신 쓸 말로 데려간다.
 * 화면의 값은 전부 방금 잰 것이고 계산은 검색 ÷ 쌓인 글 하나다. 점수 · 예상 유입은 만들지 않는다.
 */
export default function AnalyzeTab({ initialKeyword }: { initialKeyword: string }) {
    const at = useKeywordAnalysis(initialKeyword);
    const { error, result, titles, docs, many } = at;
    const [mode, setMode] = useState<'one' | 'csv'>('one');
    const [licenseOpen, setLicenseOpen] = useState(false);
    const [licenseInput, setLicenseInput] = useState(getStoredLicense());

    const measured = at.words.map((word) => ({ ...word, docs: docs[word.keyword], many: many.has(word.keyword), titles: titles[word.keyword] }));
    // While the counts are still coming the list keeps one order; it is sorted once, when they are in.
    const ranked = rankNextWords(measured);
    const listed = at.docsBusy ? measured.map((word) => ranked.find((row) => row.keyword === word.keyword)!) : ranked;
    const standing = result ? standingOf({ keyword: result.keyword, volume: result.measured.searchVolume, docs: result.measured.documentCount, many: result.measured.manyPosts, titles: titles[result.keyword] }) : 'unknown';

    const guideRelated = at.words.filter((row) => row.tier === 1 && !row.drifted).slice(0, 8).map((row) => row.keyword);
    const guide = result && !at.loading ? {
        keyword: result.keyword,
        related: guideRelated,
        comparisons: [result.keyword, ...guideRelated].map((query) => ({ query, titles: titles[query] })),
        questions: at.questions.map((q) => q.title).filter((title) => expansionTier(title, result.keyword) === 1).slice(0, 5),
        titles: at.ideas.list?.flatMap((idea) => [idea.seo, idea.home]) ?? [],
    } : null;
    const guideText = () => {
        if (!guide) return '';
        const plan = buildArticleGuide(guide);
        return articlePrompt(plan, (plan.titles.length ? plan.titles : plan.drafts)[0]);
    };
    const dig = (keyword: string) => { at.dig(keyword); document.getElementById('analyze-top')?.scrollIntoView({ block: 'start' }); };

    return (
        <div className="nw pb an" id="analyze-top">
            <header className="nw-head an-head">
                <h1>키워드 분석</h1>
                <div className="an-modes" role="tablist" aria-label="분석 방식">
                    <button type="button" role="tab" aria-selected={mode === 'one'} onClick={() => setMode('one')}>말 하나</button>
                    <button type="button" role="tab" aria-selected={mode === 'csv'} onClick={() => setMode('csv')}>트렌드 CSV 여러 개</button>
                </div>
            </header>
            {mode === 'csv' ? <TrendCsvPanel /> : (
                <>
                    <AnalyzeSearch value={at.keyword} busy={at.loading} onChange={at.setKeyword} onSubmit={() => at.start(at.keyword)} />
                    {at.trail.length > 0 && result && (
                        <p className="an-trail">{at.trail.map((step) => <button key={step} type="button" onClick={() => at.back(step)}>{step}</button>)}<b>{at.loading ? at.asked : result.keyword}</b></p>
                    )}
                    {/* No key registered: say which key to register and where, never "service is being prepared" (owner 2026-12-15). */}
                    {error.code === 'needs-setup' ? <KeySetupNote purpose="analyze" />
                        : <ErrorNote error={error.code} message={error.message} missing={error.missing} onLicense={() => setLicenseOpen(true)} />}
                    {licenseOpen && (
                        <div className="lw-license">
                            <label htmlFor="lw-license-input">라이선스 코드</label>
                            <div>
                                <input id="lw-license-input" value={licenseInput} onChange={(event) => setLicenseInput(event.target.value)} placeholder="구매 시 발급된 코드" />
                                <button type="button" onClick={() => { setStoredLicense(licenseInput.trim()); setLicenseOpen(false); void at.run(at.keyword); }}>확인</button>
                            </div>
                            <small>코드는 이 브라우저에만 저장되며 조회할 때 서버가 대조합니다.</small>
                        </div>
                    )}
                    {at.loading && <MeasuringCard keyword={at.asked} titles={titles[at.asked]} />}
                    {!at.loading && !result && !error.code && <AnalyzeStart onPick={at.start} />}
                    {!at.loading && result && guide && (
                        <>
                            <VerdictCard
                                result={result} board={at.boardRow} standing={standing} titles={titles[result.keyword]} titlesBusy={at.titlesBusy}
                                better={at.docsBusy ? null : betterWord(standing, ranked)} ideas={at.ideas} guideText={guideText} onDig={dig} onIdeas={() => void at.makeIdeas()}
                            />
                            {at.ideas.status === 'done' && at.ideas.list && <IdeasList ideas={at.ideas.list} />}
                            <NextWords key={result.keyword} rows={listed} busy={at.docsBusy} done={at.extraDone} onDig={dig} />
                            {at.questions.length > 0 && (
                                <section className="an-ask" aria-labelledby="an-ask-title">
                                    <h2 id="an-ask-title">사람들이 지식인에 묻는 것</h2>
                                    <ul>
                                        {at.questions.slice(0, 5).map((q) => (
                                            <li key={q.link}><a href={q.link} target="_blank" rel="noreferrer">{q.title}</a>{typeof q.views === 'number' && <small>조회 {formatCount(q.views)}{typeof q.answers === 'number' ? ` · 답변 ${q.answers}` : ''}</small>}</li>
                                        ))}
                                    </ul>
                                </section>
                            )}
                            <details className="nw-old" key={`guide-${result.keyword}`}><summary>글 쓰는 순서와 넣을 내용 보기</summary><ArticleGuide {...guide} /></details>
                            {ranked.length > 0 && (
                                <DeepBoard label={`잰 말 ${ranked.length}개를 표로 보기`}>
                                    <WordTables keyword={result.keyword} words={ranked} related={result.related} docs={docs} many={many} titles={titles} onDig={dig} />
                                </DeepBoard>
                            )}
                        </>
                    )}
                    {result && ledgerNote() && <p className="nw-note">{ledgerNote()}</p>}
                    <UsageBar usage={at.usage} />
                </>
            )}
        </div>
    );
}
