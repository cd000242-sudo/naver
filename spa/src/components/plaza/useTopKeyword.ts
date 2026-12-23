import { useEffect, useState } from 'react';
import { fetchKeywordBriefingSeed } from '../../lib/siteOps';
import { readCachedHomeBriefing } from '../../lib/homeBriefingCache';
import { stageRows } from '../../lib/crowdStage.mjs';
import type { HomeKeywordBriefing, HomeKeywordRow } from '../../lib/homeKeywordBriefing';

export type TopKeyword = { row: HomeKeywordRow; measured: string };

function pick(briefing: HomeKeywordBriefing | null | undefined): TopKeyword | null {
    const row = briefing ? stageRows(briefing.rows)[0] : undefined;
    const at = new Date(briefing?.publishedAt ?? '');
    return row ? { row, measured: Number.isNaN(at.getTime()) ? '' : at.toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' }) } : null;
}

/** The keyword with the biggest crowd in the free briefing: the visitor's last copy, else the file shipped with the site. */
export function useTopKeyword(): TopKeyword | null {
    const [top, setTop] = useState<TopKeyword | null>(() => pick(readCachedHomeBriefing()?.briefing));
    useEffect(() => {
        if (top) return undefined;
        let active = true;
        // fetchKeywordBriefingSeed answers null instead of failing; the stage then stays without figures.
        void fetchKeywordBriefingSeed().then((seed) => { if (active) setTop(pick(seed)); });
        return () => { active = false; };
    }, [top]);
    return top;
}
