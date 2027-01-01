import { useEffect, useMemo, useRef, useState } from 'react';
import { KIND_LABEL, KIND_NOTE, jobWords, loadCustomerNeeds, needsGuide, ownTradeGuide, type CustomerNeeds, type NeedsCard, type NeedsShop, type NeedsTrade } from '../../lib/customerNeeds';
import CopyButton from './now/CopyButton';
import './AiBriefingTab.css';
import './CustomerNeedsTab.css';

/**
 * 손님이 찾는 글감(2027-01-01 사장님 "리워드에도 손님이 찾는 글감을 찾을 수 있는 탭이 있어야지").
 * A shop picks its trade, reads what customers are stuck on, and copies the text that writes the post.
 */
const SHOP_KEY = 'leword.needs.shop';
const TRADE_KEY = 'leword.needs.trade';
const OWN = 'own';
const searchUrl = (word: string) => `https://search.naver.com/search.naver?query=${encodeURIComponent(word)}`;
const kinUrl = (word: string) => `https://kin.naver.com/search/list.naver?query=${encodeURIComponent(word)}`;
const read = <T,>(key: string, fallback: T): T => { try { const kept = localStorage.getItem(key); return kept ? JSON.parse(kept) as T : fallback; } catch { return fallback; } };
const keep = (key: string, value: unknown) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* a full or blocked store only loses the convenience */ } };

function ShopForm({ shop, change }: { shop: NeedsShop; change: (next: NeedsShop) => void }) {
    return (
        <details className="cn-shop">
            <summary>내 업체 적어 두기 {shop.name || shop.region ? `(${[shop.name, shop.region].filter(Boolean).join(' · ')})` : '(지시문에 같이 들어갑니다)'}</summary>
            <div className="cn-fields">
                <label>업체 이름<input value={shop.name ?? ''} maxLength={40} onChange={(event) => change({ ...shop, name: event.target.value })} /></label>
                <label>일하는 지역<input value={shop.region ?? ''} maxLength={60} placeholder="시 · 구 · 동, 전국이면 전국" onChange={(event) => change({ ...shop, region: event.target.value })} /></label>
                <label className="cn-wide">확실한 사실 (한 줄에 하나)<textarea rows={4} value={shop.facts ?? ''} maxLength={1200} placeholder={'예: 출장비는 따로 받지 않습니다\n예: 끝난 뒤 6개월 안에 같은 곳이 막히면 다시 봐 드립니다'} onChange={(event) => change({ ...shop, facts: event.target.value })} /></label>
            </div>
            <p className="ab-muted">이 기기에만 저장됩니다.</p>
        </details>
    );
}

function Topic({ card, trade, shop }: { card: NeedsCard; trade: NeedsTrade; shop: NeedsShop }) {
    return (
        <>
            <div className="ab-tag">{trade.label}　/　{KIND_LABEL[card.kind]}</div>
            <h3>{card.title}</h3>
            <p>{card.trouble}</p>
            <div className="ab-tools">
                <CopyButton className="ab-main" text={() => needsGuide(card, trade, shop)}>작성 지시문 복사</CopyButton>
                <CopyButton text={() => card.request}>자동화 앱 요청문 복사</CopyButton>
            </div>
            <p className="ab-muted">작성 지시문은 챗GPT나 클로드에 붙여 넣습니다. 리더스프로 자동화 앱에서는 키워드 칸에 <b>{card.keyword}</b>, 추가 요청사항 칸에 요청문을 넣습니다.</p>
            <dl>
                {card.who && <div><dt>읽는 사람</dt><dd>{card.who}</dd></div>}
                {card.fear && <div><dt>속마음</dt><dd>{card.fear}</dd></div>}
                <div><dt>검색창 말</dt><dd className="cn-words">{card.typed.map((word) => <a key={word} href={searchUrl(word)} target="_blank" rel="noreferrer">{word} ↗</a>)}</dd></div>
                <div><dt>알려 줄 것</dt><dd><ul>{card.tips.map((tip) => <li key={tip}>{tip}</li>)}</ul><p className="ab-muted">{trade.careful ? '올리기 전에 원장님 · 세무사님이 맞는 말인지 꼭 확인하세요.' : '사장님 현장과 맞는지 보고, 다르면 고쳐 쓰세요.'}</p></dd></div>
                {card.shop && <div><dt>업체 이야기</dt><dd>{card.shop}</dd></div>}
                {card.photo && <div><dt>찍을 사진</dt><dd>{card.photo}</dd></div>}
            </dl>
            {card.askShop && <section className="ab-guide"><h4>사장님만 답할 수 있는 것</h4><p>{card.askShop}</p><p className="ab-muted">한 줄만 적어 넣어도 다른 글에 없는 내용이 됩니다. 위의 「내 업체 적어 두기」에 적어 두세요.</p></section>}
            {card.quotes.length > 0 && <section className="ab-sources"><h4>지식인에서 읽은 질문</h4>
                <ol>{card.quotes.map((quote, index) => <li key={quote.url + quote.said}><a href={quote.url} target="_blank" rel="noreferrer"><span>{index + 1}</span>“{quote.said}” ↗</a></li>)}</ol>
                <p className="ab-muted">분위기만 참고하세요. 남의 말을 그대로 옮기거나 우리 손님 이야기인 것처럼 쓰지 않습니다.</p></section>}
        </>
    );
}

