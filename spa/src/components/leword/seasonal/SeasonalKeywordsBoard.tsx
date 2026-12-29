import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { filterSeasonalTopics, isPlanningPriority, koreaMonth, loadSeasonalBoard, nextMonth, paginateTopics, timingNotice, type SeasonalBoard, type SeasonalTopic } from './seasonalModel.mjs';
// 검색어 덧붙이기(2026-10-20 사장님 "시즌키워드도 마찬가지") — 그래프 · 검색량 · 문서수 · 지식인 · 해결할 문제 · 행동 제목 · 벤치마킹, 섞기
import { enrichKey, loadKeywordEnrich, seasonalOrderTier, type KeywordEnrich } from '../../../lib/keywordEnrich.mjs';
import { countedOn } from '../../../lib/homeKeywordBriefing';
import { shuffleWithinTiers } from '../../../lib/hourlyShuffle.mjs';
import { useShuffleSeed } from '../../../lib/useShuffleSeed';
import KeywordAids from '../shared/KeywordAids';
import CountUp from '../../motion/CountUp';
import Reveal from '../../motion/Reveal';

// Light pass (2026-11 step 2): every colour is a --lw-* variable from lewordTheme.ts.
const colors = { ink: 'var(--lw-text)', muted: 'var(--lw-text-secondary)', faint: 'var(--lw-text-muted)', line: 'var(--lw-line)', raised: 'var(--lw-raised)', gold: 'var(--lw-accent-ink)', good: 'var(--lw-positive)' };
const button: CSSProperties = { border: `1px solid ${colors.line}`, borderRadius: 10, padding: '8px 16px', background: 'var(--lw-surface)', color: colors.ink, cursor: 'pointer', font: 'inherit', fontSize: 15, fontWeight: 500, minHeight: 44 };
const input: CSSProperties = { ...button, fontWeight: 400, minWidth: 0, maxWidth: '100%' };
const badge: CSSProperties = { padding: '4px 8px', borderRadius: 6, background: colors.raised, color: colors.ink, fontSize: 13, fontWeight: 600 };
const monthLabel = (value: string) => new Date(value).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'numeric', day: 'numeric' });

