import { useEffect, useMemo, useRef, useState } from 'react';
import { jobWords, loadCustomerNeeds, ownTradeGuide, type CustomerNeeds, type NeedsTrade } from '../../lib/customerNeeds';
import { allTrades, type Goal } from '../../lib/needsDirectory';
import { availableGoals, customTrade, goals, orderCards, type Details } from '../../lib/needsPlan';
import { useLewordSession } from '../../lib/useLewordSession';
import CopyButton from './now/CopyButton';
import NeedsPicker from './NeedsPicker';
import { checkedKst, readStored, saveStored, shopFrom, ShopForm, Topic } from './NeedsDetails';
import { loadLive, type LiveData } from '../../lib/needsLive';
import './AiBriefingTab.css';
import './CustomerNeedsTab.css';

interface CustomInput { jobs: string; asked: string; extras: string }
function OwnTrade({ value, update, shop }: { value: CustomInput; update: (next: CustomInput) => void; shop: Details }) {
    const { jobs, asked, extras } = value;
    return <section className="cn-own">
        <h3>내가 하는 일로 글감 만들기</h3>
        <div className="cn-fields">
            <label>상품이나 서비스<input maxLength={120} placeholder="예) 맞춤 가죽 지갑 제작" value={jobs} onChange={e => update({ ...value, jobs: e.target.value })} /></label>
            <label>실제로 받은 질문 한 줄 <small>선택</small><input maxLength={200} value={asked} placeholder="예) 각인하면 교환할 수 있나요?" onChange={e => update({ ...value, asked: e.target.value })} /></label>
        </div>
            <p className="ab-muted">첫 번째 상품과 질문으로 글감 네 개를 만듭니다. 상품을 바꾸면 질문과 업체 정보가 초기화됩니다. 고객 정보는 빼 주세요.</p>
        <details open={!jobs.trim()}>
            <summary>지식iN 질문으로 더 찾아보기</summary>
            <div className="cn-words">{jobWords(jobs).map(word => <a key={word} href={'https://kin.naver.com/search/list.naver?' + new URLSearchParams({ query: word })} target="_blank" rel="noreferrer">지식iN에서 「{word}」 보기 ↗</a>)}</div>
            <label>추가 참고 질문<textarea rows={3} maxLength={3750} value={extras} placeholder="위 질문 외에 더 있다면 한 줄에 하나씩 적어 주세요." onChange={e => update({ ...value, extras: e.target.value })} /></label>
            <p className="ab-muted">여러 질문으로 글감 여덟 개를 더 찾으려면 아래 지시문을 검색 가능한 AI에 붙여 넣으세요.</p>
            <CopyButton text={() => ownTradeGuide(jobs, shop, [asked, extras].join('\n'))}>글감 찾기 지시문 복사</CopyButton>
        </details>
    </section>;
}

