import { useState } from 'react';
import type { NeedsCard, NeedsTrade } from '../../lib/customerNeeds';
import { infoFor, type Goal } from '../../lib/needsDirectory';
import { feedback, goals, makePlan, type Details, type Results } from '../../lib/needsPlan';
import { sampleDate, searchSamples } from '../../lib/needsSearchSamples';
import CopyButton from './now/CopyButton';

export function readStored(key: string) {
    try { return JSON.parse(localStorage.getItem(key) || 'null') as unknown; }
    catch { return null; }
}
export function saveStored(key: string, value: unknown) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch { return false; }
}

export function shopFrom(value: unknown): Details {
    const row = value && typeof value === 'object' ? value as Record<string, unknown> : {};
    const field = (key: string, max: number) => typeof row[key] === 'string' ? row[key].slice(0, max) : '';
    return {
        name: field('name', 40), region: field('region', 60), product: field('product', 80),
        audience: field('audience', 80), facts: field('facts', 1200),
        remote: typeof row.remote === 'boolean' ? row.remote : undefined,
    };
}

export function ShopForm({ shop, trade, change }: { shop: Details; trade: NeedsTrade; change: (next: Details) => void }) {
    const remote = shop.remote ?? infoFor(trade.id).remote;
    const digital = infoFor(trade.id).remote;
    return (
        <details className="cn-shop">
            <summary>내 업체 맞춤 설정 <span>{[shop.name, shop.product].filter(Boolean).join(' · ') || '상품과 손님을 적으면 두 지시문에 반영돼요'}</span></summary>
            <div className="cn-fields">
                <label>업체명<input value={shop.name ?? ''} maxLength={40} onChange={e => change({ ...shop, name: e.target.value })} /></label>
                <label>주력 상품·서비스<input value={shop.product ?? ''} maxLength={80} placeholder={digital ? '예) 블로그 키워드 분석 프로그램' : '가장 알리고 싶은 상품이나 서비스'} onChange={e => change({ ...shop, product: e.target.value })} /></label>
                <label>만나고 싶은 손님<input value={shop.audience ?? ''} maxLength={80} placeholder="예) 직접 블로그를 운영하는 1인 사장님" onChange={e => change({ ...shop, audience: e.target.value })} /></label>
                <label>서비스 지역<input value={shop.region ?? ''} maxLength={60} placeholder="예) 김해 장유 또는 전국" onChange={e => change({ ...shop, region: e.target.value })} /></label>
                <label className="cn-wide cn-check"><input type="checkbox" checked={remote} onChange={e => change({ ...shop, remote: e.target.checked })} />온라인·전국 서비스로 작성하기 (제목에 지역 생략)</label>
                <label className="cn-wide">확인한 사실만 한 줄씩<textarea rows={3} value={shop.facts ?? ''} maxLength={1200} placeholder={digital ? '지원 기기, 요금제별 차이, 실제 제공하는 지원 범위' : '비용에 포함된 항목, 일정, 직접 확인한 작업 기준'} onChange={e => change({ ...shop, facts: e.target.value })} /></label>
            </div>
            <p className="ab-muted">{trade.id === 'own' ? '직접 입력한 업체 정보는 이 화면에서만 사용합니다.' : '업종별로 이 브라우저에 저장합니다.'} 고객 개인정보와 비밀번호는 적지 마세요.</p>
        </details>
    );
}