function TopicCard({ topic, currentMonth, onAnalyze, enrich }: { topic: SeasonalTopic; currentMonth: number; onAnalyze: (keyword: string) => void; enrich?: KeywordEnrich }) {
  const [copyStatus, setCopyStatus] = useState('');
  const priority = isPlanningPriority(topic, currentMonth);
  const copy = async () => {
    try { await navigator.clipboard.writeText(topic.keyword); setCopyStatus('키워드를 복사했습니다.'); }
    catch { setCopyStatus('복사하지 못했습니다. 키워드를 선택해 직접 복사해 주세요.'); }
  };
  return <article style={{ minWidth: 0, padding: 20, border: `1px solid ${colors.line}`, boxShadow: priority ? 'inset 3px 0 var(--lw-accent)' : 'none', borderRadius: 14, background: 'var(--lw-surface)', display: 'flex', flexDirection: 'column', gap: 16 }}>
    <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
      <span style={badge}>{topic.month}월 기획</span><span style={{ color: colors.muted, fontSize: 13 }}>{topic.category}</span>
      {priority && <span style={{ color: colors.gold, fontSize: 13, fontWeight: 600 }}>★ {topic.month === currentMonth ? '이번 달 확인' : '다음 달 준비'}</span>}
    </div>
    <div><h3 style={{ margin: '0 0 8px', fontSize: 22, fontWeight: 600, lineHeight: 1.4, color: colors.ink, overflowWrap: 'anywhere' }}>{topic.keyword}</h3>
      <p style={{ margin: 0, color: colors.muted, lineHeight: 1.65, fontSize: 13 }}><span style={{ color: colors.ink, fontWeight: 600 }}>준비 시점</span> · {topic.prep}</p></div>
    <div style={{ borderLeft: '2px solid var(--lw-line-strong)', padding: '4px 0 4px 12px' }}>
      <strong style={{ color: colors.muted, fontSize: 13, fontWeight: 600 }}>이렇게 쓰세요</strong><p style={{ margin: '8px 0 0', lineHeight: 1.7, fontSize: 15, color: colors.ink }}>{topic.angle}</p>
    </div>
    <p style={{ margin: 0, color: colors.muted, fontSize: 13, lineHeight: 1.65 }}><strong style={{ color: colors.gold, fontWeight: 600 }}>{topic.type}</strong> · {timingNotice(topic.type)}</p>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, fontSize: 13, color: colors.muted, fontVariantNumeric: 'tabular-nums' }}>
      {([['월 검색량', enrich?.measure?.searchVolume], ['블로그 문서량', enrich?.measure?.documentCount]] as const).map(([label, value]) => <span key={label} style={{ padding: '4px 8px', borderRadius: 6, background: colors.raised }}>{label} <strong style={{ fontWeight: value == null ? 400 : 600, color: value == null ? colors.faint : colors.ink }}>{value == null ? '미측정' : value.toLocaleString('ko-KR')}</strong></span>)}
      {enrich?.measure?.docsAt && <span style={{ padding: '4px 0' }}>문서량은 {countedOn(enrich.measure)}</span>}
    </div>
    <KeywordAids query={topic.keyword} enrich={enrich} />
    <details style={{ background: colors.raised, border: `1px solid ${colors.line}`, borderRadius: 10, padding: '0 12px' }}>
      <summary style={{ cursor: 'pointer', color: colors.ink, fontSize: 13, lineHeight: 1.6, padding: '12px 0' }}>실제 자동완성 표현 {topic.suggestions.length}개 보기</summary>
      {topic.suggestions.length > 0 ? <>
        <p style={{ color: colors.muted, fontSize: 13, lineHeight: 1.6 }}>검색 표현 수이며 검색량이 아닙니다. 표현을 누르면 키워드 분석으로 이동합니다.</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, paddingBottom: 12 }}>{topic.suggestions.map(word => <button key={word} type="button" onClick={() => onAnalyze(word)} style={{ ...button, padding: '8px 12px', fontSize: 13, fontWeight: 400, textAlign: 'left', overflowWrap: 'anywhere', maxWidth: '100%' }} aria-label={`${word} 분석`}>{word} ↗</button>)}</div>
      </> : <p style={{ color: colors.muted, fontSize: 13, lineHeight: 1.6 }}>수집된 자동완성 표현이 없습니다. 주제의 검색 수요는 분석에서 별도로 확인하세요.</p>}
      {topic.observedAt && <p style={{ color: colors.faint, fontSize: 13, margin: '0 0 12px' }}>네이버 자동완성 수집 · {monthLabel(topic.observedAt)}</p>}
    </details>
    <div style={{ marginTop: 'auto', paddingTop: 4 }}>
      <a href={topic.sourceUrl} target="_blank" rel="noopener noreferrer" style={{ color: colors.gold, fontSize: 13, textDecoration: 'underline', textUnderlineOffset: 3, overflowWrap: 'anywhere' }}>{topic.sourceTitle}에서 확인 ↗</a>
      <div style={{ marginTop: 4, color: colors.faint, fontSize: 13 }}>{topic.sourceStatus}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 16 }}>
        <button type="button" onClick={() => onAnalyze(topic.keyword)} style={{ ...button, color: 'var(--lw-on-btn)', background: 'var(--lw-btn)', borderColor: 'var(--lw-btn)', fontWeight: 600, flex: '1 1 auto' }} aria-label={`${topic.keyword} 검색량·경쟁 분석`}>검색량·경쟁 분석 ↗</button>
        <button type="button" onClick={() => void copy()} style={button} aria-label={`${topic.keyword} 복사`}>키워드 복사</button>
      </div>
      {copyStatus && <p role="status" style={{ color: colors.good, fontSize: 13, margin: '8px 0 0' }}>{copyStatus}</p>}
    </div>
  </article>;
}

