import { useState } from 'react';
import type { YoutubeVideo } from '../../../lib/youtubePicks';

/** The picture until it is pressed, then the player in its place. Only this one plays. */
export default function VideoShot({ video }: { video: YoutubeVideo }) {
    const [playing, setPlaying] = useState(false);
    if (playing) {
        return (
            <span className={`pb-shot${video.form === 'short' ? ' is-tall' : ''}`}>
                <iframe src={`https://www.youtube-nocookie.com/embed/${video.videoId}?autoplay=1`} title={video.title} allow="accelerometer; autoplay; encrypted-media; picture-in-picture" allowFullScreen />
            </span>
        );
    }
    return (
        <button type="button" className="pb-shot pb-play" onClick={() => setPlaying(true)} aria-label={`${video.title} 재생`}>
            {video.thumbnail && <img src={video.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer" />}
            <span aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z" /></svg></span>
        </button>
    );
}