function ResultForm({ trade, card, scope }: { trade: NeedsTrade; card: NeedsCard; scope: string }) {
    const key = scope + '.result.' + trade.id + '.' + (card.live?.id ?? card.title);
    const remember = trade.id !== 'own';
    const [saved, setSaved] = useState(remember);
    const [metrics, setMetrics] = useState<Results>(() => {
        const value = remember ? readStored(key) : null;
        const row = value && typeof value === 'object' ? value as Record<string, unknown> : {};
        const field = (k: string) => typeof row[k] === 'string' && /^\d{0,9}$/.test(row[k]) ? row[k] : '';
        return { views: field('views'), leads: field('leads'), wins: field('wins') };
    });
    const change = (k: keyof Results, v: string) => {
        const next = { ...metrics, [k]: v.replace(/\D/g, '').slice(0, 9) };
        setMetrics(next);
        if (remember) setSaved(saveStored(key, next));
    };
    const labels = { views: '조회 수', leads: '문의 수', wins: '그중 성사 건수' };
    return <details className="cn-results">
        <summary>발행 후 성과 기록</summary>
        <p className="ab-muted">발행 후 7일 등 같은 기간을 정하고 이 글에서 온 수치만 직접 입력하세요. {saved ? '글감별로 이 브라우저에 저장합니다.' : '현재 화면에서만 계산합니다.'}</p>
        <div className="cn-metrics">{(Object.keys(labels) as (keyof Results)[]).map(k =>
            <label key={k}>{labels[k]}<input inputMode="numeric" maxLength={9} value={metrics[k]} placeholder="0" onChange={e => change(k, e.target.value)} /></label>)}</div>
        <p role="status">{feedback(metrics)}</p>
    </details>;
}

function Words({ words }: { words: string[] }) {
    return <div className="cn-words">{words.map(word => <a key={word} href={'https://search.naver.com/search.naver?' + new URLSearchParams({ query: word })} target="_blank" rel="noreferrer">{word} ↗</a>)}</div>;
}

function Evidence({ trade, card, checked }: { trade: NeedsTrade; card: NeedsCard; checked?: string }) {
    if (card.live) return null;
    const samples = Object.prototype.hasOwnProperty.call(searchSamples, trade.id) ? searchSamples[trade.id] : [];
    return <details className="cn-evidence" open={card.quotes.length > 0}>
        <summary>네이버에서 확인하기{samples.length > 0 && ' · 업종 자동완성'}{card.quotes.length > 0 && ` · 지식iN ${card.quotes.length}건`}</summary>
        <p className="ab-muted">{checked ? '검색창에서 확인한 표현 · ' + checked : '글감에 맞춰 제안한 검색어입니다. 직접 검색해서 손님이 쓰는 말과 비교하세요.'}</p>
        <Words words={card.typed} />
        {samples.length > 0 && <>
            <p>이 업종의 네이버 자동완성 · {sampleDate}</p>
            {samples.map(group => <div key={group.seed} className="cn-sample"><b>{group.seed}</b><Words words={group.words} /></div>)}
            <p className="ab-muted">업종별로 확인한 표현입니다. 개별 글감의 검색량이나 순위를 뜻하지 않습니다.</p>
        </>}
        {card.quotes.map((q, i) => <p key={i}><a href={q.url} target="_blank" rel="noreferrer">“{q.said}” ↗</a></p>)}
        {card.quotes.length > 0 && <small>고민의 맥락만 참고하고 우리 업체의 후기처럼 옮기지 마세요.</small>}
    </details>;
}

export const checkedKst = (time: string) => new Date(Date.parse(time) + 9 * 3600_000).toISOString().slice(0, 16).replace('T', ' ');

function DemandSource({ card }: { card: NeedsCard }) {
    const row = card.live;
    if (!row) return null;
    const question = row.kind === 'kin';
    const term = row.autocomplete || row.keyword;
    return <section className="cn-proof">
        <h4>{question ? '실제 지식iN 질문' : '네이버 자동완성에서 확인한 표현'}</h4>
        <a target="_blank" rel="noreferrer" href={row.url ?? ('https://search.naver.com/search.naver?' + new URLSearchParams({ query: term }))}>
            {row.question || term} ↗
        </a>
        <p>‘{row.signal}’ 표현이 있어 {goals[row.intent]} 전에 답할 주제로 골랐습니다.</p>
        <small>{checkedKst(row.seenAt)} 확인 · {question && !row.autocomplete ? '질문을 찾은 검색어' : '네이버 자동완성'} ‘{term}’</small>
        {row.volume !== undefined && row.volumeAt && <small>‘{row.keyword}’ 월간 검색 {row.volume.toLocaleString('ko-KR')}회 · PC와 모바일 합계 · {checkedKst(row.volumeAt).slice(0,10)} 확인</small>}
    </section>;
}

