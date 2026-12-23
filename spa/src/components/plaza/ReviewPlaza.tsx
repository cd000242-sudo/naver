import { useMemo, useRef, type ReactNode } from 'react';
import { reviewLines } from '../../lib/plaza.mjs';
import CrowdCanvas from '../home/CrowdCanvas';
import '../home/CrowdStage.css';
import './plaza.css';
import { useTurns } from './useTurns';

const LINE_MS = 5000;

type Props = {
    /** Published reviews as the page lists them; the crowd is exactly this many people. */
    reviews: readonly { author: string; text: string }[];
    children: ReactNode;
};

/** First screen of /reviews: one person for every published review, and their own opening lines on the sheet. */
function ReviewPlaza({ reviews, children }: Props) {
    const lines = useMemo(() => reviewLines(reviews), [reviews]);
    const paperRef = useRef<HTMLDivElement>(null);
    const { index, choose, hold, rootRef } = useTurns(lines.length, LINE_MS);
    const line = lines[index];
    const count = reviews.length;

    return (
        <section ref={rootRef} className="cs pz" aria-labelledby="reviews-title">
            <div className="cs-inner">
                <div className="cs-copy">{children}</div>
                <div className="cs-stage" {...hold}>
                    {count > 0 && <CrowdCanvas count={count} seed={23} paperRef={paperRef} />}
                    <div ref={paperRef} className="cs-paper">
                        {count > 0 && (
                            <figure key={line?.text ?? 'count'} className="cs-sheet pz-quote">
                                {line ? <><blockquote>{line.text}</blockquote><figcaption>{line.author}</figcaption></> : <strong className="cs-figure">후기 {count}건</strong>}
                            </figure>
                        )}
                    </div>
                    {count > 0 && (
                        <div className="cs-foot">
                            {lines.length > 1 && <button type="button" className="cs-next" onClick={() => choose(index + 1)}>다음 후기 <b>{index + 1}/{lines.length}</b></button>}
                            <span>한 사람 = 후기 한 건<small>지금 {count}건</small></span>
                        </div>
                    )}
                </div>
            </div>
        </section>
    );
}

export default ReviewPlaza;
