import { useEffect, useMemo, useRef, useState } from 'react';
import type { HomeKeywordRow } from '../../lib/homeKeywordBriefing';
import { perPost, stageRows, wantedKeyword } from '../../lib/crowdStage.mjs';
import CountUp from '../motion/CountUp';
import { useOnScreen, useReducedMotion } from '../motion/useMotionHooks';
import CrowdCanvas from './CrowdCanvas';
import CrowdShare from './CrowdShare';
import './CrowdStage.css';

const NEXT_MS = 7000;
const number = (value: number) => value.toLocaleString('ko-KR');

type Props = {
    /** The published free briefing. With no rows the stage keeps its headline and shows no figures. */
    rows: readonly HomeKeywordRow[];
    /** "2026. 12. 22." of the briefing the figures come from. */
    measured: string;
    listHref: string;
};

const seedOf = (keyword: string) => [...keyword].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) >>> 0, 7);

/**
 * First screen of the home page: a keyword as a sheet of paper and the people looking for it crowding around.
 * It moves on by itself until the visitor takes over (button, dots, pointer or focus on the stage).
 */
function CrowdStage({ rows, measured, listHref }: Props) {
    const [wanted] = useState(() => (typeof window === 'undefined' ? '' : wantedKeyword(window.location.search)));
    const shown = useMemo(() => stageRows(rows, wanted), [rows, wanted]);
    const [keyword, setKeyword] = useState('');
    const [taken, setTaken] = useState(false);
    const [held, setHeld] = useState(false);
    const [sharing, setSharing] = useState(false);
    const rootRef = useRef<HTMLElement>(null);
    const paperRef = useRef<HTMLDivElement>(null);
    const onScreen = useOnScreen(rootRef);
    const reduced = useReducedMotion();
    const index = Math.max(0, shown.findIndex((row) => row.keyword === keyword));
    const row = shown[index];
    const count = shown.length;
    const auto = count > 1 && !taken && !held && !sharing && onScreen && !reduced && !wanted;

    useEffect(() => {
        if (!auto) return undefined;
        const timer = window.setTimeout(() => {
            if (document.visibilityState === 'visible') setKeyword(shown[(index + 1) % count].keyword);
        }, NEXT_MS);
        return () => window.clearTimeout(timer);
    }, [auto, count, index, shown]);

    const show = (next: number) => {
        setTaken(true);
        setKeyword(shown[(next + count) % count].keyword);
    };

    return (
        <section ref={rootRef} className="cs" aria-labelledby="home-ops-title">
            <div className="cs-inner">
                <div className="cs-copy">
                    <h1 id="home-ops-title">사람은 몰리는데<br />글이 모자란 자리</h1>
                    <p>그런 블로그 글감을 매일 골라 보여 드립니다.<br />무료이고, 가입하지 않아도 됩니다.</p>
                    <div className="cs-actions">
                        <a className="cs-btn is-main" href={listHref}>오늘 글감 모두 보기</a>
                        {row && <button type="button" className="cs-btn" onClick={() => { setTaken(true); setSharing(true); }}>이 글감 카드로 보내기</button>}
                    </div>
                </div>
                <div className="cs-stage" onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
                    {row && <CrowdCanvas count={perPost(row)} seed={seedOf(row.keyword)} paperRef={paperRef} />}
                    <div ref={paperRef} className={`cs-paper${row ? '' : ' is-empty'}`}>
                        {row && (
                            <div key={row.keyword} className="cs-sheet">
                                <strong className="cs-word">{row.keyword}</strong>
                                <span className="cs-figure">글 하나에 <CountUp value={perPost(row)} duration={1300} reserve />명꼴</span>
                                <span className="cs-detail"><span>한 달 검색 {number(row.searchVolume)}번</span><span>블로그 글 {number(row.documentCount)}개</span></span>
                            </div>
                        )}
                    </div>
                    {row && (
                        <div className="cs-foot">
                            {count > 1 && <button type="button" className="cs-next" onClick={() => show(index + 1)}>다음 글감 <b>{index + 1}/{count}</b></button>}
                            <span>한 사람 = 검색 한 번<small>{measured} 검토본</small></span>
                        </div>
                    )}
                </div>
            </div>
            {sharing && row && <CrowdShare row={row} seed={seedOf(row.keyword)} onClose={() => setSharing(false)} />}
        </section>
    );
}

export default CrowdStage;
