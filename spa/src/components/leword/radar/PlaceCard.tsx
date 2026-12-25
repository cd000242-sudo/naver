import type { CSSProperties } from 'react';
import { placeProof, type Place } from '../../../lib/radarPlaces';
import { openAnswerPage } from './answerPage';

const POLICY: Record<string, string> = { ok: '링크를 달 수 있는 곳', careful: '홍보로 보이면 지워지는 곳', banned: '링크를 달 수 없는 곳', unknown: '링크 규칙을 확인하지 못한 곳' };
const ANSWERS_DRAWN = 3;

/** The question with the seat this post would take under it. The grey bars are the answers already there. */
function AnswerPhone({ place, postTitle }: { place: Place; postTitle: string }) {
    const there = Math.min(ANSWERS_DRAWN, place.answers ?? 1);
    return (
        <figure className="nw-phone an-phone rd-phone" aria-hidden="true">
            <div className="rd-ask"><b>Q</b><span>{place.title}</span></div>
            <ol>
                {Array.from({ length: there }, (_, index) => <li key={index} className="is-blank"><i /><i /></li>)}
                <li className="is-fresh" style={{ '--nw-turn': there } as CSSProperties}><b>내 답변</b>{postTitle && <em>↳ {postTitle}</em>}</li>
            </ol>
        </figure>
    );
}

interface Props { place: Place; postTitle: string; done: boolean; drafted: boolean; onAnswer: () => void; onDone: () => void; onHide: () => void }

export default function PlaceCard({ place, postTitle, done, drafted, onAnswer, onDone, onHide }: Props) {
    return (
        <div className="nw-card">
            <div className="nw-card-copy">
                <h2>{place.title}</h2>
                <p className="nw-proof">{placeProof(place)}</p>
                {place.ai?.why && <p className="pb-quote"><b>AI가 본 까닭</b> {place.ai.why}</p>}
                {place.source !== 'kin' && place.excerpt && <blockquote className="pb-quote">{place.excerpt}</blockquote>}
                <p className="nw-tags">
                    {typeof place.answers === 'number' && place.answers <= 3 && <span>답변 자리가 넉넉함</span>}
                    {place.linkPolicy && <span>{POLICY[place.linkPolicy]}</span>}
                    {drafted && <span>만들어 둔 답변 있음</span>}
                </p>
                {place.expert && <p className="pb-how">전문가 답변이 이미 달려 있어 내 답이 아래로 갈 수 있습니다.</p>}
                {place.source === 'cafearticle' && <p className="pb-how">카페에 가입해야 댓글을 달 수 있습니다. 링크를 막는 카페도 있으니 공지를 먼저 봐 주세요.</p>}
                <div className="nw-actions">
                    <button type="button" className="is-main" onClick={onAnswer}>{drafted ? '답변 이어서 쓰기' : '답변 만들기'}</button>
                    <a href={openAnswerPage(place)} target="_blank" rel="noreferrer noopener">{place.source === 'kin' ? '질문 열기 ↗' : '글 열기 ↗'}</a>
                    <button type="button" onClick={onDone}>{done ? '답변함 취소' : '답변했어요'}</button>
                    {!done && <button type="button" onClick={onHide}>이 자리 빼기</button>}
                </div>
            </div>
            <AnswerPhone place={place} postTitle={postTitle} />
        </div>
    );
}