interface TopicProps {
    trade: NeedsTrade; card: NeedsCard; shop: Details; goal: Goal; checked?: string; scope: string;
    answer: string; setAnswer: (value: string) => void;
}
export function Topic({ trade, card, shop, goal, checked, answer, setAnswer, scope }: TopicProps) {
    const plan = makePlan(trade, card, shop, goal, answer);
    const origin = card.live ? '수집 자료로 제안한 제목' : checked ? (card.quotes.length ? '검색창 · 지식iN 질문' : '검색창 확인') : trade.id === 'own' ? '직접 입력 기반' : '기획 예시';
    return <article className="cn-article">
        <div className="cn-meta"><span>{origin}</span> {trade.label} · {goals[plan.goal]}</div>
        <h3>{plan.headline}</h3>
        {card.live ? <DemandSource card={card} /> : <p className="cn-trouble">{card.trouble}</p>}
        <section className="cn-focus">
            <h4>손님이 망설이는 이유</h4>
            <p>{card.fear || card.trouble}</p><p>{plan.reason}</p>
        </section>
        <div className="ab-tools">
            <CopyButton className="ab-main" text={() => plan.prompt}>작성 지시문 복사</CopyButton>
            <CopyButton text={() => plan.app}>자동화 앱 요청문 복사</CopyButton>
            <CopyButton text={() => plan.headline}>제목 복사</CopyButton>
        </div>
        <p className="ab-muted">작성 지시문은 챗GPT나 클로드에 붙여 넣으세요. 자동화 앱에서는 키워드 칸에 <b>{card.keyword}</b>, 추가 요청사항에 요청문을 넣으세요.</p>
        {trade.id !== 'own' && <a className="cn-analyze" href={'/leword?tab=analyze&keyword=' + encodeURIComponent(card.keyword)} target="_blank" rel="noreferrer">‘{card.keyword}’ 키워드 분석 ↗</a>}
        <dl>
            {(shop.audience?.trim() || card.who) && <div><dt>읽는 사람</dt><dd>{shop.audience?.trim() || card.who}</dd></div>}
            <div><dt>본문 순서</dt><dd><ol>{card.tips.map(t => <li key={t}>{t}</li>)}</ol></dd></div>
            <div><dt>보여 줄 사진</dt><dd>{plan.photo}</dd></div>
            {card.shop && <div><dt>업체 소개 위치</dt><dd>{card.shop}</dd></div>}
            <div><dt>마지막 안내</dt><dd>{plan.action}</dd></div>
        </dl>
        {trade.careful && <p className="ab-alert">개별 상황에 따른 판단과 표현은 게시 전에 해당 분야 전문가가 검토해 주세요.</p>}
        <label className="cn-answer">대표님만 아는 답을 더해 주세요
            <span>{card.askShop || '우리 업체에서 직접 확인할 수 있는 사실은 무엇인가요?'}</span>
            <textarea rows={2} maxLength={400} value={answer} onChange={e => setAnswer(e.target.value)} placeholder="두 지시문에 반영됩니다. 고객 정보는 빼 주세요." />
            <small>이 글감에만 쓰는 답입니다. 업종을 바꾸거나 창을 닫으면 지워집니다.</small>
        </label>
        <details className="cn-preview"><summary>지시문 미리 보기</summary>
            <pre>{plan.prompt}</pre>
            <strong>자동화 앱 요청문</strong><pre>{plan.app}</pre>
        </details>
        <div className="ab-tools">
            <CopyButton className="ab-main" text={() => plan.prompt}>맞춤 지시문 복사</CopyButton>
            <CopyButton text={() => plan.app}>맞춤 앱 요청문 복사</CopyButton>
        </div>
        <Evidence trade={trade} card={card} checked={checked} />
        <ResultForm trade={trade} card={card} scope={scope} />
    </article>;
}
