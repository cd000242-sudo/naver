import type { CSSProperties } from 'react';
import type { TrialState } from '../../lib/trialApi';
import { trialMetrics, type TrialRankRow } from '../../lib/trialRecommendations.mjs';

type Props = { trial: TrialState; busy: boolean; onRemove: (keyword: string) => void };
type Blog = NonNullable<TrialState['blog']>;
const green = '#08664f';
const ink = '#132e29';
const muted = '#546c66';
const border = '1px solid #dce8e3';
const card: CSSProperties = {
    minWidth: 0, background: '#fff', border, borderRadius: 18, padding: 'clamp(16px, 3vw, 24px)',
};
const heading: CSSProperties = { color: ink, fontSize: 17, lineHeight: 1.45, letterSpacing: '-.04em', margin: 0, fontWeight: 750 };
const hint: CSSProperties = { margin: '6px 0 0', fontSize: 13, lineHeight: 1.6, color: muted };
const inline: CSSProperties = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px 12px' };
const rowStyle: CSSProperties = { ...inline, padding: '14px 0', borderTop: border };
const link: CSSProperties = { color: green, fontSize: 13, fontWeight: 650, textUnderlineOffset: 3 };
const count = (n: number) => n.toLocaleString('ko-KR');
const kst = (t: number) => t > 0 && Number.isFinite(t) ? new Date(t + 9 * 3600000).toISOString().slice(0, 10) : '';
const shortDay = (day: string) => day.slice(5).replace('-', '.');
const validDate = (day: string) => /^\d{4}-\d\d-\d\d$/.test(day) && kst(Date.parse(day)) === day;

// Only the bound blog's post permalink is clickable. Drop unrelated query strings.
function permalink(id: string, value?: string) {
    if (!value || !/^[a-z0-9_-]+$/i.test(id)) return null;
    try {
        const u = new URL(value);
        if (!['https://blog.naver.com', 'https://m.blog.naver.com'].includes(u.origin) || u.username || u.password) return null;
        const path = u.pathname.match(/^\/([a-z0-9_-]+)\/(\d+)\/?$/i);
        const owner = path?.[1] ?? u.searchParams.get('blogId');
        const post = path?.[2] ?? (u.pathname === '/PostView.naver' ? u.searchParams.get('logNo') : null);
        if (owner?.toLowerCase() !== id.toLowerCase() || !post || !/^\d+$/.test(post)) return null;
        return u.origin + '/' + owner + '/' + post;
    } catch { return null; }
}

function move(row: TrialRankRow) {
    if (row.delta === null) return row.rank === null ? '' : '첫 순위 기록';
    const change = row.delta === 0 ? '변동 없음' : Math.abs(row.delta) + (row.delta > 0 ? '계단 상승' : '계단 하락');
    return '이전 ' + row.previousRank + '위 · ' + change;
}

function Rankings({ trial, busy, onRemove }: Props) {
    // A failed refresh must not count the previous reading as a current rank.
    const tracked = trial.tracked.map(entry => entry.available ? entry : { ...entry, rank: undefined });
    const stats = trialMetrics({ tracked });
    const known = stats.rows.filter(row => row.status !== 'unknown').length;
    const comparable = stats.rows.filter(row => row.delta !== null).length;
    const summary = [
        ['추적 키워드', count(stats.trackedCount) + '개'],
        ['10위 이내', known ? count(stats.top10Count) + '개' : '—'],
        ['순위 상승', comparable ? count(stats.risingCount) + '개' : '—'],
    ];
    return (
        <section style={card} aria-label="키워드별 검색 순위">
            <h3 style={heading}>내 글 검색 순위</h3>
            {!stats.trackedCount ? <p style={hint}>키워드를 등록하면 내 글의 검색 순위와 지난 확인 이후의 변화를 볼 수 있어요.</p> : <>
                <dl style={{ display: 'grid', gridTemplateColumns: 'repeat(3,minmax(0,1fr))', padding: '16px 4px', borderRadius: 12, background: '#eef8f3', margin: '14px 0 0' }}>
                    {summary.map(([label, value], i) => (
                        <div key={label} style={{ textAlign: 'center', borderLeft: i ? border : undefined }}>
                            <dt style={{ color: muted, fontSize: 12, fontWeight: 600 }}>{label}</dt>
                            <dd style={{ margin: '4px 0 0', fontWeight: 750, color: i ? green : ink, fontSize: 'clamp(19px, 4vw, 25px)' }}>{value}</dd>
                        </div>
                    ))}
                </dl>
                <p style={{ ...hint, margin: '10px 0 14px' }}>순위 확인 {known}개 · 이전 순위와 비교 가능한 키워드 {comparable}개</p>
                {stats.rows.map(row => {
                    const entry = tracked.find(item => item.keyword.normalize('NFKC').replace(/\s+/g, ' ').trim() === row.keyword);
                    if (!entry) return null;
                    const href = row.rank && trial.blog ? permalink(trial.blog.id, entry.url) : null;
                    const status = row.rank ? row.rank + '위' : row.status === 'unranked' ? '확인 범위 밖'
                        : !entry.available && (entry.attempted || entry.updated) > 0 ? '확인 실패' : '측정 전';
                    return (
                        <div key={row.keyword} style={rowStyle}>
                            <div style={{ flex: '1 1 150px', minWidth: 0 }}>
                                <strong style={{ fontSize: 15 }}>{row.keyword}</strong>
                                <div style={{ ...inline, ...hint, marginTop: 3 }}>
                                    {entry.updated > 0 && <time dateTime={kst(entry.updated)}>{shortDay(kst(entry.updated))} 확인</time>}
                                    {href && <a href={href} target="_blank" rel="noopener noreferrer" style={link}>노출 글 보기 ↗</a>}
                                </div>
                            </div>
                            <div style={{ flex: '1 1 124px' }}>
                                <strong style={{ color: row.rank ? green : muted, fontSize: row.rank ? 18 : 14 }}>{status}</strong>
                                {row.rank && <div style={{ ...hint, marginTop: 2, color: row.status === 'up' ? green : row.status === 'down' ? '#9a462e' : muted }}>{move(row)}</div>}
                            </div>
                            <button type="button" disabled={busy} aria-label={row.keyword + ' 추적 해제'} onClick={() => onRemove(entry.keyword)}
                                style={{ border, background: '#fff', borderRadius: 9, padding: '8px 11px', color: muted, fontSize: 13, cursor: busy ? 'wait' : 'pointer' }}>
                                추적 해제
                            </button>
                        </div>
                    );
                })}
            </>}
        </section>
    );
}

