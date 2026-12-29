import { goldenIndex } from '../../../lib/goldenIndex';
import { countedOn } from '../../../lib/homeKeywordBriefing';
import { formatCount, formatPosts, type KeywordAnalysis } from '../../../lib/keywordApi';
import { STANDING_HEADLINE, verdictReason, type RankedWord, type Standing } from '../../../lib/keywordVerdict';
import CopyButton from '../now/CopyButton';
import { naverSearchUrl } from '../preemptionMeta';
import KeywordGraph from '../shared/KeywordGraph';
import TitlesPhone from './TitlesPhone';
import type { BoardJoinRow, Ideas } from './useKeywordAnalysis';

interface Props {
    result: KeywordAnalysis;
    board: BoardJoinRow | null;
    standing: Standing;
    titles?: string[];
    titlesBusy: boolean;
    better: RankedWord | null;
    ideas: Ideas;
    guideText: () => string;
    onDig: (keyword: string) => void;
    onIdeas: () => void;
}

/** The answer first, then the figures it came from, then what to do with it. */
export default function VerdictCard({ result, board, standing, titles, titlesBusy, better, ideas, guideText, onDig, onIdeas }: Props) {
    const { keyword, measured, trend } = result;
    const index = goldenIndex(measured.searchVolume, measured.documentCount);
    const why = board?.whySearch;
    return (
        <div className="nw-card an-card">
            <div className="nw-card-copy">
                <h2>{keyword}</h2>
                <p className="an-verdict">{STANDING_HEADLINE[standing]}</p>
                <p className="nw-proof">{verdictReason({ volume: measured.searchVolume, docs: measured.documentCount, many: measured.manyPosts, titles, keyword })}</p>
                {better && (
                    <button type="button" className="an-better" onClick={() => onDig(better.keyword)}>
                        <span>대신 이 말이 낫습니다</span>
                        <strong>{better.keyword}</strong>
                        <small>한 달 {formatCount(better.searchVolume)}번 · 쌓인 글 {formatCount(better.docs ?? null)}개</small>
                    </button>
                )}
                <dl className="nw-facts">
                    <div><dt>한 달 검색</dt><dd>{formatCount(measured.searchVolume)}<small>휴대폰 {formatCount(measured.searchVolumeMobile)} · PC {formatCount(measured.searchVolumePc)}</small></dd></div>
                    <div><dt>쌓인 블로그 글</dt><dd>{formatPosts(measured.documentCount, measured.manyPosts)}{measured.docsAt && <small>{countedOn({ docsAt: measured.docsAt })}</small>}</dd></div>
                    {index && <div><dt>황금지수</dt><dd>{index.ratio! < 0.1 ? index.ratio!.toFixed(2) : index.ratio!.toFixed(1)}<small>{index.label} · 검색 ÷ 쌓인 글</small></dd></div>}
                    <div><dt>지식인 질문</dt><dd>{formatPosts(measured.kinCount, measured.manyQuestions)}</dd></div>
                    <div><dt>광고 경쟁</dt><dd>{measured.competition || '—'}{typeof board?.serp?.adCount === 'number' && <small>첫 화면 광고 {board.serp.adCount}개</small>}</dd></div>
                    {board?.openSlot ? <div><dt>빈자리</dt><dd>{board.openSlot}위<small>황금키워드에서 확인</small></dd></div> : null}
                </dl>
                <div className="an-trend">
                    {trend && trend.series.length >= 2
                        ? <KeywordGraph keyword={keyword} series={trend.series} monthlyVolume={measured.searchVolume ?? null} height={64} />
                        : <KeywordGraph keyword={keyword} />}
                </div>
                {why?.text && (
                    <div className="pb-quote">
                        <strong>왜 지금 찾나</strong> {why.text}
                        {why.basis && !/근거 부족/.test(why.basis) && <small> {why.basis}</small>}
                    </div>
                )}
                <div className="nw-actions">
                    <CopyButton className="is-main" text={guideText} done="복사했습니다. AI에 붙여 넣으세요">글쓰기 지침 복사</CopyButton>
                    <button type="button" onClick={onIdeas} disabled={ideas.status === 'loading'}>
                        {ideas.status === 'loading' ? '만드는 중…' : ideas.status === 'done' ? '제목 다시 받기' : '글감·제목 만들기'}
                    </button>
                    <a href={naverSearchUrl(keyword)} target="_blank" rel="noreferrer">네이버에서 보기 ↗</a>
                    <CopyButton text={() => keyword}>검색어 복사</CopyButton>
                </div>
                {ideas.status === 'error' && <p className="an-ideas-err" role="alert">{ideas.message}</p>}
            </div>
            <TitlesPhone key={keyword} keyword={keyword} titles={titles} busy={titlesBusy} />
        </div>
    );
}
