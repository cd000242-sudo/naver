import { useState, type CSSProperties } from 'react';
import { articlePrompt, buildArticleGuide, imagePrompt, imageRights, imageRules, type ArticleInput, type ArticlePlan } from '../../../lib/articleGuide';

const border = '1px solid var(--lw-line)';
const secondary = 'var(--lw-text-secondary)';
const accent = 'var(--lw-accent-ink)';
const row: CSSProperties = { display:'flex', alignItems:'center', flexWrap:'wrap', gap:8 };
const grid: CSSProperties = { display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,280px),1fr))', gap:14 };
const control: CSSProperties = { font:'inherit', fontWeight:600, cursor:'pointer', color:'var(--lw-text)', border, borderRadius:10, padding:'8px 13px', minHeight:44, background:'var(--lw-surface)' };
const primary: CSSProperties = { ...control, color:'var(--lw-on-btn)', background:'var(--lw-btn)', borderColor:'var(--lw-btn)' };
const summary: CSSProperties = { cursor:'pointer', fontSize:15, fontWeight:600, padding:'12px 0' };
const panel: CSSProperties = { background:'var(--lw-raised)', borderRadius:12, padding:'12px 16px' };

function Checklist({ items, avoid = false }: { items: string[]; avoid?: boolean }) {
    return <div>
        <h4 style={{ fontSize:15, color:avoid ? 'var(--lw-negative)' : 'var(--lw-positive)', margin:'0 0 6px' }}>
            {avoid ? '넣지 않을 내용' : '반드시 들어갈 내용'}
        </h4>
        <ul style={{ margin:0, paddingLeft:19, display:'grid', gap:5 }}>
            {items.map(item => <li key={item}>{item}</li>)}
        </ul>
    </div>;
}

