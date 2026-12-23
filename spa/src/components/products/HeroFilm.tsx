import InViewClip from '../motion/InViewClip';

/**
 * The All in one short cut, shown on /products beside the price comparison, below the first screen.
 * It fills its column and reuses the shared screenshot frame (.pp-shot).
 */
const BASE = '/videos/pricing-showcase/site-allinone-short';

export default function HeroFilm() {
    return (
        <>
            <style>{`
.pp-hero-copy .pp-hero-film { max-width:640px; margin:0 0 16px; }
.pp-hero-film .pp-hero-film-clip { display:block; width:100%; height:auto; aspect-ratio:16 / 9; object-fit:cover; background:#0b0c0e; cursor:pointer; }
`}</style>
            <figure className="pp-shot pp-hero-film">
                <InViewClip className="pp-hero-film-clip" src={`${BASE}.mp4`} poster={`${BASE}.jpg`} label="All in one 소개 영상" />
                <figcaption>실제 화면으로 만든 소개 영상 · 소리 없음</figcaption>
            </figure>
        </>
    );
}
