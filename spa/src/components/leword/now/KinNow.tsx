import { useMemo } from 'react';
import { measuredLabel } from '../../../lib/affiliateNow.mjs';
import { KIN_GROUPS, kinDocId, pickKinQuestions, type KinLanes, type KinPick, type KinQuestion } from '../../../lib/kinPicks.mjs';
import { useEvidenceClock } from '../useEvidenceClock';
import KinNowCard, { askedDay } from './KinNowCard';
import PickBoard, { RowFigure } from './PickBoard';

const GROUPS = [
    { name: '답변이 적은 질문', has: (q: KinPick) => typeof q.answers === 'number' && q.answers <= 3 },
    ...KIN_GROUPS.map(({ name }) => ({ name, has: (q: KinPick) => q.group === name })),
];
interface Props {
    data: (KinLanes & { fetchedAt?: string }) | null;
    failed: boolean;
    workedIds: ReadonlySet<string>;
    onAnswer: (question: KinQuestion) => void;
}

/** Top of the questions tab: only questions that facts can answer, the ones read most per open seat first. */
export default function KinNow({ data, failed, workedIds, onAnswer }: Props) {
    const now = useEvidenceClock();
    const rows = useMemo(() => (data ? pickKinQuestions(data, Date.parse(data.fetchedAt ?? '') || Date.now()) : []), [data]);
    const measured = measuredLabel(data?.fetchedAt ?? '', now);
    if (!data && !failed) return <section className="nw nw-wait" aria-busy="true"><h1>지식인 황금질문</h1><p>지금 많이 읽는 질문을 가져오는 중입니다.</p></section>;
    if (rows.length === 0) {
        return <section className="nw nw-wait"><h1>지식인 황금질문</h1><p>{failed ? '질문 목록을 가져오지 못했습니다. 잠시 뒤 새로고침해 주세요.' : '이번에는 답할 만한 질문을 찾지 못했습니다. 한 시간쯤 뒤에 새로 올라옵니다.'} 아래에서 직접 찾아볼 수 있습니다.</p></section>;
    }
    return (
        <PickBoard
            id="kin-now" title="지식인 황금질문" items={rows} keyOf={(q) => kinDocId(q.link)} groups={GROUPS} groupLabel="질문 분야"
            lead={<>지금 많이 읽히는 질문 가운데 사실로 답할 수 있는 것만 골라, 읽는 사람은 많고 답변은 적은 순서로 놓았습니다. <span className={measured.old ? 'is-old' : ''}>{measured.text}</span></>}
            renderRow={(q) => (
                <>
                    <span className="nw-row-word"><strong>{q.title}</strong><small>{q.summary}</small></span>
                    <RowFigure label="읽은 횟수">{q.views.toLocaleString('ko-KR')}</RowFigure>
                    <RowFigure label="답변">{q.answers ?? '–'}</RowFigure>
                    <RowFigure label="올라온 날">{askedDay(q.askedAt) || '–'}</RowFigure>
                </>
            )}
            renderCard={(q) => <KinNowCard question={q} worked={workedIds.has(kinDocId(q.link))} onAnswer={() => onAnswer(q)} />}
        />
    );
}
