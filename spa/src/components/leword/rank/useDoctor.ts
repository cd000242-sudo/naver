import { useState } from 'react';
import { bridgeFailureNote, bridgePostAnalyze } from '../../../lib/bridge';
import { fetchPostChecklist, type EngineExposure, type PostAnalysis, type SeoChecklist } from '../../../lib/keywordApi';
import { loadUserKeys } from '../../../lib/userKeys';

/** One post with what was measured about it. A title search that was not run is said so: "not asked" is not "missing". */
export interface Patient {
    title: string; link: string; platform?: string;
    kwQuery?: string; kwRank?: number | null; extQuery?: string; extRank?: number | null;
    titleRank: number | null; titleRankMeasured: boolean; engines?: EngineExposure | null;
}
export type Finding = { status: 'loading' | 'done' | 'error'; data?: PostAnalysis | null; checklist?: SeoChecklist; message?: string };

/**
 * The AI part runs only in the reader's own LEWORD app (owner 2026-09-16). When the app cannot do it, the checklist is
 * still shown: it is measured, not written by an AI.
 */
export default function useDoctor() {
    const [patient, setPatient] = useState<Patient | null>(null);
    const [finding, setFinding] = useState<Finding>({ status: 'loading' });
    const examine = async (next: Patient) => {
        setPatient(next);
        setFinding({ status: 'loading' });
        const keys = loadUserKeys() as Record<string, string>;
        const answer = await bridgePostAnalyze({ ...next, keys, provider: String(keys.aiProvider || '') });
        if (answer.status === 'ok') {
            setFinding({ status: 'done', data: answer.analysis as PostAnalysis, checklist: (answer.checklist as SeoChecklist) || undefined });
            return;
        }
        const why = bridgeFailureNote(answer, '앱에서 진단하지 못했습니다');
        const measured = (answer.status === 'error' ? answer.checklist as SeoChecklist | undefined : undefined)
            || await fetchPostChecklist({ ...next, engines: next.engines || null }).then((res) => (res.ok ? res.data?.checklist : undefined));
        setFinding(measured ? { status: 'done', data: null, checklist: measured, message: `AI 진단은 하지 못했습니다. ${why}` } : { status: 'error', message: why });
    };
    return { patient, finding, examine, close: () => setPatient(null) };
}
