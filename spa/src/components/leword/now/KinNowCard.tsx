import type { KinPick } from '../../../lib/kinPicks.mjs';
import { kinAnswerGuide, kinCare, kinHomeGuide, kinSearchGuide } from '../../../lib/kinWriting';
import CopyButton from './CopyButton';

const count = (value: number) => value.toLocaleString('ko-KR');
/** "2026.12.22" -> "12월 22일" */
export const askedDay = (askedAt?: string) => {
    const [, month, day] = String(askedAt ?? '').match(/^\d{4}\.(\d{2})\.(\d{2})$/) ?? [];
    return month ? `${Number(month)}월 ${Number(day)}일` : '';
};
const answerPage = (link: string) => `${link}${link.includes('?') ? '&' : '?'}answerWrite=Y#smartEditorArea`;

/** One question opened: how many read it, what it asks, and the ways to use it (answer it, or write a post from it). */
export default function KinNowCard({ question: q, worked, onAnswer }: { question: KinPick; worked: boolean; onAnswer: () => void }) {
    const day = askedDay(q.askedAt);
    const care = kinCare(q.group);
    return (
        <div className="nw-card is-wide">
            <div className="nw-card-copy">
                <h2>{q.title}</h2>
                <p className="nw-proof">{day && `${day}에 올라와 `}{count(q.views)}번 읽힌 질문인데, {q.answers === 0 ? '아직 답변이 없습니다.' : typeof q.answers === 'number' ? `답변은 ${q.answers}개입니다.` : '답변 수는 아직 확인하지 못했습니다.'}</p>
                {q.summary && <blockquote className="pb-quote">{q.summary}</blockquote>}
                <p className="nw-tags">
                    {typeof q.answers === 'number' && q.answers <= 3 && <span>답변 자리가 넉넉함</span>}
                    {typeof q.viewsDelta === 'number' && q.viewsDelta > 0 && <span>직전 확인 때보다 {count(q.viewsDelta)}번 더 읽힘</span>}
                    {worked && <span>답변 초안을 만든 질문</span>}
                </p>
                {care && <p className="pb-how">{care}</p>}
                <div className="nw-actions">
                    <CopyButton className="is-main" done="붙여 넣으세요" text={() => kinAnswerGuide(q)}>답변 쓰기 지침 복사</CopyButton>
                    <a className="is-main" href={answerPage(q.link)} target="_blank" rel="noreferrer">지식인에서 답변하기 ↗</a>
                    <button type="button" onClick={onAnswer}>{worked ? '만든 초안 이어서 보기' : '리워드 앱으로 초안 만들기'}</button>
                </div>
                <div className="nw-issue">
                    <p>이 질문으로 블로그 글 쓰기</p>
                    <div className="nw-issue-row">
                        <CopyButton done="붙여 넣으세요" text={() => kinSearchGuide(q)}>검색용 글쓰기 지침 복사</CopyButton>
                        <CopyButton done="붙여 넣으세요" text={() => kinHomeGuide(q)}>홈판용 글쓰기 지침 복사</CopyButton>
                        <CopyButton className="is-copy" done="복사됨" text={() => q.title}>질문 복사</CopyButton>
                    </div>
                    <small>지침은 챗GPT나 클로드에 붙여 넣으면 됩니다.</small>
                </div>
            </div>
        </div>
    );
}
