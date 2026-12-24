import { useEffect, useMemo, useState } from 'react';
import { measuredLabel } from '../../lib/affiliateNow.mjs';
import { bridgeGapTopics } from '../../lib/bridge';
import { loadUserKeys } from '../../lib/userKeys';
import { isNewToday, readYoutubeBoard, sellsGoods, spokenViews, YOUTUBE_KINDS, youtubeKind, type YoutubeBoard, type YoutubePick } from '../../lib/youtubePicks';
import { useEvidenceClock } from './useEvidenceClock';
import PickBoard, { DeepBoard, RowFigure } from './now/PickBoard';
import TrendingVideos from './now/TrendingVideos';
import YoutubeNowCard from './now/YoutubeNowCard';

const NONE: ReadonlySet<string> = new Set();
const MOST_JUDGED = 60;

/** Words the LEWORD app on this PC judged to be things one can buy. Quiet when the app is off: it only adds to the measured tags. */
function useGoodsVerdict(board: YoutubeBoard | null): ReadonlySet<string> {
    const [judged, setJudged] = useState(NONE);
    useEffect(() => {
        if (!board?.picks.length) return undefined;
        const key = `leaderspro.ytgap.goods.${board.collectedAt}`;
        try {
            const kept = localStorage.getItem(key);
            if (kept) { setJudged(new Set(JSON.parse(kept) as string[])); return undefined; }
        } catch { /* a broken cache is judged again */ }
        let alive = true;
        bridgeGapTopics(board.picks.slice(0, MOST_JUDGED).map((row) => row.keyword), String(loadUserKeys().aiProvider || '')).then((result) => {
            if (!alive || result.status !== 'ok') return;
            const goods = result.result.topics.filter((verdict) => verdict.shopping).map((verdict) => verdict.keyword);
            setJudged(new Set(goods));
            try { localStorage.setItem(key, JSON.stringify(goods)); } catch { /* the screen works without the cache */ }
        });
        return () => { alive = false; };
    }, [board]);
    return judged;
}

function YoutubeRow({ row }: { row: YoutubePick }) {
    const views = spokenViews(row.video.viewCount);
    return (
        <>
            <span className="pb-shot">{row.video.thumbnail && <img src={row.video.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer" />}</span>
            <span className="nw-row-word"><strong>{row.keyword}</strong><small>{[views && `조회 ${views}`, row.video.title].filter(Boolean).join(' · ')}</small></span>
            <RowFigure label="한 달 검색">{row.searchVolume.toLocaleString('ko-KR')}</RowFigure>
            <RowFigure label="이번 주 새 글">{row.weekPosts ?? '–'}</RowFigure>
            <RowFigure label="쌓인 글">{row.documentCount.toLocaleString('ko-KR')}</RowFigure>
        </>
    );
}

/** Words people started to search because of a video, with few new posts this week. Collected by scripts/youtube-gap.mjs. */
export default function YoutubeTab({ onAnalyze }: { onAnalyze: (keyword: string) => void }) {
    const [board, setBoard] = useState<YoutubeBoard | null>(null);
    const [failed, setFailed] = useState(false);
    const now = useEvidenceClock();
    const judged = useGoodsVerdict(board);
    useEffect(() => {
        let alive = true;
        fetch('/data/youtube-gap.json', { cache: 'no-store' })
            .then((response) => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
            .then((json) => { if (alive) setBoard(readYoutubeBoard(json)); })
            .catch(() => { if (alive) setFailed(true); });
        return () => { alive = false; };
    }, []);
    const picks = board?.picks ?? [];
    const groups = useMemo(() => {
        const fresh = picks.filter((row) => isNewToday(row, now)).length;
        return [
            ...(fresh > 0 && fresh < picks.length ? [{ name: '오늘 새로 나온 것', has: (row: YoutubePick) => isNewToday(row, now) }] : []),
            { name: '상품 소개하기 좋은 것', has: (row: YoutubePick) => sellsGoods(row, judged) },
            ...YOUTUBE_KINDS.map((name) => ({ name, has: (row: YoutubePick) => youtubeKind(row) === name })),
        ];
    }, [picks, judged, now]);
    const measured = measuredLabel(board?.collectedAt ?? '', now);
    if (!board && !failed) return <section className="nw nw-wait" aria-busy="true"><h1>유튜브 급상승 글감</h1><p>지금 뜨는 영상에서 고른 글감을 가져오는 중입니다.</p></section>;
    if (picks.length === 0) {
        return (
            <section className="nw nw-wait">
                <h1>유튜브 급상승 글감</h1>
                <p>{failed ? '글감을 가져오지 못했습니다. 잠시 뒤 새로고침해 주세요.' : '지금은 새로 고른 글감이 없습니다. 글 수를 다시 세는 대로 한 시간 안팎으로 채워집니다.'} 그동안 지금 뜨는 영상을 볼 수 있습니다.</p>
                <TrendingVideos now={now} />
            </section>
        );
    }
    return (
        <>
            <PickBoard
                id="youtube-now" title="유튜브 급상승 글감" items={picks} keyOf={(row) => row.keyword} groups={groups} groupLabel="글감 종류" pictured
                lead={<>뜨는 영상을 보고 사람들이 네이버에서 찾는 말입니다. 많이 찾는데 이번 주 새 글이 적은 것부터 놓았습니다. <span className={measured.old ? 'is-old' : ''}>{measured.text}</span></>}
                renderRow={(row) => <YoutubeRow row={row} />}
                renderCard={(row) => <YoutubeNowCard key={row.keyword} row={row} now={now} judged={judged} onAnalyze={onAnalyze} />}
            />
            <DeepBoard label="지금 뜨는 영상 모두 보기"><TrendingVideos now={now} /></DeepBoard>
        </>
    );
}
