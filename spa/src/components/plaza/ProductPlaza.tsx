import { useRef, type ReactNode } from 'react';
import { perPost } from '../../lib/crowdStage.mjs';
import { PRODUCT_STEPS } from '../../lib/plaza.mjs';
import CrowdCanvas from '../home/CrowdCanvas';
import '../home/CrowdStage.css';
import './plaza.css';
import { useTopKeyword } from './useTopKeyword';
import { useTurns } from './useTurns';

const STEP_MS = 3800;
const number = (value: number) => value.toLocaleString('ko-KR');

/**
 * First screen of /products: the crowd of today's biggest keyword stands around an empty place, and the products fill it
 * step by step. The crowd never grows: searches are measured, visits are not promised.
 */
function ProductPlaza({ children }: { children: ReactNode }) {
    const top = useTopKeyword();
    const paperRef = useRef<HTMLDivElement>(null);
    const { index, choose, hold, rootRef } = useTurns(top ? PRODUCT_STEPS.length : 0, STEP_MS);
    const step = PRODUCT_STEPS[index];

    return (
        <section ref={rootRef} className="cs pz" aria-labelledby="products-title">
            <div className="cs-inner">
                <div className="cs-copy">{children}</div>
                <div className="cs-stage" {...hold}>
                    {top && <CrowdCanvas count={perPost(top.row)} seed={41} paperRef={paperRef} />}
                    <div ref={paperRef} className="cs-paper">
                        {top && (
                            <div className={`pz-post is-${step.id}`}>
                                <strong className="cs-word">{top.row.keyword}</strong>
                                <span className="cs-detail"><span>한 달 검색 {number(top.row.searchVolume)}번</span><span>블로그 글 {number(top.row.documentCount)}개</span></span>
                                <span className="pz-lines" aria-hidden="true"><i /><i /><i /><b /></span>
                                <span className="pz-says">{step.says}</span>
                            </div>
                        )}
                    </div>
                    {top && (
                        <div className="cs-foot pz-foot">
                            <div className="pz-steps" role="group" aria-label="글 한 편이 올라가는 순서">
                                {PRODUCT_STEPS.map((item, at) => (
                                    <button key={item.id} type="button" className={at === index ? 'is-on' : ''} aria-pressed={at === index} onClick={() => choose(at)}>
                                        {at + 1} {item.label}
                                    </button>
                                ))}
                            </div>
                            <span><b>{step.by}</b><small>한 사람 = 검색 한 번, {top.measured}</small></span>
                        </div>
                    )}
                </div>
            </div>
        </section>
    );
}

export default ProductPlaza;