function OwnTrade({ shop }: { shop: NeedsShop }) {
    const [jobs, setJobs] = useState('');
    const [pasted, setPasted] = useState('');
    const words = jobWords(jobs);
    return (
        <>
            <div className="ab-tag">목록에 없는 업종</div>
            <h3>내 업종의 글감 직접 찾기</h3>
            <p>지식인에서 손님 질문을 몇 개 옮겨 오면, 짐작이 아니라 진짜 손님 이야기로 글감이 나옵니다.</p>
            <label className="cn-own">① 하는 일 (쉼표로 나눠 적기)<input value={jobs} maxLength={120} placeholder="예: 반찬 가게, 도시락 단체 주문" onChange={(event) => setJobs(event.target.value)} /></label>
            {words.length > 0 && <p className="cn-words">{words.map((word) => <a key={word} href={kinUrl(word)} target="_blank" rel="noreferrer">지식인에서 「{word}」 보기 ↗</a>)}</p>}
            <label className="cn-own">② 읽은 질문 붙여 넣기 (없으면 비워 두기)<textarea rows={6} value={pasted} maxLength={4000} placeholder="질문 다섯 개쯤이면 넉넉합니다. 이름과 전화번호는 빼고 붙여 넣으세요." onChange={(event) => setPasted(event.target.value)} /></label>
            <div className="ab-tools"><CopyButton className="ab-main" text={() => ownTradeGuide(jobs, shop, pasted)}>③ 글감 찾기 지시문 복사</CopyButton></div>
            <p className="ab-muted">인터넷 검색이 되는 챗GPT나 클로드에 붙여 넣으세요.</p>
        </>
    );
}

export function CustomerNeedsView({ data }: { data: CustomerNeeds }) {
    const [tradeId, setTradeId] = useState(() => read(TRADE_KEY, ''));
    const [title, setTitle] = useState('');
    const [shop, setShop] = useState<NeedsShop>(() => read(SHOP_KEY, {}));
    const pane = useRef<HTMLDivElement>(null);
    const menu = useRef<HTMLDivElement>(null);
    const own = tradeId === OWN;
    const trade = data.trades.find((one) => one.id === tradeId) ?? data.trades[0];
    const card = trade.cards.find((one) => one.title === title) ?? trade.cards[0];
    const choose = (id: string) => { setTradeId(id); setTitle(''); keep(TRADE_KEY, id); };
    const open = (next: NeedsCard) => {
        setTitle(next.title);
        requestAnimationFrame(() => { const top = pane.current?.getBoundingClientRect().top ?? 0; if (top < 45 || top > window.innerHeight * 0.45) pane.current?.scrollIntoView({ block: 'start' }); });
    };
    return (
        <div className="ab-board">
            <p className="ab-tag">네이버 검색창 · 지식인　/　{data.checkedOn.replace(/-/g, '.')} 확인</p>
            <h2>손님이 찾는 글감</h2>
            <p>업체 자랑 대신, 손님이 막혀서 찾는 이야기로 쓰는 글감입니다. 업종을 고르세요.</p>
            <div className="cn-trades" role="group" aria-label="업종 고르기">
                {data.trades.map((one) => <button key={one.id} type="button" aria-pressed={!own && one === trade} onClick={() => choose(one.id)}>{one.label}</button>)}
                <button type="button" aria-pressed={own} onClick={() => choose(OWN)}>목록에 없어요</button>
            </div>
            <ShopForm shop={shop} change={(next) => { setShop(next); keep(SHOP_KEY, next); }} />
            {own ? <div className="cn-alone"><OwnTrade shop={shop} /></div> : (
                <div className="ab-grid">
                    <div className="ab-menu" ref={menu}>
                        {(['help', 'hire'] as const).map((kind) => {
                            const cards = trade.cards.filter((one) => one.kind === kind);
                            return cards.length > 0 && (
                                <section key={kind} className="ab-list" aria-label={KIND_LABEL[kind]}>
                                    <h4>{KIND_LABEL[kind]} {cards.length}</h4>
                                    <p className="ab-muted">{KIND_NOTE[kind]}</p>
                                    {cards.map((one) => <button key={one.title} type="button" aria-pressed={one === card} onClick={() => open(one)}><strong>{one.title}</strong><small>{one.typed.slice(0, 2).join(' · ')}</small></button>)}
                                </section>
                            );
                        })}
                    </div>
                    <div className="ab-pane" ref={pane}><Topic key={trade.id + card.title} card={card} trade={trade} shop={shop} />
                        <button type="button" className="ab-return" onClick={() => menu.current?.scrollIntoView({ block: 'start' })}>글감 목록으로</button></div>
                </div>
            )}
        </div>
    );
}

export default function CustomerNeedsTab() {
    const [data, setData] = useState<CustomerNeeds | null>(null);
    const [failed, setFailed] = useState(false);
    const [round, setRound] = useState(0);
    useEffect(() => {
        const request = new AbortController();
        setFailed(false);
        loadCustomerNeeds(request.signal).then(setData).catch(() => { if (!request.signal.aborted) setFailed(true); });
        return () => request.abort();
    }, [round]);
    const body = useMemo(() => data && <CustomerNeedsView data={data} />, [data]);
    return (
        <section className="ab-root cn-root" aria-label="손님이 찾는 글감">
            {body}
            {!data && !failed && <p role="status">글감을 읽고 있습니다…</p>}
            {failed && <div className="ab-retry"><p role="alert">글감을 불러오지 못했습니다.</p><button type="button" onClick={() => setRound((count) => count + 1)}>다시 읽기</button></div>}
        </section>
    );
}