function Library({ trade, shop, checked, scope }: { trade: NeedsTrade; shop: Details; checked?: string; scope: string }) {
    const [goal, setGoal] = useState<Goal>('all');
    const [source, setSource] = useState('all');
    const [shown, setShown] = useState(8);
    const [title, setTitle] = useState('');
    const [answers, setAnswers] = useState<Record<string, string>>({});
    const menu = useRef<HTMLDivElement>(null);
    const pane = useRef<HTMLDivElement>(null);
    const measured = trade.cards.filter(c => c.live);
    const counts = { all: trade.cards.length, kin: measured.filter(c=>c.live?.kind==='kin').length,
        search: measured.filter(c=>c.live?.kind==='search').length, base: trade.cards.length-measured.length };
    const filtered = trade.cards.filter(c => source === 'all' || (source === 'base' ? !c.live : c.live?.kind === source));
    const ordered = orderCards(filtered.length ? filtered : trade.cards, goal, trade.id);
    const card = ordered.find(c => (c.live?.id ?? c.title) === title) ?? ordered[0];
    const selectedKey = card.live?.id ?? card.title;
    const reset = () => {
        setTitle(''); setShown(8);
        menu.current?.querySelector('.ab-list')?.scrollTo({ top: 0 });
    };
    const show = (next: string) => {
        setTitle(next);
        requestAnimationFrame(() => {
            const top = pane.current?.getBoundingClientRect().top ?? 0;
            if (top < 60 || top > window.innerHeight * 0.45) pane.current?.scrollIntoView({ block: 'start' });
            pane.current?.focus({ preventScroll: true });
        });
    };
    return <>
        <div className="cn-goals" role="group" aria-label="원하는 결과">
            <strong>원하는 결과</strong>
            {availableGoals(trade).map(k => <button key={k} type="button" aria-pressed={goal === k} onClick={() => {
                reset(); setGoal(k);
            }}>{goals[k]}</button>)}
        </div>
        <div className="ab-grid">
            <div className="ab-menu" ref={menu}>
                <div className="cn-menu-title"><h4>{trade.label}</h4><b>{ordered.length}개</b></div>
                {measured.length > 0 ? <div className="cn-sources" role="group" aria-label="글감 근거">
                    {(['all','kin','search','base'] as const).map((id,i) => counts[id] > 0 && <button type="button" key={id}
                        aria-pressed={source===id} onClick={() => { reset(); setSource(id); }}>
                        {['추천순','지식iN','네이버 자동완성','기본 글감'][i]} {counts[id]}
                    </button>)}
                </div> : <p className="ab-muted">{goal === 'all' ? '궁금증 해결부터 업체 선택까지' : '선택한 목표에 맞춰 먼저 쓸 글을 맨 위에 놓았어요.'}</p>}
                {goal!=='all' && measured.length>0 && !filtered.some(c=>c.live?.intent===goal) && source!=='base' &&
                    <p className="ab-muted">이 목표와 정확히 맞는 수집 자료가 없어 다른 글감도 함께 제안합니다.</p>}
                <div className="ab-list" role="group" aria-label="글감 목록">
                    {ordered.slice(0,shown).map((item, i) => (
                        <button key={item.live?.id ?? item.title} type="button" aria-pressed={item === card} onClick={() => show(item.live?.id ?? item.title)}>
                            <span>{item.live ? `${i===0 ? '먼저 쓸 글 · ' : ''}${item.live.kind==='kin'?'지식iN':'자동완성'} · ${goals[item.live.intent]}` :
                                `${goal !== 'all' && !i ? '먼저 쓸 글' : item.kind === 'help' ? '궁금증 해결' : '선택·비교'} · ${item.keyword}`}</span>
                            <strong>{item.title}</strong>
                        </button>
                    ))}
                    {ordered.length > shown && <button type="button" className="cn-more" onClick={()=>setShown(n=>n+8)}>다음 {Math.min(8,ordered.length-shown)}개 보기 · {ordered.length-shown}개 남음</button>}
                </div>
            </div>
            <div className="ab-pane" ref={pane} tabIndex={-1}>
                <Topic key={selectedKey} trade={trade} card={card} shop={shop} checked={checked} goal={goal} scope={scope}
                    answer={Object.prototype.hasOwnProperty.call(answers, selectedKey) ? answers[selectedKey] : ''}
                    setAnswer={v => setAnswers(prev => ({ ...prev, [selectedKey]: v }))} />
                <button type="button" className="ab-return" onClick={() => menu.current?.scrollIntoView({ block: 'start' })}>글감 목록으로</button>
            </div>
        </div>
    </>;
}

