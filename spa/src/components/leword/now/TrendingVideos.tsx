import { useEffect, useState } from 'react';
import { fetchYoutubeTrending } from '../../../lib/keywordApi';
import { spokenDays, spokenViews, watchUrl, type YoutubeVideo } from '../../../lib/youtubePicks';

const STEP = 12;
const SKIP = /^(?:web-drama|prank|house-world)$/;
const korean = (video: YoutubeVideo) => /[가-힣]{2}/.test(video.title) && !SKIP.test(video.genre ?? '');

/** The videos themselves, for a visitor who wants to look for a word alone. Our own hourly board; the own-key button asks YouTube now. */
export default function TrendingVideos({ now }: { now: number }) {
    const [videos, setVideos] = useState<YoutubeVideo[] | null>(null);
    const [shown, setShown] = useState(STEP);
    const [note, setNote] = useState('');
    const [asking, setAsking] = useState(false);
    useEffect(() => {
        let alive = true;
        fetch('/data/youtube-rising.json').then((response) => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
            .then((board) => { if (alive) setVideos(((board.items ?? []) as YoutubeVideo[]).filter(korean)); })
            .catch(() => { if (alive) setVideos([]); });
        return () => { alive = false; };
    }, []);
    const askNow = async () => {
        setAsking(true); setNote('');
        const result = await fetchYoutubeTrending();
        setAsking(false);
        if (result.ok && result.data?.videos?.length) { setVideos(result.data.videos.filter(korean)); setShown(STEP); setNote('방금 내 유튜브 키로 다시 가져왔습니다.'); return; }
        setNote(result.error === 'needs-keys' ? '「내 API 키」에 유튜브 키를 넣으면 지금 바로 가져옵니다.' : result.message || '가져오지 못했습니다. 잠시 뒤 다시 눌러 주세요.');
    };
    if (videos === null) return <p>영상을 가져오는 중입니다.</p>;
    return (
        <div className="nw pb-videos">
            {videos.length === 0 && <p>영상 목록을 가져오지 못했습니다. 아래 단추로 직접 가져올 수 있습니다.</p>}
            <ul>
                {videos.slice(0, shown).map((video) => (
                    <li key={video.videoId}>
                        <a href={watchUrl(video)} target="_blank" rel="noreferrer">
                            <span className="pb-shot">{video.thumbnail && <img src={video.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer" />}</span>
                            <strong>{video.title}</strong>
                        </a>
                        <small>{[video.channel, video.viewCount && `조회 ${spokenViews(video.viewCount)}`, spokenDays(video.publishedAt, now)].filter(Boolean).join(' · ')}</small>
                    </li>
                ))}
            </ul>
            <div className="nw-more">
                {videos.length > shown && <button type="button" onClick={() => setShown(shown + STEP)}>영상 {Math.min(STEP, videos.length - shown)}개 더 보기</button>}
                <button type="button" disabled={asking} onClick={() => void askNow()}>{asking ? '가져오는 중' : '내 유튜브 키로 지금 다시 가져오기'}</button>
            </div>
            <p role="status">{note}</p>
        </div>
    );
}
