import { postsText, roomSentence, sellsGoods, spokenDays, spokenViews, watchUrl, weekText, youtubeHomeGuide, youtubeSearchGuide, type YoutubePick } from '../../../lib/youtubePicks';
import { countedOn } from '../../../lib/homeKeywordBriefing';
import KeywordGraph from '../shared/KeywordGraph';
import AppTitles from './AppTitles';
import CopyButton from './CopyButton';
import VideoShot from './VideoShot';

interface Props { row: YoutubePick; now: number; judged: ReadonlySet<string>; onAnalyze: (keyword: string) => void }
const count = (value: number) => value.toLocaleString('ko-KR');

/** One word opened: how many look for it against how much was written, the video it came from, and the guides. */
export default function YoutubeNowCard({ row, now, judged, onAnalyze }: Props) {
    const { video, keyword } = row;
    const views = spokenViews(video.viewCount);
    const next = (row.expansions ?? []).filter((word) => word !== keyword).slice(0, 6);
    return (
        <div className="nw-card is-video">
            <div className="nw-card-copy">
                <h2>{keyword}</h2>
                <p className="nw-proof">{roomSentence(row)}</p>
                <dl className="nw-facts">
                    <div><dt>한 달 검색</dt><dd>{count(row.searchVolume)}</dd></div>
                    {typeof row.weekPosts === 'number' && <div><dt>이번 주 새 글</dt><dd>{weekText(row)}</dd></div>}
                    <div><dt>쌓인 블로그 글</dt><dd>{postsText(row)}{row.docsAt && <small> ({countedOn(row)})</small>}</dd></div>
                    <div><dt>검색 추이</dt><dd><KeywordGraph keyword={keyword} /></dd></div>
                </dl>
                {sellsGoods(row, judged) && <p className="nw-tags"><span>상품을 함께 소개하기 좋은 말</span></p>}
                {next.length > 0 && (
                    <div className="nw-issue">
                        <p>이어서 찾는 말</p>
                        <div className="nw-issue-row">{next.map((word) => <button key={word} type="button" onClick={() => onAnalyze(word)}>{word}</button>)}</div>
                    </div>
                )}
                <div className="nw-actions">
                    <CopyButton className="is-main" done="붙여 넣으세요" text={() => youtubeSearchGuide(row)}>검색용 글쓰기 지침 복사</CopyButton>
                    <CopyButton className="is-main" done="붙여 넣으세요" text={() => youtubeHomeGuide(row)}>홈판용 글쓰기 지침 복사</CopyButton>
                    <CopyButton done="복사됨" text={() => keyword}>키워드 복사</CopyButton>
                    <a href={`https://search.naver.com/search.naver?query=${encodeURIComponent(keyword)}`} target="_blank" rel="noreferrer">네이버 첫 화면 보기 ↗</a>
                    <button type="button" onClick={() => onAnalyze(keyword)}>키워드 분석</button>
                </div>
                <details className="pb-fold">
                    <summary>리워드 앱으로 제목 만들기</summary>
                    <AppTitles keyword={keyword} context={video.title} />
                </details>
            </div>
            <figure className="pb-video">
                <VideoShot video={video} />
                <figcaption>
                    <a href={watchUrl(video)} target="_blank" rel="noreferrer">{video.title} ↗</a>
                    <small>{[video.channel, views && `조회 ${views}`, `${spokenDays(video.publishedAt, now)} 올라옴`].filter(Boolean).join(' · ')}</small>
                </figcaption>
            </figure>
        </div>
    );
}