export function CustomerNeedsView({ data, owner = '', live }: { data: CustomerNeeds; owner?: string; live?: LiveData }) {
    const scope = owner ? 'leword.needs.user.' + encodeURIComponent(owner) : 'leword.needs';
    const tradeKey = scope + '.trade';
    const shopKey = scope + '.shop.';
    const trades = useMemo(() => allTrades(data.trades).map(t => {
        const rows = live?.byTrade[t.id];
        return Array.isArray(rows) ? { ...t, cards: [...rows, ...t.cards] } : t;
    }), [data, live]);
    const [initial] = useState(() => readStored(tradeKey));
    const [active, setActive] = useState(() => (initial === 'own' || trades.some(t => t.id === initial)) ? String(initial) : trades[0].id);
    const [draft, setDraft] = useState<CustomInput>({ jobs: '', asked: '', extras: '' });
    const [failedSave, setFailedSave] = useState(false);
    // Legacy profiles had no account ID. Leave them untouched and never inject them into a member's prompt.
    const [shops, setShops] = useState<Record<string, Details>>(() =>
        Object.fromEntries(trades.map(t => [t.id, shopFrom(readStored(shopKey + t.id))])));
    const own = active === 'own';
    const trade = own ? customTrade(draft.jobs, draft.asked) : trades.find(t => t.id === active) ?? trades[0];
    const shop = shops[active] ?? {};
    const updateDraft = (next: CustomInput) => {
        if (draft.jobs.trim() && next.jobs.trim() !== draft.jobs.trim()) {
            setDraft({ jobs: next.jobs, asked: '', extras: '' });
            setShops(prev => ({ ...prev, own: {} }));
        } else setDraft(next);
    };
    const choose = (id: string, custom?: string) => {
        if (custom) updateDraft({ jobs: custom, asked: '', extras: '' });
        if (id === active) return;
        if (!saveStored(tradeKey, id)) setFailedSave(true);
        setActive(id);
    };
    const change = (next: Details) => {
        setShops(prev => ({ ...prev, [active]: next }));
        if (!own && !saveStored(shopKey + active, next)) setFailedSave(true);
    };
    return <div className="ab-board">
        <NeedsPicker trades={trades} active={active} choose={choose} />
        {!own && live && <div className="cn-fresh">
            <b>3시간마다 수집</b>
            <span>최근 수집 {checkedKst(live.updatedAt)} · 한국 시간</span>
            <details><summary>추천 기준</summary>
                <p>지식iN 질문과 네이버 자동완성에서 견적·예약·구매 등 의도가 구체적인 표현을 먼저 찾습니다. 최근 확인 시각, 두 출처의 일치 여부와 확인된 월간 검색량을 비교하고 비슷한 글감을 묶습니다. 질문 작성일과 자료 확인 시각은 다를 수 있습니다.</p>
                <p>최대 30일간 확인된 자료를 사용하며, 업종별 수집이 지연되면 이전 확인 시각을 유지합니다. 자동완성은 검색 표현의 예시이고 추천 순서는 실제 구매율과 다를 수 있습니다.</p>
            </details>
            {Date.now()-Date.parse(live.updatedAt)>7*3600_000 && <strong>업데이트 지연 · 마지막 확인 자료를 표시합니다.</strong>}
            {!trade.cards.some(c=>c.live) && <strong>이 업종은 조건을 통과한 자료가 없어 기본 글감을 표시합니다.</strong>}
        </div>}
        {own && <OwnTrade value={draft} update={updateDraft} shop={shop} />}
        {failedSave && <p role="alert">브라우저에 설정을 저장하지 못했습니다. 이 화면에서는 계속 사용할 수 있어요.</p>}
        {trade.cards.length > 0 && <>
            <ShopForm shop={shop} trade={trade} change={change} />
            <Library key={own ? draft.jobs + '\n' + draft.asked : active} trade={trade} shop={shop} scope={scope}
                checked={data.trades.some(t => t.id === active) ? data.checkedOn : undefined} />
        </>}
    </div>;
}

export default function CustomerNeedsTab() {
    const owner = useLewordSession()?.userId.trim() || '';
    const [data, setData] = useState<CustomerNeeds | null>(null);
    const [failed, setFailed] = useState(false);
    const [round, setRound] = useState(0);
    useEffect(() => {
        const request = new AbortController();
        setFailed(false);
        loadCustomerNeeds(request.signal).then(setData).catch(() => { if (!request.signal.aborted) setFailed(true); });
        return () => request.abort();
    }, [round]);
    const [live, setLive] = useState<LiveData>();
    const [unavailable, setUnavailable] = useState(false);
    useEffect(() => {
        const request = new AbortController();
        let lastCheck = 0;
        const refresh = () => {
            if (lastCheck && (document.hidden || Date.now() - lastCheck < 15 * 60_000)) return;
            lastCheck = Date.now();
            loadLive(request.signal).then(value => {
                if (request.signal.aborted) return;
                setLive(prior => prior && prior.updatedAt > value.updatedAt ? prior : value);
                setUnavailable(false);
            }).catch(() => { if (!request.signal.aborted) setUnavailable(true); });
        };
        refresh();
        const timer = window.setInterval(refresh, 15 * 60_000);
        document.addEventListener('visibilitychange', refresh);
        return () => {
            request.abort();
            window.clearInterval(timer);
            document.removeEventListener('visibilitychange', refresh);
        };
    }, [round]);
    const body = useMemo(() => data && <CustomerNeedsView key={owner} data={data} owner={owner} live={live} />, [data, owner, live]);
    return (
        <section className="ab-root cn-root" aria-label="손님이 찾는 글감">
            {unavailable && <div className="ab-retry"><p role="status">최근 수집 자료를 불러오지 못했습니다. 이전 글감을 표시합니다.</p><button type="button" onClick={()=>setRound(n=>n+1)}>수집 자료 다시 읽기</button></div>}
            {body}
            {!data && !failed && <p role="status">글감을 읽고 있습니다…</p>}
            {failed && <>
                <div className="ab-retry"><p role="alert">일부 기본 업종 자료를 불러오지 못했습니다.</p><button type="button" onClick={() => setRound((count) => count + 1)}>다시 읽기</button></div>
                <CustomerNeedsView key={owner} data={{ checkedOn: '', trades: [] }} owner={owner} live={live} />
            </>}
        </section>
    );
}
