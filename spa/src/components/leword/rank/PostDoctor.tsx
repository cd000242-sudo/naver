import { useState } from 'react';
import type { PostAnalysis, SeoChecklist } from '../../../lib/keywordApi';
import SnippetDialog, { type Snippet } from './SnippetDialog';
import type { Finding, Patient } from './useDoctor';

const seat = (rank: number | null | undefined) => (rank != null ? `${rank}위` : '100위 안에 없음');

function Checklist({ list }: { list: SeoChecklist }) {
    return (
        <section className="lw-seo-check">
            <div className="lw-seo-check-head">
                <b>검색 노출 점검표</b>
                {typeof list.score === 'number' && <strong className={list.score >= 80 ? 'lw-seo-good' : list.score >= 50 ? 'lw-seo-mid' : 'lw-seo-bad'}>{list.score}점</strong>}
                <span>{list.passed}/{list.checked} 통과{list.rivalSample > 0 ? ` · 지금 위에 있는 글 ${list.rivalSample}개와 견줌` : ' · 위에 있는 글을 못 재서 일반 기준으로 봄'}</span>
            </div>
            <ul className="lw-seo-items">
                {/* What to fix stands first. */}
                {[...list.items].sort((a, b) => Number(a.pass) - Number(b.pass)).map((item) => (
                    <li key={item.id} className={item.pass ? 'pass' : 'fail'}><i>{item.pass ? '통과' : '고칠 것'}</i><div><b>{item.label}</b><span>{item.detail}</span></div></li>
                ))}
            </ul>
        </section>
    );
}

function Diagnosis({ data, onSnippet }: { data: PostAnalysis; onSnippet: (snippet: Snippet) => void }) {
    const snippets = data.snippets || [];
    const loose = snippets.filter((snip) => !snip.forFix || snip.forFix > data.fixes.length);
    const button = (snip: Snippet, text: string) => <button key={snip.label + (snip.text || snip.html).slice(0, 12)} type="button" className="lw-snip-open" onClick={() => onSnippet(snip)}>{text}</button>;
    return (
        <>
            <section>
                <strong>판정</strong>
                <p className="lw-kg-work-body" style={{ maxHeight: 'none' }}>
                    <b style={{ color: 'var(--lw-accent-ink)' }}>{data.verdict}</b>
                    {data.targetKeyword && <> · 이 글이 노려야 할 검색어: <b>{data.targetKeyword}</b></>}
                    {!data.contentRead && <><br /><small>본문을 가져오지 못해 제목과 잰 값만으로 진단했습니다.</small></>}
                </p>
            </section>
            {data.fixes.length > 0 && (
                <section>
                    <strong>이렇게 고치세요</strong>
                    <ul>{data.fixes.map((line, index) => <li key={line}>{line}{snippets.filter((snip) => snip.forFix === index + 1).map((snip) => button(snip, '붙여넣을 것 보기'))}</li>)}</ul>
                    {loose.map((snip) => button(snip, snip.label))}
                </section>
            )}
            {data.missReasons.length > 0 && <section className="lw-plan-caution"><strong>안 잡히는 까닭과 확인 방법</strong><ul>{data.missReasons.map((line) => <li key={line}>{line}</li>)}</ul></section>}
            {data.diagnosis.length > 0 && <section><strong>글에서 보이는 것</strong><ul>{data.diagnosis.map((line) => <li key={line}>{line}</li>)}</ul></section>}
            {(data.titleScore !== null || data.contentScore !== null) && (
                <section>
                    <strong>AI가 매긴 점수</strong>
                    <div className="lw-score-row">
                        {([['제목', data.titleScore, data.titleNote], ['글', data.contentScore, data.contentNote]] as const).filter(([, score]) => score !== null).map(([label, score, note]) => (
                            <div key={label} className="lw-score"><em>{score}점</em><span>{label}</span>{note && <small>{note}</small>}</div>
                        ))}
                    </div>
                </section>
            )}
        </>
    );
}

/** What to change in one post: the measured list first, then the reading of the reader's own AI. */
export default function PostDoctor({ patient, finding, onClose }: { patient: Patient; finding: Finding; onClose: () => void }) {
    const [snippet, setSnippet] = useState<Snippet | null>(null);
    return (
        <>
            <div className="lw-plan-backdrop" role="presentation" onClick={onClose}>
                <div className="lw-plan-modal" role="dialog" aria-modal="true" aria-label={`${patient.title} 고칠 점`} onClick={(event) => event.stopPropagation()}>
                    <header className="lw-plan-head">
                        <div>
                            <h3>{patient.title}</h3>
                            <small className="lw-kg-work-meta">{patient.kwQuery ? `「${patient.kwQuery}」 ${seat(patient.kwRank)}` : '제목에 사람들이 찾는 말이 없습니다'}</small>
                        </div>
                        <button type="button" className="lw-plan-close" onClick={onClose} aria-label="닫기">✕</button>
                    </header>
                    <div className="lw-plan-body">
                        {finding.status === 'loading' && <p className="lw-kg-work-body" role="status">글을 읽고 고칠 점을 찾는 중입니다. 1분쯤 걸립니다.</p>}
                        {finding.checklist && <Checklist list={finding.checklist} />}
                        {finding.data && <Diagnosis data={finding.data} onSnippet={setSnippet} />}
                        {finding.message && <p className="lw-kg-work-note">{finding.message} <a href="/leword?tab=keys">내 API 키 탭 열기</a></p>}
                    </div>
                </div>
            </div>
            {snippet && <SnippetDialog snippet={snippet} onClose={() => setSnippet(null)} />}
        </>
    );
}
