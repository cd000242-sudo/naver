import { useEffect, useState } from 'react';
import { bridgeFailureNote, bridgeKinAnswer } from '../../../lib/bridge';
import { keepAnswer, linkTurn, noteAnswer, savedAnswer } from '../../../lib/kinDesk';
import { fetchKinQuestion } from '../../../lib/keywordApi';
import { kinGroup } from '../../../lib/kinPicks.mjs';
import { kinAnswerGuide } from '../../../lib/kinWriting';
import { placeProof, type Place } from '../../../lib/radarPlaces';
import { loadUserKeys } from '../../../lib/userKeys';
import CopyButton from '../now/CopyButton';
import { openAnswerPage } from './answerPage';

interface Props { place: Place; topic: { title: string; url: string }; onClose: () => void; onCopied: () => void }

/** One place, one answer. The answer is written by the reader's own AI and pasted by the reader; nothing is posted from here. */
export default function AnswerDesk({ place, topic, onClose, onCopied }: Props) {
    const kin = place.source === 'kin';
    const [question, setQuestion] = useState<string | null>(kin ? null : place.excerpt);
    const [draft, setDraft] = useState(() => savedAnswer(place.link)?.draft ?? '');
    const [url, setUrl] = useState(topic.url);
    // One answer in ten on Knowledge iN carries a link; elsewhere the rule of the place decides.
    const [turn] = useState(() => !kin || linkTurn());
    const allowed = place.linkPolicy !== 'banned' && turn;
    const [wantLink, setWantLink] = useState(allowed && Boolean(topic.url));
    const [busy, setBusy] = useState(false);
    const [note, setNote] = useState('');
    const withLink = wantLink && allowed && Boolean(url.trim());

    useEffect(() => {
        if (!kin) return undefined;
        let alive = true;
        fetchKinQuestion(place.link).then((response) => { if (alive) setQuestion((response.ok && response.data?.body) || ''); }).catch(() => { if (alive) setQuestion(''); });
        return () => { alive = false; };
    }, [kin, place.link]);

    const keep = (text: string, copied?: boolean) => { if (text.trim()) keepAnswer({ title: place.title, link: place.link, views: place.views, answers: place.answers, askedAt: place.day.replace(/-/g, '.') || undefined, draft: text, copied }); };
    const write = async () => {
        setBusy(true);
        setNote('');
        const answer = await bridgeKinAnswer({ title: place.title, body: question || place.title, withLink, blogUrl: url.trim(), provider: String(loadUserKeys().aiProvider || '') });
        setBusy(false);
        if (answer.status !== 'ok') { setNote(bridgeFailureNote(answer, '답변을 만들지 못했습니다')); return; }
        setDraft(answer.answer);
        keep(answer.answer);
    };
    const copied = () => { keep(draft, true); if (kin) noteAnswer(withLink); onCopied(); };
    const guide = () => kinAnswerGuide({ title: place.title, link: place.link, summary: question || '', group: kinGroup(place.title) }, withLink ? { title: topic.title, url: url.trim() } : undefined);

    return (
        <div className="lw-plan-backdrop" role="presentation" onClick={onClose}>
            <div className="lw-plan-modal rd-desk" role="dialog" aria-modal="true" aria-label={`${place.title} 답변 쓰기`} onClick={(event) => event.stopPropagation()}>
                <header className="lw-plan-head">
                    <div><h3>{place.title}</h3><small className="lw-kg-work-meta">{placeProof(place)}</small></div>
                    <button type="button" className="lw-plan-close" onClick={onClose} aria-label="닫기">✕</button>
                </header>
                <div className="lw-plan-body">
                    {question === null ? <p role="status">질문을 읽는 중입니다.</p> : question && <p className="rd-question">{question}</p>}
                    <div className="rd-link">
                        <label><input type="checkbox" checked={wantLink && allowed} disabled={!allowed} onChange={(event) => setWantLink(event.target.checked)} /> 답변 끝에 내 글 주소 넣기</label>
                        {wantLink && allowed && <input type="text" inputMode="url" value={url} onChange={(event) => setUrl(event.target.value)} placeholder="내 글 주소" aria-label="답변에 넣을 내 글 주소" />}
                        {!allowed && <small>{place.linkPolicy === 'banned' ? '이곳은 링크를 달 수 없습니다. 답만 남겨 주세요.' : '최근 답변 9개 안에 링크를 넣은 답변이 있습니다. 링크가 잦으면 광고로 보이니 이번에는 답만 남겨 주세요.'}</small>}
                    </div>
                    <div className="nw nw-actions rd-tools">
                        <button type="button" className="is-main" onClick={() => void write()} disabled={busy}>{busy ? '쓰는 중…' : draft ? '다시 쓰기' : '리워드 앱으로 답변 쓰기'}</button>
                        <CopyButton done="챗GPT나 클로드에 붙여 넣으세요" text={guide}>답변 쓰기 지침 복사</CopyButton>
                    </div>
                    {note && <p className="lw-kg-work-note" role="alert">{note} 앱 없이 쓰려면 지침을 복사해 챗GPT나 클로드에 붙여 넣어 주세요.</p>}
                    <textarea className="lw-kg-draft" rows={8} value={draft} onChange={(event) => setDraft(event.target.value)} onBlur={() => keep(draft)} placeholder="앱이 쓴 답변이 여기에 나옵니다. 다른 AI가 쓴 답변을 붙여 넣고 고쳐도 됩니다." aria-label="답변" />
                    {draft.trim() && (
                        <div className="nw nw-actions rd-tools">
                            <CopyButton className="is-main" done="복사했습니다. 붙여 넣으세요" text={() => draft} onCopied={copied}>답변 복사</CopyButton>
                            <a href={openAnswerPage(place)} target="_blank" rel="noreferrer noopener">{kin ? '질문에 붙여 넣으러 가기 ↗' : '글 열기 ↗'}</a>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