function CopyTools({ guide:g }: { guide: ArticlePlan }) {
    const [selection, setSelection] = useState('');
    const [feedback, setFeedback] = useState({ notice:'', manual:'' });
    const options = g.titles.length ? g.titles : g.drafts;
    const title = options.includes(selection) ? selection : options[0];
    async function copy(kind: 'all' | 'image' | 'title') {
        const text = kind === 'all' ? articlePrompt(g, title) : kind === 'image' ? imagePrompt(g, title) : title;
        try {
            await navigator.clipboard.writeText(text);
            const label = kind === 'all' ? '글과 이미지 프롬프트를' : kind === 'image' ? '이미지 프롬프트를' : '제목을';
            setFeedback({ notice:label + ' 복사했습니다.', manual:'' });
        } catch {
            setFeedback({ notice:'복사가 차단됐습니다. 아래 내용을 선택해 직접 복사하세요.', manual:text });
        }
    }
    return <div style={{display:'grid', gridTemplateColumns:'minmax(0,1fr)', gap:9}}>
        <label style={{...row, color:secondary}}>
            <strong>{g.titles.length ? '프롬프트에 쓸 제목' : '제목 초안 3개 중 선택'}</strong>
            <select style={{ ...control, flex:'1 1 280px', minWidth:0, maxWidth:'100%', fontWeight:500, textOverflow:'ellipsis' }}
                value={title} onChange={e => { setSelection(e.target.value); setFeedback({ notice:'', manual:'' }); }}>
                {options.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
        </label>
        <div style={row}>
            <button type="button" style={primary} onClick={() => void copy('all')}>전체 프롬프트 복사</button>
            <button type="button" style={control} onClick={() => void copy('image')}>이미지 프롬프트 복사</button>
            <button type="button" style={control} onClick={() => void copy('title')}>선택한 제목 복사</button>
            <span role="status" style={{color:accent}}>{feedback.notice}</span>
        </div>
        {feedback.manual && <textarea aria-label="직접 복사할 내용" style={{ ...control, width:'100%', boxSizing:'border-box', fontWeight:400, cursor:'text' }}
            readOnly value={feedback.manual} rows={7} onFocus={event => event.currentTarget.select()} />}
    </div>;
}

function Storyboard({ guide:g }: { guide: ArticlePlan }) {
    return <div style={{borderTop:border}}>
        <details>
            <summary style={summary}>도입부터 마무리까지 · 소제목별 작성 순서</summary>
            <div style={{...panel, display:'grid', gap:12}}>
                <div><b style={{color:accent}}>도입</b>　독자 질문을 선택한 제목에 맞춰 다듬고, 첫 두세 문장 안에서 답과 근거를 함께 보여주세요.</div>
                <div><b style={{color:accent}}>차별화</b>　{g.difference}</div>
                {g.comparison && <div>
                    <strong>「{g.comparison.query}」 블로그 탭 제목 · 비교용</strong>
                    <ul style={{margin:'4px 0',paddingLeft:18}}>{g.comparison.titles.map(t => <li key={t}>{t}</li>)}</ul>
                </div>}
                {g.sections.map((s, i) => <div key={s.heading}>
                    <strong>{i + 1}. {s.heading}</strong>
                    <div style={{color:secondary}}>{s.body}</div>
                </div>)}
                <div><b style={{color:accent}}>마무리</b>　{g.close}</div>
            </div>
        </details>
        <details style={{borderTop:border}}>
            <summary style={summary}>이미지 추천 · 대표 1장과 소제목별 3장</summary>
            <div style={grid}>
                {[{heading:'대표 이미지', scene:g.cover}, ...g.sections].map((s,i) => <div key={s.heading} style={panel}>
                    <div style={{color:accent, fontWeight:600, fontSize:13}}>{i ? '본문 ' + i + ' · 소제목 아래' : '썸네일 · 800×800'}</div>
                    {i > 0 && <strong>{s.heading}</strong>}
                    <div>{s.scene}</div>
                </div>)}
            </div>
            <div style={{fontSize:13, color:secondary, margin:'10px 0'}}>{imageRights} {imageRules}</div>
        </details>
    </div>;
}

export function GuideContent({guide:g}: { guide: ArticlePlan }) {
    return <section aria-label="검색과 홈판 글쓰기 가이드"
        style={{border, borderRadius:16, padding:'clamp(12px, 2vw, 20px)', background:'var(--lw-surface)', marginTop:16,
            display:'grid', gridTemplateColumns:'minmax(0,1fr)', gap:16, fontSize:14, lineHeight:1.65, color:'var(--lw-text)', overflowWrap:'anywhere'}}>
        <div style={{...row, justifyContent:'space-between'}}>
            <h4 style={{margin:0, color:'var(--lw-text)', fontSize:18, fontWeight:600}}>이렇게 쓰세요</h4>
            <span style={{fontSize:13, color:secondary}}>{g.direction ? '카드 작성 안내 + 추천 구성' : '주제별 추천 구성'} · 발행 전 사실 확인</span>
        </div>
        <div style={{...panel, display:'grid', gap:8}}>
            {g.direction && <div>{g.direction}</div>}
            <div><strong style={{color:accent}}>검색</strong>　{g.search}</div>
            <div><strong style={{color:accent}}>홈판</strong>　{g.feed}</div>
            <div><strong style={{color:accent}}>첫 문단</strong>　{g.opening}</div>
            {g.autocomplete.length > 0 && <div style={{color:secondary}}>노릴 검색어 · 네이버 자동완성　{g.autocomplete.join(' · ')}</div>}
            {g.related.length > 0 && <div style={{color:secondary}}>관련 검색어 후보　{g.related.join(' · ')}</div>}
            <div style={{borderLeft:'3px solid var(--lw-line-strong)', paddingLeft:12}}>
                <span style={{color:secondary, fontSize:13}}>{g.questions.length ? '독자 질문 · 지식인' : '도입에 쓸 질문 예시'}</span>
                <div style={{fontWeight:600}}>{g.question}</div>
            </div>
        </div>
        <div style={grid}><Checklist items={g.include}/><Checklist items={g.avoid} avoid/></div>
        <Storyboard guide={g} />
        <div style={{display:'grid', gridTemplateColumns:'minmax(0,1fr)', gap:8, borderTop:border, paddingTop:14}}>
            <strong style={{fontSize:15}}>리더남 프롬프트에 붙여넣기</strong>
            <div style={{color:secondary, fontSize:13}}>전체 복사에는 선택한 제목, 작성 순서, 필수·금지 항목, 이미지 구상과 확인할 자료가 담깁니다. 이미지 전용은 아래 제목과 위 소제목을 기준으로 합니다.</div>
            <CopyTools guide={g} key={g.keyword + '|' + (g.titles[0] || '')}/>
        </div>
    </section>;
}

export default function ArticleGuide(input: ArticleInput) {
    return <GuideContent guide={buildArticleGuide(input)}/>;
}