export default function SeasonalKeywordsBoard({ onAnalyze }: { onAnalyze: (keyword: string) => void }) {
  const currentMonth = koreaMonth();
  const [month, setMonth] = useState<number | 'all'>(currentMonth);
  const [category, setCategory] = useState('all');
  const [query, setQuery] = useState('');
  const [moneyOnly, setMoneyOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [board, setBoard] = useState<SeasonalBoard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [enrich, setEnrich] = useState<Map<string, KeywordEnrich>>(() => new Map());
  const [seed, reshuffle] = useShuffleSeed();
  useEffect(() => { let alive = true; void loadKeywordEnrich().then(map => { if (alive) setEnrich(map); }); return () => { alive = false; }; }, [attempt]);
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const timeout = window.setTimeout(() => controller.abort(), 20000);
    setLoading(true); setError('');
    void loadSeasonalBoard(controller.signal).then(value => { if (active) setBoard(value); }).catch(() => {
      if (active) setError('시즌 자료를 불러오지 못했습니다. 연결을 확인한 뒤 다시 시도해 주세요.');
    }).finally(() => { window.clearTimeout(timeout); if (active) setLoading(false); });
    return () => { active = false; window.clearTimeout(timeout); controller.abort(); };
  }, [attempt]);
  const topics = board?.topics ?? [];
  const categories = useMemo(() => Array.from(new Set(topics.map(t => t.category))).sort((a, b) => a.localeCompare(b, 'ko')), [topics]);
  // 지금 뜨는 소재 → 이번 달 · 다음 달 → 나머지 묶음은 지키고, 묶음 안은 매시 정각(또는 [순서 섞기])마다 섞는다.
  const filtered = useMemo(() => shuffleWithinTiers(filterSeasonalTopics(topics, { month, category, query, moneyOnly }), (t: SeasonalTopic) => seasonalOrderTier(enrich.get(enrichKey(t.keyword)), isPlanningPriority(t, currentMonth)), seed), [topics, month, category, query, moneyOnly, enrich, currentMonth, seed]);
  const visible = paginateTopics(filtered, page);
  const chooseMonth = (value: number | 'all') => { setMonth(value); setPage(1); };
  const clearFilters = () => { setMonth('all'); setCategory('all'); setQuery(''); setMoneyOnly(false); setPage(1); };
  const monthButton = (value: number | 'all', label: string) => <button key={label} type="button" aria-pressed={month === value} onClick={() => chooseMonth(value)} style={{ ...button, background: month === value ? 'var(--lw-accent-soft)' : 'var(--lw-surface)', color: month === value ? colors.ink : colors.muted, borderColor: month === value ? 'var(--lw-accent)' : colors.line }}>{label}</button>;

  return <section aria-label="시즌별 키워드 모음" style={{ color: colors.ink, minWidth: 0 }}>
    <header style={{ padding: '24px clamp(16px, 3vw, 28px)', borderRadius: 18, border: `1px solid ${colors.line}`, background: 'var(--lw-surface)', boxShadow: 'var(--lw-shadow-sm)', marginBottom: 20 }}>
      <div style={{ color: colors.faint, fontSize: 13, fontWeight: 500 }}>SEASONAL KEYWORDS · 1—12월</div>
      <h2 style={{ fontSize: 'clamp(22px, 4vw, 30px)', fontWeight: 700, margin: '8px 0 12px', lineHeight: 1.25, color: colors.ink }}>돌아오는 계절, <span style={{ color: colors.gold }}>미리 쓰는 기회.</span></h2>
      <p style={{ color: colors.muted, fontSize: 15, margin: 0, lineHeight: 1.75 }}>세금·지원금부터 생활·여행까지. 시기에 맞는 주제를 고르고, 검색 수요를 확인한 뒤 글로 연결하세요.</p>
      {board && <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px 24px', marginTop: 20, color: colors.muted, fontSize: 13 }}>
        <span><strong style={{ fontSize: 22, fontWeight: 600, color: colors.ink }}><CountUp value={board.stats.topics} /></strong> 월별 기획 주제</span>
        <span><strong style={{ fontSize: 22, fontWeight: 600, color: colors.ink }}><CountUp value={board.stats.moneyTopics} /></strong> 세금·지원금·노무 주제</span>
        <span><strong style={{ fontSize: 22, fontWeight: 600, color: colors.ink }}><CountUp value={board.stats.autocompleteUnique} /></strong> 수집된 자동완성 표현</span>
      </div>}
    </header>
    {loading ? <div role="status" style={{ color: colors.muted, fontSize: 15 }}>월별 시즌 자료를 불러오는 중입니다…<div className="lw-skel" aria-hidden="true"><i /><i /><i /></div></div> : error ? <div role="alert" style={{ padding: 24, border: `1px solid ${colors.line}`, borderRadius: 14, background: 'var(--lw-surface)' }}><p>{error}</p><button type="button" style={button} onClick={() => setAttempt(v => v + 1)}>다시 불러오기</button></div> : board && <>
      <div style={{ border: `1px solid ${colors.line}`, background: 'var(--lw-surface)', borderRadius: 14, padding: 16, marginBottom: 20 }}>
        <div aria-label="빠른 월 선택" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>{monthButton(currentMonth, `이번 달 · ${currentMonth}월`)}{monthButton(nextMonth(currentMonth), `다음 달 · ${nextMonth(currentMonth)}월`)}{monthButton('all', '연간 전체')}</div>
        <div aria-label="월별 선택" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>{Array.from({ length: 12 }, (_, i) => monthButton(i + 1, `${i + 1}월`))}</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'end', marginTop: 16 }}>
          <label style={{ display: 'grid', gap: 8, color: colors.muted, fontSize: 13, flex: '1 1 160px', minWidth: 0 }}>분야 선택<select value={category} onChange={e => { setCategory(e.target.value); setPage(1); }} style={{ ...input, colorScheme: 'light' }}><option value="all">모든 분야</option>{categories.map(value => <option key={value} value={value}>{value}</option>)}</select></label>
          <label style={{ display: 'grid', gap: 8, color: colors.muted, fontSize: 13, flex: '3 1 230px', minWidth: 0 }}>키워드 검색<input type="search" value={query} onChange={e => { setQuery(e.target.value); setPage(1); }} placeholder="주제·자동완성·글 방향에서 찾기" style={input} /></label>
          <label style={{ fontSize: 15, color: colors.ink, cursor: 'pointer', minHeight: 44, display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={moneyOnly} onChange={e => { setMoneyOnly(e.target.checked); setPage(1); }} style={{ accentColor: 'var(--lw-accent)', width: 18, height: 18 }} />세금·지원금·노무만</label>
        </div>
      </div>
      <p style={{ color: colors.muted, fontSize: 13, lineHeight: 1.8, margin: '0 0 16px' }}><span style={{ color: colors.gold }}>★ 이번 달·다음 달 우선 기획 후보</span> · 수익 등급이 아닙니다.<br />월은 기획 시기이며 검색량 최고점이 아닙니다. 검색량·문서량·검색 추이는 하루 세 번 실측해 붙입니다(아직 안 잰 주제는 미측정).<br />지금 검색 관심이 오르는(새로 뜬 · 오르는 · 곧 시즌) 주제가 먼저, 그다음 이번 달·다음 달 주제입니다. 같은 묶음 안은 매시 정각 새로 섞입니다.</p>
      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 12, justifyContent: 'space-between', marginBottom: 16 }}>
        <h3 style={{ margin: 0, fontSize: 17, fontWeight: 600, color: colors.ink }}>{month === 'all' ? '연간 전체' : `${month}월 기획`} <span style={{ color: colors.gold, fontVariantNumeric: 'tabular-nums' }}>{filtered.length}개</span> <button type="button" onClick={() => { reshuffle(); setPage(1); }} style={{ ...button, padding: '0 12px', fontSize: 13, marginLeft: 8 }}>순서 섞기</button></h3>
        <span style={{ fontSize: 13, color: colors.faint }}>자료 검토 {monthLabel(board.updatedAt)} · 월이 다르면 같은 주제가 반복될 수 있습니다.</span>
      </div>
      {visible.items.length ? <Reveal stagger key={`${month}|${category}|${moneyOnly}|${visible.page}|${seed}`} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 380px), 1fr))', gap: 16 }}>{visible.items.map(topic => <TopicCard key={topic.id} topic={topic} currentMonth={currentMonth} onAnalyze={onAnalyze} enrich={enrich.get(enrichKey(topic.keyword))} />)}</Reveal> : <div style={{ padding: 32, textAlign: 'center', border: '1px dashed var(--lw-line-strong)', borderRadius: 14 }}><h3 style={{ color: colors.ink, fontWeight: 600 }}>조건에 맞는 시즌 주제가 없습니다.</h3><p style={{ color: colors.muted, fontSize: 15 }}>다른 달이나 분야를 선택하거나 검색어를 줄여 보세요.</p><button type="button" style={button} onClick={clearFilters}>전체 주제 보기</button></div>}
      {visible.pages > 1 && <nav aria-label="시즌 키워드 페이지" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', gap: 16, marginTop: 24 }}>
        <button type="button" disabled={visible.page === 1} onClick={() => setPage(visible.page - 1)} style={{ ...button, opacity: visible.page === 1 ? 0.4 : 1 }}>← 이전</button>
        <span aria-live="polite" style={{ color: colors.muted, fontSize: 13 }}>{visible.page} / {visible.pages} 페이지 · 24개씩</span>
        <button type="button" disabled={visible.page === visible.pages} onClick={() => setPage(visible.page + 1)} style={{ ...button, opacity: visible.page === visible.pages ? 0.4 : 1 }}>다음 →</button>
      </nav>}
      <details style={{ marginTop: 24, padding: '0 16px', borderRadius: 14, border: `1px solid ${colors.line}`, background: 'var(--lw-surface)', color: colors.muted, fontSize: 13, lineHeight: 1.8 }}>
        <summary style={{ cursor: 'pointer', color: colors.ink, padding: '12px 0' }}>자료 수집·검토 기준 보기</summary>
        <p>기존 {board.audit.originalTopics}개 주제를 검토하고 {board.audit.addedTopics}개를 보강했습니다. 과거 연도·중복·비정상 자동완성 표현 {board.audit.excludedSuggestions}건은 제외했습니다.</p>
        <ul style={{ paddingLeft: 20 }}>{board.audit.notes.map((note, index) => <li key={index}>{note}</li>)}</ul>
        <p style={{ marginBottom: 16 }}>자동완성은 수집 당시 존재한 검색 표현입니다. 수요·반복 시즌성·애드센스 수익을 보장하지 않습니다. 신청·지급·사용 마감은 따로 확인하세요.</p>
      </details>
    </>}
  </section>;
}
