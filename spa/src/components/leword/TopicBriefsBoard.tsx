import { loadSavedBoard, boardSourceNote } from '../../lib/boardBridge';
import { useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import { distinctBriefs, rankBriefs } from '../../lib/topicBriefRanking';
import { useShuffleSeed } from '../../lib/useShuffleSeed';
import LicenseGate, { isUnlocked } from './LicenseGate';
import { naverSearchUrl } from './preemptionMeta';
import { BoardFreshness } from './BoardFreshness';
import { normalizeTopicBrief, searchVolumeLabel, briefVolumeLabel, briefVolumeDetail, type TopicBriefView } from '../../lib/topicBriefsModel';
import { planBrief, copyBriefPlan, copyBriefImages } from '../../lib/topicBriefPlan';
import './TopicBriefsBoard.css';
import { ReaderQuestions } from './ReaderQuestions';
import { briefNeed, koreaDay } from '../../lib/readerNeeds';
// 검색어 덧붙이기(2026-10-20 사장님 "오늘의 글감도 마찬가지") — 그래프 · 지식인 · 해결할 문제 · 행동 제목 · 벤치마킹, 지금 뜨는 글감 먼저
import { enrichKey, isHotEnrich, loadKeywordEnrich, type KeywordEnrich } from '../../lib/keywordEnrich.mjs';
import KeywordAids from './shared/KeywordAids';
import KeywordGraph from './shared/KeywordGraph';
import Reveal from '../motion/Reveal';

type RoundSlot = '아침' | '오후' | '저녁';
// day 는 7일 창고(2026-09-29)부터 적힌다. 없으면 builtAt 의 KST 날짜로 읽는다.
interface BriefRound { day?: string; slot: RoundSlot; builtAt: string; briefs: unknown[] }
export interface TopicBriefs { builtAt: string; day?: string; slot?: RoundSlot; shelfDays?: number; rounds?: BriefRound[]; briefs?: unknown[] }
const SLOT_TIME: Record<RoundSlot, string> = { 아침: '04:23', 오후: '10:23', 저녁: '16:23' };
const SLOT_ORDER: Record<RoundSlot, number> = { 아침: 0, 오후: 1, 저녁: 2 };
const FREE_BRIEFS = 3;
const PAGE_SIZE = 30;
const PRIORITY_STORAGE = 'leword.briefs.main-field.v1';
const FINANCIAL_FIRST = '__financial__';
const ORIGINAL_ORDER = '__all__';
const financialField = (field: string) => /지원금|복지|비즈니스|소상공인|경제|금융|부동산/.test(field);
const loadPreference = () => { try { const value = localStorage.getItem(PRIORITY_STORAGE); return value && value.length <= 80 ? value : ORIGINAL_ORDER; } catch { return ORIGINAL_ORDER; } };
const TIMING_LABEL = { NOW: '지금 작성', NEXT: '일정 전 작성', ALWAYS: '상시 작성' };
const kst = (iso: string) => Number.isFinite(Date.parse(iso)) ? new Date(iso).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '시간 확인 필요';
const kstDay = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Seoul' });

/** 대표 제목과 제목 후보 복사 — 후보 라벨 안에서 눌러도 라디오 선택은 바꾸지 않는다. */
function CopyTitle({ text }: { text: string }) {
    const [done, setDone] = useState('');
    const copy = async (event: { preventDefault(): void; stopPropagation(): void }) => {
        event.preventDefault(); event.stopPropagation();
        try { await navigator.clipboard.writeText(text); setDone('복사됨'); } catch { setDone('선택해 복사해 주세요'); }
        window.setTimeout(() => setDone(''), 1500);
    };
    return <button type="button" className="tb-title-copy" onClick={(event) => void copy(event)} aria-label={`제목 복사: ${text}`}>{done || '복사'}</button>;
}

export function BriefCard({ brief, featured = false, onAnalyze, enrich, day, cardId }: { cardId?: string; brief: TopicBriefView; featured?: boolean; onAnalyze?: (keyword: string) => void; enrich?: KeywordEnrich; day?: string }) {
    const groupId = useId();
    const [choice, setChoice] = useState('');
    const plan = useMemo(() => planBrief(brief, choice), [brief, choice]);
    const ready = brief.status === 'supported';
    const need = briefNeed(brief, koreaDay(Date.now()));
    const stale = (day && day !== kstDay(new Date().toISOString())) || (brief.timing === 'NOW' && !need.recent);
    const { seoTitles, homeTitles } = plan;
    const selectedTitle = [...seoTitles, ...homeTitles].includes(choice) ? choice : seoTitles[0];
    const [feedback, setFeedback] = useState('');
    const [manualCopy, setManualCopy] = useState('');
    const select = (title: string) => { setChoice(title); setFeedback(''); setManualCopy(''); };
    const copy = async (kind: 'plan' | 'images' | 'title') => {
        const content = kind === 'plan' ? copyBriefPlan(brief, selectedTitle)
            : kind === 'images' ? copyBriefImages(brief, selectedTitle) : selectedTitle;
        try {
            await navigator.clipboard.writeText(content);
            setManualCopy('');
            setFeedback(kind === 'plan' ? (ready ? '선택 제목과 작성안, 원문을 복사했습니다.' : '발행 전 조사할 질문과 원문을 복사했습니다.')
                : kind === 'images' ? '대표 1장과 본문 3장의 이미지 프롬프트를 복사했습니다.' : '선택한 제목을 복사했습니다.');
        } catch { setManualCopy(content); setFeedback('자동 복사가 되지 않았습니다. 아래 내용을 선택해 복사하세요.'); }
    };
    const list = (items: string[]) => <ul>{items.map((item, i) => <li key={i}>{item}</li>)}</ul>;
    const terms = [...new Set([...plan.related, ...brief.related.map(item => item.keyword)])];
    return <article id={cardId} tabIndex={-1} className={`tb-card ${featured ? 'tb-card-featured' : ''} ${brief.recommended ? 'tb-card-recommended' : ''}`}>
        <div className="tb-card-top">
            <span className={`tb-timing tb-timing-${ready && !stale ? brief.timing : 'check'}`}>
                {!ready ? '발행 보류' : stale ? '시점 재확인' : TIMING_LABEL[brief.timing]}
            </span>
            {brief.recommended && <span className="tb-recommended-badge" title="검색 조건과 근거 검토 기준입니다. 발행 시점은 별도로 확인하세요."><span aria-hidden="true">★</span> 추천 글감</span>}
            <span className="tb-category">{brief.field}{day && ' · ' + day.slice(5).replace('-', '.')}</span>
            <span className="tb-state">{ready ? '근거 검토 완료' : '추가 확인 필요'} · 원문 {brief.sources.length}곳</span>
        </div>
        <div className="tb-card-heading"><h3>{ready ? selectedTitle : brief.core.keyword}</h3><CopyTitle text={ready ? selectedTitle : brief.core.keyword} /></div>
        <div className="rq-reader">
            <strong>{ready && brief.audience ? brief.audience : need.angle.reader}</strong> · {need.why}
            <small>다시 찾을 정보 · {need.angle.revisit}</small>
        </div>
        <div className="tb-metrics">
            <a className="tb-keyword" href={naverSearchUrl(brief.core.keyword)} target="_blank" rel="noreferrer">{brief.core.keyword} ↗</a>
            <span title={briefVolumeDetail(brief.core)}>월 검색량 <b>{briefVolumeLabel(brief.core)}</b></span>
            <span title={brief.core.documentCountMeasuredAt ? '문서량 측정 ' + kst(brief.core.documentCountMeasuredAt) : undefined}>블로그 문서량 <b>{searchVolumeLabel(brief.core.documentCount)}</b></span>
            <span>상위 10개 중 핵심어를 포함한 제목 <b>{brief.core.serpFacing === null ? '미측정' : brief.core.serpFacing + '개'}</b></span>
            {brief.alternative && <a className="tb-alternative" href={naverSearchUrl(brief.alternative.keyword)} target="_blank" rel="noreferrer">대안 · {brief.alternative.keyword}</a>}
        </div>
        <p className="tb-volume-note">{briefVolumeDetail(brief.core)}</p>
        <div style={{ margin: '8px 0 0' }}><KeywordGraph keyword={brief.core.keyword} series={enrich?.demand?.series} unit="week" asOf={enrich?.demand?.asOf} /></div>
        {isHotEnrich(enrich) && enrich?.demand?.fact && <p className="tb-measurement-note">
            <strong>검색 추이{enrich.demand.asOf ? ' · ' + enrich.demand.asOf + ' 기준' : ''}</strong> · {enrich.demand.fact}
        </p>}
        {ready ? <section className="tb-summary"><h4>무슨 일이 있었나요</h4><p>{brief.summary}</p></section>
            : <section className="tb-check-first"><h4>먼저 확인할 내용</h4>{list(plan.checks)}</section>}
        <section className="tb-routes" aria-label="검색과 홈판 작성 전략">
            <div><h4>검색에서 답할 질문</h4><p>{plan.question}</p><small>{plan.search.split(' · ').pop()}</small></div>
            <div><h4>홈판에서 시선을 끌 장면</h4><p>{plan.feed}</p><small>대표 사진 · {plan.cover}</small></div>
        </section>
        <fieldset className="tb-titles">
            <legend>{ready ? '제목 후보' : '조사용 가제'} · 선택한 제목을 작성안과 이미지 프롬프트에 반영합니다</legend>
            <div className="tb-title-grid">
                <div><h4>네이버 SEO 제목</h4>{seoTitles.map((title, index) =>
                    <label key={index}><input type="radio" name={groupId + '-title'} checked={selectedTitle === title} onChange={() => select(title)} /><span>{title}</span><CopyTitle text={title} /></label>)}</div>
                <div><h4>네이버 홈판 제목</h4>{homeTitles.map((title, index) =>
                    <label key={index}><input type="radio" name={groupId + '-title'} checked={selectedTitle === title} onChange={() => select(title)} /><span>{title}</span><CopyTitle text={title} /></label>)}</div>
            </div>
        </fieldset>
        <div className="tb-copy-actions">
            <button type="button" className="lw-picks-btn" onClick={() => void copy('plan')}>작성안 전체 복사</button>
            <button type="button" className="lw-picks-btn" onClick={() => void copy('images')}>이미지 프롬프트 복사</button>
            <button type="button" className="lw-picks-btn" onClick={() => void copy('title')}>선택 제목 복사</button>
            {onAnalyze && <button type="button" className="lw-picks-btn" onClick={() => onAnalyze(brief.core.keyword)}>검색어 분석</button>}
        </div>
        <p className="tb-feedback" role="status" aria-live="polite">{feedback}</p>
        {manualCopy && <textarea className="tb-manual-copy" aria-label="직접 복사할 작성안" readOnly value={manualCopy} onFocus={event => event.currentTarget.select()} />}
        <details className="tb-plan">
            <summary>이렇게 쓰세요 · 본문 순서와 이미지 4장</summary>
            <section className="tb-direction"><h4>{ready ? '글을 쓰는 방향' : '원문 조사 순서'}</h4><p>{plan.direction}</p>
                <ol>{plan.sections.map(s => <li key={s.heading}><strong>{s.heading}</strong><p>{s.body}</p><small>본문 이미지 · {s.scene}</small></li>)}</ol>
                {ready && <p>마무리 · {plan.close}</p>}
            </section>
            <div className="tb-guide-columns"><section><h4>반드시 넣을 내용</h4>{list(plan.include)}</section><section className="tb-avoid"><h4>넣지 말아야 할 내용</h4>{list(plan.avoid)}</section></div>
            {ready && plan.checks.length > 0 && <section className="tb-check-first"><h4>추가 확인</h4>{list(plan.checks)}</section>}
            {ready && terms.length > 0 && <section className="tb-related"><h4>같이 넣을 말 · 문맥에 맞게 선택</h4><div>{terms.map(term => {
                const metric = brief.related.find(item => item.keyword === term);
                return <a key={term} href={naverSearchUrl(term)} target="_blank" rel="noreferrer">{term}{metric && <small title={briefVolumeDetail(metric)}>{briefVolumeLabel(metric)}</small>}</a>;
            })}</div></section>}
            <section className="tb-images"><h4>이미지 · 캡처 가이드</h4>
                {ready && <ul>{brief.guide.images.map((image,index) => <li key={index}>
                    <span className="tb-image-kind">{image.kind === 'capture' ? '캡처' : '참고 이미지'}</span><div>
                        <a href={image.url} target="_blank" rel="noreferrer">{image.description} ↗</a>
                        {image.captureArea && <p>확인할 위치 · {image.captureArea}</p>}</div></li>)}</ul>}
                <small>원본의 이용 조건을 확인하세요. 생성 이미지는 설명용으로만 쓰고 실제 현장이나 증거로 제시하지 마세요.</small>
            </section>
        </details>
        {enrich && <details className="tb-plan"><summary>검색 추이와 독자 질문 보기</summary><KeywordAids query={brief.core.keyword} enrich={enrich} /></details>}
        {ready && <details className="tb-evidence"><summary>질문별 답과 근거 · {brief.answers.length}개</summary>
            {brief.answers.map((answer,i) => <div key={i}><strong>{answer.question}</strong><p>{answer.answer}</p>
                {answer.excerpts.map((excerpt,j) => <a key={j} href={excerpt.source.link} target="_blank" rel="noreferrer">{excerpt.source.title} ↗</a>)}</div>)}
        </details>}
        <footer className="tb-sources"><h4>출처</h4>{brief.sources.length ? brief.sources.map((source,index) =>
            <a key={index} href={source.link} target="_blank" rel="noreferrer">{source.title}<small>{source.press}{source.publishedAt ? ' · ' + kst(source.publishedAt) : ''}</small> ↗</a>)
            : <p className="tb-muted">연결된 원문이 없습니다. 출처 확보 후 작성하세요.</p>}</footer>
    </article>;
}

export function TopicBriefsContent({ data, error = '', onAnalyze, sourceNotice, enrich }: { data: TopicBriefs | null; error?: string; onAnalyze?: (keyword: string) => void; sourceNotice?: ReactNode; enrich?: Map<string, KeywordEnrich> }) {
    const [unlocked, setUnlocked] = useState(() => isUnlocked());
    const [preferred, setPreferred] = useState(loadPreference);
    const choosePreference = (value: string) => { setPreferred(value); try { localStorage.setItem(PRIORITY_STORAGE, value); } catch { /* This session still uses the selected order. */ } };
    const [seed, reshuffle] = useShuffleSeed();
    const [field, setField] = useState('전체');
    const [showFields, setShowFields] = useState(false);
    const fieldId = useId();
    const [slot, setSlot] = useState<RoundSlot | 'latest' | 'shelf'>('latest');
    const [status, setStatus] = useState('all');
    const [shown, setShown] = useState(PAGE_SIZE);
    const rounds = useMemo(() => {
        if (!data) return [];
        const raw = Array.isArray(data.rounds) && data.rounds.length ? data.rounds : [data];
        return raw.filter(Boolean).map((round, index) => {
            const builtAt = round.builtAt || data.builtAt;
            const day = round.day && /^\d{4}-\d{2}-\d{2}$/.test(round.day) && Number.isFinite(Date.parse(round.day))
                ? round.day : Number.isFinite(Date.parse(builtAt)) ? kstDay(builtAt) : '';
            const name = round.slot || '아침';
            const briefs = Array.isArray(round.briefs) ? round.briefs : [];
            const items = briefs.map(normalizeTopicBrief).map(brief => ({ brief, day, key: `${day}-${name}-${index}-${brief.id}` }));
            return { day, slot: name, builtAt, items: distinctBriefs(items) };
        }).sort((a, b) => b.day.localeCompare(a.day) || SLOT_ORDER[b.slot] - SLOT_ORDER[a.slot] || Date.parse(b.builtAt) - Date.parse(a.builtAt));
    }, [data]);
    const latestDay = rounds[0]?.day || '';
    const latestBuiltAt = rounds[0]?.builtAt || null;
    const isToday = latestDay === kstDay(new Date().toISOString());
    const latestLabel = latestDay ? new Date(latestDay).toLocaleDateString('ko-KR', {
        timeZone: 'Asia/Seoul', month: 'long', day: 'numeric',
    }) : '날짜 확인 필요';
    const latestRounds = useMemo(() => rounds.filter(round => round.day === latestDay), [rounds, latestDay]);
    const latest = useMemo(() => distinctBriefs(latestRounds.flatMap(round => round.items)), [latestRounds]);
    const shelf = useMemo(() => distinctBriefs(rounds.flatMap(round => round.items)), [rounds]);
    const dayCount = new Set(rounds.map(round => round.day).filter(Boolean)).size;
    const activeRound = latestRounds.find(round => round.slot === slot);
    const activeSlot = activeRound?.slot ?? (slot === 'shelf' ? 'shelf' : 'latest');
    const items = activeRound?.items ?? (slot === 'shelf' ? shelf : latest);
    const showRound = (name: typeof slot) => { setSlot(name); setField('전체'); setShown(PAGE_SIZE); };
    const showField = (name: string) => { setField(name); setShowFields(false); setShown(PAGE_SIZE); };
    const fields = ['전체', ...new Set(items.map(({ brief }) => brief.field))];
    const activeField = fields.includes(field) ? field : '전체';
    const matching = items.filter(({ brief }) => status === 'all' || brief.status === status);
    const filtered = matching.filter(({ brief }) => activeField === '전체' || brief.field === activeField);
    const supported = items.filter(({ brief }) => brief.status === 'supported').length;
    const activePreference = preferred === FINANCIAL_FIRST || fields.includes(preferred) ? preferred : ORIGINAL_ORDER;
    const enrichOf = (brief: TopicBriefView) => enrich?.get(enrichKey(brief.core.keyword));

    // Freeze the guest sample before status, field, edition, preference and asynchronous trend updates.
    const sample = useMemo(() => {
        if (unlocked) return new Set<string>();
        const latestFirst = rankBriefs(latest, { day: latestDay });
        const extra = latest.length >= FREE_BRIEFS ? [] : rankBriefs(shelf.filter(row => row.day !== latestDay), { day: latestDay });
        return new Set([...latestFirst, ...extra].slice(0, FREE_BRIEFS).map(row => row.key));
    }, [unlocked, latest, shelf, latestDay]);
    const available = unlocked ? filtered : filtered.filter(row => sample.has(row.key));
    const ordered = rankBriefs(available, {
        day: latestDay,
        preferred: name => activePreference === FINANCIAL_FIRST ? financialField(name) : name === activePreference,
        seed: unlocked ? seed : undefined,
        enrich: unlocked ? enrich : undefined,
    });
    const visible = ordered.slice(0, shown);
    const remaining = ordered.length - visible.length;
    const targetId = (index:number) => fieldId+'-brief-'+index;
    const leadingStatus = visible[0]?.brief.status;
    const seen = new Set<string>();
    const questions = visible.flatMap(({brief,key}, index) => {
        const need = briefNeed(brief, koreaDay(Date.now()));
        if (seen.size >= 3 || !need.priority || brief.status !== leadingStatus || seen.has(need.angle.kind)) return [];
        seen.add(need.angle.kind);
        const inquiry = planBrief(brief).question.replace(/^검증할 질문 · /,'').replace('「'+brief.core.keyword+'」 ','');
        return [{ key, keyword:brief.core.keyword, label:brief.field+' · '+(brief.status==='supported'?'근거 검토 완료':'발행 보류'),
            question:inquiry, reason:need.why, onSelect:()=> {
                const card = document.getElementById(targetId(index));
                card?.focus({ preventScroll:true });
                card?.scrollIntoView({ block:'start' });
            } }];
    });
    return <section className="lw-picks lw-picks-tab lw-briefs tb-board" aria-label="오늘의 뉴스 글감">
        <header className="tb-toolbar"><div><span className="tb-brand">LEWORD BRIEF</span><h2>오늘의 뉴스 글감 <b>{data ? items.length : '—'}</b></h2></div><p>누가 왜 지금 읽을지, 어떤 근거가 필요한지 확인하세요.</p></header>
        {sourceNotice && <div className="tb-source-notice" role="status">{sourceNotice}</div>}
        <details className="tb-freshness"><summary>{latestBuiltAt ? `최근 공개 · ${kst(latestBuiltAt)}` : '갱신 일정 확인'} · 갱신 일정·상태</summary><BoardFreshness cadence="매일 아침·낮·저녁 세 번" rounds={[{hour:4,minute:23,label:'아침'},{hour:10,minute:23,label:'오후'},{hour:16,minute:23,label:'저녁'}]} lastBuiltAt={latestBuiltAt} /></details>
        {error && <p className="lw-note lw-note-error">{error}</p>}{!error && !data && <><p className="lw-note">불러오는 중…</p><div className="lw-skel" aria-hidden="true"><i /><i /><i /></div></>}
        {latestBuiltAt && !isToday && <p className="lw-note">최근 공개 회차는 {kst(latestBuiltAt)}입니다. 작성 전 일정과 조건을 다시 확인하세요.</p>}
        {rounds.length > 0 && <div className="tb-rounds" aria-label="회차 선택">
            <button type="button" aria-pressed={activeSlot === 'latest'} className={`tb-round${activeSlot === 'latest' ? ' is-active' : ''}`} onClick={() => showRound('latest')}>
                <strong>{isToday ? '오늘 전체' : `${latestLabel} 전체`}</strong><span>{latest.length}건 · {latestRounds.length}회차</span>
            </button>
            {(['아침','오후','저녁'] as const).map(name => {
                const round = latestRounds.find(item => item.slot === name);
                return <button type="button" key={name} disabled={!round} aria-pressed={activeSlot === name} className={`tb-round${activeSlot === name ? ' is-active' : ''}`} onClick={() => showRound(name)}>
                    <strong>{name}</strong><span>{round ? `${round.items.length}건 · ${Number.isFinite(Date.parse(round.builtAt)) ? new Date(round.builtAt).toLocaleTimeString('ko-KR', { timeZone:'Asia/Seoul', hour:'2-digit', minute:'2-digit', hour12:false }) : '시간 확인'}` : isToday ? `${SLOT_TIME[name]} 예정` : '미공개'}</span>
                </button>;
            })}
            <button type="button" aria-pressed={activeSlot === 'shelf'} className={`tb-round${activeSlot === 'shelf' ? ' is-active' : ''}`} onClick={() => showRound('shelf')}>
                <strong>전체 누적</strong><span>{shelf.length}건 · {dayCount ? `${dayCount}일치` : '날짜 확인 필요'}</span>
            </button>
        </div>}
        {data && <>
            <div className="tb-preference">
                <label>먼저 볼 분야 <select aria-label="먼저 볼 분야" value={activePreference} onChange={event => { choosePreference(event.target.value); setShown(PAGE_SIZE); }}>
                    <option value={ORIGINAL_ORDER}>전체 분야</option>
                    <option value={FINANCIAL_FIRST}>지원금·비즈니스·경제 우선</option>
                    {fields.slice(1).map(name => <option key={name} value={name}>{name}</option>)}
                </select></label>
                <label className="tb-status">검토 상태 <select aria-label="검토 상태" value={status} onChange={event => { setStatus(event.target.value); showField('전체'); }}>
                    <option value="all">전체 {items.length}건</option>
                    <option value="supported">근거 검토 완료 {supported}건</option>
                    <option value="needs_research">추가 확인 필요 {items.length - supported}건</option>
                </select></label>
                {unlocked && <button type="button" className="tb-shuffle" onClick={() => { reshuffle(); setShown(PAGE_SIZE); }}>순서 섞기</button>}
            </div>
            <p className="tb-ranking-note">근거 검토 완료 글감을 먼저 보여드립니다. 최근 원문과 독자의 선택, 검색 수요와 제목 겹침을 함께 봅니다. 상위노출 가능성이나 홈판 노출을 보장하지 않습니다. {unlocked ? '조건이 같은 글감은 매시 정각에 섞입니다.' : '무료 미리보기는 같은 글감 3건까지 제공됩니다.'}</p>
            <button type="button" className="tb-mobile-filter" aria-expanded={showFields} aria-controls={fieldId} onClick={() => setShowFields(value => !value)}>
                <span>{activeField} · {filtered.length}건</span>{showFields ? '분야 접기' : '분야 선택'}
            </button>
            <div id={fieldId} className={'tb-fields' + (showFields ? ' is-expanded' : '')} aria-label="분야 선택">
                <strong>{filtered.length} / {items.length}개</strong>
                {fields.map(name => <button type="button" key={name} aria-pressed={activeField === name} className={`tb-field${activeField === name ? ' is-active' : ''}`} onClick={() => showField(name)}>
                    {name}<b>{name === '전체' ? matching.length : matching.filter(({ brief }) => brief.field === name).length}</b>
                </button>)}
            </div>
        </>}
        {isToday && activeSlot !== 'shelf' && <ReaderQuestions title={leadingStatus==='supported' ? '오늘 먼저 볼 질문' : '먼저 확인할 질문 · 원문 조사용'} questions={questions}/>}
        <Reveal stagger key={`${activeSlot}|${status}|${activeField}|${activePreference}`} className="tb-list">
            {visible.map(({ brief, key, day }, index) => <BriefCard key={key} cardId={targetId(index)} day={day} brief={brief} onAnalyze={onAnalyze} enrich={enrichOf(brief)} />)}
        </Reveal>
        {remaining > 0 && <button type="button" className="lw-picks-btn tb-more" onClick={() => setShown(value => value + PAGE_SIZE)}>더 보기 · 남은 {remaining}개</button>}
        {data && !error && !filtered.length && <p className="tb-empty">{items.length ? '선택한 분야와 검토 상태에 맞는 글감이 없습니다.' : '이 회차에 공개된 글감이 없습니다.'}</p>}
        {data && !unlocked && filtered.length > visible.length && <>
            {!visible.length && <p className="tb-empty">이 조건에는 무료 미리보기 글감이 없습니다. 다른 조건을 선택하거나 로그인하세요.</p>}
            <LicenseGate onUnlock={() => setUnlocked(isUnlocked())} remaining={filtered.length - visible.length} freeRows={sample.size} boardLabel="오늘의 뉴스 글감" />
        </>}
    </section>;
}

export default function TopicBriefsBoard({ onAnalyze }: { onAnalyze?: (keyword: string) => void }) {
    const [data, setData] = useState<TopicBriefs | null>(null);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [attempt, setAttempt] = useState(0);
    const [loading, setLoading] = useState(true);
    const [enrich, setEnrich] = useState<Map<string, KeywordEnrich>>(() => new Map());
    useEffect(() => { let alive = true; void loadKeywordEnrich().then(map => { if (alive) setEnrich(map); }); return () => { alive = false; }; }, [attempt]);
    useEffect(() => {
        let alive = true;
        setLoading(true); setError('');
        loadSavedBoard('topic-briefs').then(result => {
            if (!alive) return;
            if (result.board) setData(result.board as TopicBriefs);
            else { setData(null); setError('네트워크 연결을 확인한 뒤 ‘다시 확인’을 눌러 주세요. LEWORD 앱에 저장한 글감도 불러올 수 있습니다.'); }
            setNotice(boardSourceNote(result)); setLoading(false);
        }).catch(() => { if (alive) {setError('글감을 불러오는 중 연결이 끊겼습니다. ‘다시 확인’을 눌러 주세요.');setLoading(false);} });
        return () => { alive = false; };
    }, [attempt]);
    return <TopicBriefsContent data={data} error={error} onAnalyze={onAnalyze} enrich={enrich} sourceNotice={<><span>{loading ? '사이트와 앱 저장 결과를 확인하고 있습니다…' : notice}</span><button type="button" className="lw-picks-btn" disabled={loading} onClick={() => setAttempt(value => value + 1)}>다시 확인</button></>} />;
}


