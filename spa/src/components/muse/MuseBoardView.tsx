import { useState } from 'react';
import type { MuseBoard, MuseCode } from '../../lib/museModel.mjs';
import MuseCodeCard from './MuseCodeCard';
import MuseOwnCode from './MuseOwnCode';
import MuseGuide from './MuseGuide';
import { disabledStyle, museColor as c, museStyles as s } from './museStyles';

export type MuseBoardViewProps = {
  member: boolean; nickname: string; board: MuseBoard; loading: boolean; ready: boolean; error: string; notice: string; busy: string;
  onReload: () => void; onShuffle: () => void; onSave: (code: string, status: 'active' | 'paused') => Promise<boolean>;
  onDelete: () => void; onUse: (item: MuseCode, used: boolean) => void; onCopy: (code: string) => void;
};

const PAGE_SIZE = 9;

export default function MuseBoardView(props: MuseBoardViewProps) {
  const { board, member, loading, ready, error, notice, busy, onReload, onShuffle, onUse, onCopy } = props;
  const unavailable = loading || Boolean(busy);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const pinned = board.ownCode ? 1 : 0;
  const total = board.items.length + pinned;
  const shown = Math.min(limit, total);
  // Slice only for display so the minute timer still shuffles every other member's card.
  const visible = board.items.slice(0, shown - pinned);
  const collapse = () => {
    setLimit(PAGE_SIZE);
    const heading = typeof document !== 'undefined' && document.getElementById('muse-shared-title');
    if (heading) {
      heading.focus({ preventScroll: true });
      heading.scrollIntoView({ block: 'start' });
    }
  };
  return (
    <section style={{ position: 'relative', color: c.ink, padding: 'clamp(112px, 12vw, 144px) 20px 88px', minHeight: '85vh' }} aria-labelledby="muse-page-title">
      <div style={{ maxWidth: 1120, margin: '0 auto', display: 'grid', gap: 30 }}>
        <header style={{ display: 'grid', gap: 16 }}>
          <span style={{ fontSize: 13, letterSpacing: 1.2, fontWeight: 700, color: c.gold }}>LEADERS PRO · 회원 코드 나눔</span>
          <h1 id="muse-page-title" style={{ margin: 0, fontSize: 'clamp(32px, 5vw, 48px)', fontWeight: 800, lineHeight: 1.2, letterSpacing: '-1.5px', color: c.ink }}>뮤즈AI 토큰</h1>
          <p style={{ ...s.muted, fontSize: 17, maxWidth: 720 }}>내 추천코드를 나누고, 필요한 코드를 찾아보세요.<br />사용한 코드는 아래에 초록색으로 모아둘 수 있어요.</p>
        </header>
        <MuseGuide />
        <MuseOwnCode member={member} nickname={props.nickname} ownCode={board.ownCode} busy={busy} ready={ready} onSave={props.onSave} onDelete={props.onDelete} />
        {error && <div role="alert" style={{ ...s.panel, borderColor: '#e7bdb4', background: '#fff7f4', ...s.row, justifyContent: 'space-between' }}><span style={{ fontSize: 14, color: '#963827' }}>{error}</span><button type="button" style={{ ...s.button, ...disabledStyle(unavailable) }} disabled={unavailable} onClick={onReload}>다시 불러오기</button></div>}
        <div role="status" aria-live="polite" style={{ minHeight: 22, color: c.green, fontSize: 14 }}>{notice || (busy ? '변경 사항을 저장하고 있어요…' : '')}</div>
        <section aria-labelledby="muse-shared-title" style={{ display: 'grid', gap: 18 }}>
          <div style={{ ...s.row, justifyContent: 'space-between' }}>
            <div style={{ display: 'grid', gap: 6 }}>
              <h2 id="muse-shared-title" tabIndex={-1} style={{ ...s.h2, scrollMarginTop: 100 }}>회원 추천코드 <span style={{ color: c.gold, fontSize: 19 }}>{ready ? total : ''}</span></h2>
              <p style={s.muted}>내 코드는 첫 칸 고정, 다른 코드는 1분마다 자동으로 섞어요. 접힌 코드도 함께 섞여요.</p>
            </div>
            <div style={s.row}><button type="button" disabled={unavailable} style={{ ...s.button, ...disabledStyle(unavailable) }} onClick={onReload}>새로고침</button><button type="button" disabled={unavailable || board.items.length < 2} style={{ ...s.button, ...disabledStyle(unavailable || board.items.length < 2) }} onClick={onShuffle}>순서 섞기</button></div>
          </div>
          {loading && <p role="status" style={s.muted}>추천코드를 불러오는 중…</p>}
          {ready && board.items.length === 0 && !board.ownCode && !error && <div style={{ ...s.panel, textAlign: 'center', padding: '38px 20px', display: 'grid', gap: 8 }}><strong style={{ fontSize: 18 }}>{board.usedCodes.length ? '새로 사용할 공유 코드가 없어요' : '아직 공유된 코드가 없어요'}</strong><p style={s.muted}>{board.usedCodes.length ? '사용한 코드는 아래 내 사용 기록에서 확인할 수 있어요.' : '첫 추천코드를 등록하고 회원들과 함께 나눠보세요.'}</p></div>}
          <div id="muse-shared-grid" data-muse-grid="shared" style={{ ...s.grid, gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))' }}>
            {board.ownCode && <MuseCodeCard key={board.ownCode.id} item={board.ownCode} member={member} busy={busy} onCopy={onCopy} onUse={onUse} />}
            {visible.map(item => <MuseCodeCard key={item.id} item={item} member={member} busy={busy} onCopy={onCopy} onUse={onUse} />)}
          </div>
          {total > PAGE_SIZE && (
            <div style={{ ...s.row, justifyContent: 'center' }}>
              {shown < total && <button type="button" style={{ ...s.button, minWidth: 148, color: c.green }} aria-controls="muse-shared-grid"
                onClick={() => setLimit(previous => previous + PAGE_SIZE)}>{Math.min(PAGE_SIZE, total - shown)}개 더 보기</button>}
              {shown > PAGE_SIZE && <button type="button" style={s.button} aria-controls="muse-shared-grid" onClick={collapse}>접기</button>}
              <span style={{ ...s.muted, fontVariantNumeric: 'tabular-nums' }} aria-live="polite">{shown} / {total}개</span>
            </div>
          )}
          {ready && board.ownCode && board.items.length === 0 && !error && <p style={s.muted}>다른 회원의 코드가 등록되면 내 코드 옆에 표시돼요. 내 코드는 첫 칸에 고정됩니다.</p>}
        </section>
        {member && <section aria-labelledby="muse-used-title" style={{ display: 'grid', gap: 18, paddingTop: 28, borderTop: `1px solid ${c.line}` }}>
          <div style={{ display: 'grid', gap: 6 }}><h2 id="muse-used-title" style={{ ...s.h2, color: c.green }}>✓ 내가 사용한 코드 <span style={{ fontSize: 19 }}>{board.usedCodes.length}</span></h2><p style={s.muted}>복사만 하면 이곳에 표시되지 않아요. 직접 사용 완료로 표시한 코드만 나에게 보이며, 잘못 표시했다면 취소할 수 있어요.</p></div>
          {ready && board.usedCodes.length === 0 && <p style={{ ...s.panel, background: c.greenSoft, color: c.green, fontSize: 14, margin: 0 }}>아직 사용 완료로 표시한 코드가 없어요.</p>}
          <div style={s.grid}>{board.usedCodes.map(item => <MuseCodeCard key={item.id} item={item} member={member} used busy={busy} onCopy={onCopy} onUse={onUse} />)}</div>
        </section>}
      </div>
    </section>
  );
}
