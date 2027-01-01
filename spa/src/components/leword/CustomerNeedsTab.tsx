import { useEffect, useMemo, useRef, useState } from 'react';
import { jobWords, loadCustomerNeeds, ownTradeGuide, type CustomerNeeds, type NeedsTrade } from '../../lib/customerNeeds';
import { allTrades, type Goal } from '../../lib/needsDirectory';
import { availableGoals, customTrade, goals, orderCards, type Details } from '../../lib/needsPlan';
import { useLewordSession } from '../../lib/useLewordSession';
import CopyButton from './now/CopyButton';
import NeedsPicker from './NeedsPicker';
import { readStored, saveStored, shopFrom, ShopForm, Topic } from './NeedsDetails';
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
    const [title, setTitle] = useState('');
    const [answers, setAnswers] = useState<Record<string, string>>({});
    const menu = useRef<HTMLDivElement>(null);
    const pane = useRef<HTMLDivElement>(null);
    const ordered = orderCards(trade.cards, goal, trade.id);
    const card = ordered.find(c => c.title === title) ?? ordered[0];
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
                setTitle(''); setGoal(k);
                menu.current?.querySelector('.ab-list')?.scrollTo({ top: 0 });
            }}>{goals[k]}</button>)}
        </div>
        <div className="ab-grid">
            <div className="ab-menu" ref={menu}>
                <div className="cn-menu-title"><h4>{trade.label}</h4><b>{ordered.length}개</b></div>
                <p className="ab-muted">{goal === 'all' ? '궁금증 해결부터 업체 선택까지' : '선택한 목표에 맞춰 먼저 쓸 글을 맨 위에 놓았어요.'}</p>
                <div className="ab-list" role="group" aria-label="글감 목록">
                    {ordered.map((item, i) => (
                        <button key={item.title} type="button" aria-pressed={item === card} onClick={() => show(item.title)}>
                            <span>{goal !== 'all' && !i ? '먼저 쓸 글' : item.kind === 'help' ? '궁금증 해결' : '선택·비교'} · {item.keyword}</span>
                            <strong>{item.title}</strong>
                        </button>
                    ))}
                </div>
            </div>
            <div className="ab-pane" ref={pane} tabIndex={-1}>
                <Topic key={card.title} trade={trade} card={card} shop={shop} checked={checked} goal={goal} scope={scope}
                    answer={Object.prototype.hasOwnProperty.call(answers, card.title) ? answers[card.title] : ''}
                    setAnswer={v => setAnswers(prev => ({ ...prev, [card.title]: v }))} />
                <button type="button" className="ab-return" onClick={() => menu.current?.scrollIntoView({ block: 'start' })}>글감 목록으로</button>
            </div>
        </div>
    </>;
}

export function CustomerNeedsView({ data, owner = '' }: { data: CustomerNeeds; owner?: string }) {
    const scope = owner ? 'leword.needs.user.' + encodeURIComponent(owner) : 'leword.needs';
    const tradeKey = scope + '.trade';
    const shopKey = scope + '.shop.';
    const trades = useMemo(() => allTrades(data.trades), [data]);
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
    const body = useMemo(() => data && <CustomerNeedsView key={owner} data={data} owner={owner} />, [data, owner]);
    return (
        <section className="ab-root cn-root" aria-label="손님이 찾는 글감">
            {body}
            {!data && !failed && <p role="status">글감을 읽고 있습니다…</p>}
            {failed && <>
                <div className="ab-retry"><p role="alert">네이버 확인 자료를 불러오지 못해 기획 예시와 직접 입력만 표시합니다.</p><button type="button" onClick={() => setRound((count) => count + 1)}>다시 읽기</button></div>
                <CustomerNeedsView key={owner} data={{ checkedOn: '', trades: [] }} owner={owner} />
            </>}
        </section>
    );
}
