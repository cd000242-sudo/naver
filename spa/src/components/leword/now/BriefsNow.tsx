import { useEffect, useMemo, useState } from 'react';
import { loadSavedBoard } from '../../../lib/boardBridge';
import { measuredLabel } from '../../../lib/affiliateNow.mjs';
import { BRIEF_GROUPS, briefGroup, pickBriefs, sourceDay, type BriefSnapshot } from '../../../lib/briefPicks';
import type { BriefRow } from '../../../lib/topicBriefRanking';
import { briefVolumeLabel, searchVolumeLabel } from '../../../lib/topicBriefsModel';
import { isUnlocked } from '../LicenseGate';
import TopicBriefsBoard from '../TopicBriefsBoard';
import { useEvidenceClock } from '../useEvidenceClock';
import BriefNowCard from './BriefNowCard';
import PickBoard, { DeepBoard, RowFigure } from './PickBoard';

const FREE_ROWS = 3;
const GROUPS = [...BRIEF_GROUPS.map(({ name }) => name), '그 밖'].map((name) => ({ name, has: ({ brief }: BriefRow) => briefGroup(brief.field) === name }));

function BriefRowLine({ brief }: Pick<BriefRow, 'brief'>) {
    const volume = briefVolumeLabel(brief.core);
    return (
        <>
            <span className="nw-row-word"><strong>{brief.core.keyword}</strong><small>{brief.summary}</small></span>
            <RowFigure label="한 달 검색">{volume === '미측정' ? '–' : volume}</RowFigure>
            <RowFigure label="쌓인 글">{brief.core.documentCount === null ? '–' : searchVolumeLabel(brief.core.documentCount)}</RowFigure>
            <RowFigure label="기사">{sourceDay(brief) || '–'}</RowFigure>
        </>
    );
}

/** The news tab: checked topics first, five at a time. The full rounds, filters and unchecked topics stay one press below. */
export default function BriefsNow({ onAnalyze }: { onAnalyze?: (keyword: string) => void }) {
    const [data, setData] = useState<BriefSnapshot | null | undefined>(undefined);
    const now = useEvidenceClock();
    useEffect(() => {
        let alive = true;
        loadSavedBoard('topic-briefs').then((result) => { if (alive) setData((result.board as BriefSnapshot | undefined) ?? null); }).catch(() => { if (alive) setData(null); });
        return () => { alive = false; };
    }, []);
    const picks = useMemo(() => (data ? pickBriefs(data) : null), [data]);
    const rows = picks ? (isUnlocked() ? picks.rows : picks.rows.slice(0, FREE_ROWS)) : [];
    const measured = measuredLabel(data?.builtAt ?? '', now);
    if (data === undefined) return <section className="nw nw-wait" aria-busy="true"><h1>오늘의 뉴스 글감</h1><p>오늘 글감을 가져오는 중입니다.</p></section>;
    return (
        <>
            {rows.length > 0 ? (
                <PickBoard
                    id="briefs-now" title="오늘의 뉴스 글감" items={rows} keyOf={(row) => row.key} groups={GROUPS} groupLabel="분야"
                    lead={<>오늘 기사에서 원문까지 확인한 것만 골라, 많이 찾는 말부터 놓았습니다. <span className={measured.old ? 'is-old' : ''}>{measured.text}</span></>}
                    renderRow={(row) => <BriefRowLine brief={row.brief} />}
                    renderCard={(row) => <BriefNowCard key={row.key} brief={row.brief} onAnalyze={onAnalyze} />}
                />
            ) : (
                <section className="nw nw-wait"><h1>오늘의 뉴스 글감</h1>
                    <p>{data ? '아직 원문까지 확인된 글감이 없습니다. 하루 세 번(새벽 4시, 오전 10시, 오후 4시쯤) 새로 올라옵니다.' : '글감을 가져오지 못했습니다. 잠시 뒤 새로고침해 주세요.'}</p>
                </section>
            )}
            <DeepBoard label={picks?.waiting ? `지난 회차와 확인이 더 필요한 글감 ${picks.waiting}개 보기` : '지난 회차와 모든 글감 보기'}>
                <TopicBriefsBoard onAnalyze={onAnalyze} />
            </DeepBoard>
        </>
    );
}