function Visitors({ blog, today }: { blog: Blog; today: string }) {
    const records = blog.visitorsAvailable ? blog.visitors.filter(({ date, count }) =>
        validDate(date) && date <= today && Number.isSafeInteger(count) && count >= 0) : [];
    const days = [...new Map(records.map(day => [day.date, day])).values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-5);
    const max = Math.max(1, ...days.map(day => day.count));
    return (
        <section style={card}>
            <h3 style={heading}>확인 시점의 누적 방문자</h3>
            {!days.length ? <p style={hint}>블로그에서 공개한 방문자 수를 확인할 수 없어요.</p> : <>
                <p style={hint}>각 날짜에 네이버가 공개한 당일 누적 인원으로, 하루 최종 집계와 다를 수 있어요.</p>
                <div style={{ display: 'grid', gridTemplateColumns: 'auto minmax(0,1fr) auto', gap: '14px 10px', alignItems: 'center', marginTop: 20 }}>
                    {days.map(day => (
                        <div key={day.date} style={{ display: 'contents', fontSize: 13 }}>
                            <time style={{ color: muted }} dateTime={day.date}>{shortDay(day.date)}</time>
                            <div aria-hidden="true" style={{ height: 8, background: '#edf3f0', borderRadius: 8, overflow: 'hidden' }}>
                                <div style={{ width: (100 * day.count / max) + '%', background: day.date === today ? '#63b59d' : green, height: '100%', borderRadius: 8 }} />
                            </div>
                            <strong style={{ textAlign: 'right' }}>{count(day.count)}명{day.date === today && <span style={{ color: muted, fontWeight: 500 }}> · 집계 중</span>}</strong>
                        </div>
                    ))}
                </div>
            </>}
        </section>
    );
}

function Published({ blog, first, last }: { blog: Blog; first: string; last: string }) {
    const available = blog.postsAvailable && !!first && !!last;
    const recent = available ? blog.posts.filter(post => post.title.trim() && validDate(post.date) && post.date > first && post.date <= last)
        .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5) : [];
    return (
        <section style={card}>
            <h3 style={heading}>체험 중 발행한 공개 글</h3>
            {!available ? <p style={hint}>최근 공개 글을 확인할 수 없어요.</p> : <>
                <p style={{ ...hint, marginBottom: 14 }}>발행 시각을 알 수 없어 체험 시작 다음 날부터 최근 5편까지 표시해요.</p>
                {!recent.length && <p style={hint}>아직 이 기간에 확인된 공개 글이 없어요.</p>}
                {recent.map(post => {
                    const href = permalink(blog.id, post.url);
                    return <div key={post.url || post.title} style={{ ...rowStyle, flexWrap: 'nowrap', alignItems: 'baseline', fontSize: 14 }}>
                        <time style={{ color: muted, fontSize: 13, flexShrink: 0 }} dateTime={post.date}>{shortDay(post.date)}</time>
                        {href ? <a style={{ ...link, fontSize: 14 }} href={href} target="_blank" rel="noopener noreferrer">{post.title} ↗</a> : post.title}
                    </div>;
                })}
            </>}
        </section>
    );
}

export default function TrialResults({ trial, busy, onRemove }: Props) {
    const today = kst(trial.now);
    return (
        <div style={{ display: 'grid', gap: 16, minWidth: 0, color: ink, overflowWrap: 'anywhere', fontVariantNumeric: 'tabular-nums' }}>
            <Rankings trial={trial} busy={busy} onRemove={onRemove} />
            {trial.blog && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,310px),1fr))', gap: 16 }}>
                <Visitors blog={trial.blog} today={today} />
                <Published blog={trial.blog} first={kst(trial.begins)} last={kst(Math.min(trial.now, trial.ends || trial.now))} />
            </div>}
        </div>
    );
}
