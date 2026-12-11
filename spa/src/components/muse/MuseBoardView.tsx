import type { MuseBoard, MuseCode } from '../../lib/museModel.mjs';
import { MUSE_JOIN_URL } from '../../lib/museModel.mjs';
import MuseCodeCard from './MuseCodeCard';
import MuseOwnCode from './MuseOwnCode';
import { disabledStyle, museColor as c, museStyles as s } from './museStyles';

export type MuseBoardViewProps = {
  member: boolean; nickname: string; board: MuseBoard; loading: boolean; ready: boolean; error: string; notice: string; busy: string;
  onReload: () => void; onShuffle: () => void; onSave: (code: string, status: 'active' | 'paused') => void;
  onDelete: () => void; onUse: (item: MuseCode, used: boolean) => void; onCopy: (code: string) => void;
};

export default function MuseBoardView(props: MuseBoardViewProps) {
  const { board, member, loading, ready, error, notice, busy, onReload, onShuffle, onUse, onCopy } = props;
  const unavailable = loading || Boolean(busy);
  return (
    <section style={{ position: 'relative', color: c.ink, padding: 'clamp(112px, 12vw, 144px) 20px 88px', minHeight: '85vh' }} aria-labelledby="muse-page-title">
      <div style={{ maxWidth: 1120, margin: '0 auto', display: 'grid', gap: 30 }}>
        <header style={{ display: 'grid', gap: 16 }}>
          <span style={{ fontSize: 13, letterSpacing: 1.2, fontWeight: 700, color: c.gold }}>LEADERS PRO · 회원 코드 나눔</span>
          <h1 id="muse-page-title" style={{ margin: 0, fontSize: 'clamp(32px, 5vw, 48px)', fontWeight: 800, lineHeight: 1.2, letterSpacing: '-1.5px', color: c.ink }}>뮤즈AI 토큰</h1>
          <p style={{ ...s.muted, fontSize: 17, maxWidth: 720 }}>내 추천코드를 나누고, 필요한 코드를 찾아보세요.<br />사용한 코드는 아래에 초록색으로 모아둘 수 있어요.</p>
        </header>
        <section aria-label="추천코드 이용 순서" style={{ ...s.panel, display: 'grid', gap: 16 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: 20 }}>
            {['마음에 드는 코드 복사', 'Muse 설정에서 초대코드 입력', '돌아와서 사용 완료 표시'].map((text, index) => (
              <div key={text} style={{ ...s.row, flexWrap: 'nowrap', alignItems: 'flex-start' }}>
                <span style={{ background: c.goldSoft, color: c.gold, borderRadius: 50, minWidth: 28, height: 28, display: 'grid', placeItems: 'center', fontSize: 13, fontWeight: 700 }}>{index + 1}</span>
                <span style={{ fontSize: 15, paddingTop: 3, lineHeight: 1.5 }}>{text}</span>
              </div>
            ))}
          </div>
          <p style={{ ...s.muted, fontSize: 13 }}>입력 가능 시간·초대 한도·실제 혜택은 Muse 계정 화면에서 확인해 주세요. 이곳의 사용 표시는 내가 남기는 기록이며 토큰 지급 확인이 아닙니다. <a href={MUSE_JOIN_URL} target="_blank" rel="noopener noreferrer" style={{ color: c.green, fontWeight: 600 }}>Muse 바로가기 ↗</a></p>
        </section>
        <MuseOwnCode member={member} nickname={props.nickname} ownCode={board.ownCode} busy={busy} ready={ready} onSave={props.onSave} onDelete={props.onDelete} />
        {error && <div role="alert" style={{ ...s.panel, borderColor: '#e7bdb4', background: '#fff7f4', ...s.row, justifyContent: 'space-between' }}><span style={{ fontSize: 14, color: '#963827' }}>{error}</span><button type="button" style={{ ...s.button, ...disabledStyle(unavailable) }} disabled={unavailable} onClick={onReload}>다시 불러오기</button></div>}
        <div role="status" aria-live="polite" style={{ minHeight: 22, color: c.green, fontSize: 14 }}>{notice || (busy ? '변경 사항을 저장하고 있어요…' : '')}</div>
        <section aria-labelledby="muse-shared-title" style={{ display: 'grid', gap: 18 }}>
          <div style={{ ...s.row, justifyContent: 'space-between' }}>
            <div style={{ display: 'grid', gap: 6 }}><h2 id="muse-shared-title" style={s.h2}>회원 추천코드 <span style={{ color: c.gold, fontSize: 19 }}>{ready ? board.items.length : ''}</span></h2><p style={s.muted}>무작위 순서로 보여드려요. 복사만 하면 사용 기록으로 이동하지 않아요.</p></div>
            <div style={s.row}><button type="button" disabled={unavailable} style={{ ...s.button, ...disabledStyle(unavailable) }} onClick={onReload}>새로고침</button><button type="button" disabled={unavailable || board.items.length < 2} style={{ ...s.button, ...disabledStyle(unavailable || board.items.length < 2) }} onClick={onShuffle}>순서 섞기</button></div>
          </div>
          {loading && <p role="status" style={s.muted}>추천코드를 불러오는 중…</p>}
          {ready && board.items.length === 0 && !error && <div style={{ ...s.panel, textAlign: 'center', padding: '38px 20px', display: 'grid', gap: 8 }}><strong style={{ fontSize: 18 }}>{board.usedCodes.length || board.ownCode ? '새로 사용할 공유 코드가 없어요' : '아직 공유된 코드가 없어요'}</strong><p style={s.muted}>{board.usedCodes.length || board.ownCode ? '내 코드와 사용한 코드는 각각의 영역에서 확인할 수 있어요.' : '첫 추천코드를 등록하고 회원들과 함께 나눠보세요.'}</p></div>}
          <div style={s.grid}>{board.items.map(item => <MuseCodeCard key={item.id} item={item} member={member} busy={busy} onCopy={onCopy} onUse={onUse} />)}</div>
        </section>
        {member && <section aria-labelledby="muse-used-title" style={{ display: 'grid', gap: 18, paddingTop: 28, borderTop: `1px solid ${c.line}` }}>
          <div style={{ display: 'grid', gap: 6 }}><h2 id="muse-used-title" style={{ ...s.h2, color: c.green }}>✓ 내가 사용한 코드 <span style={{ fontSize: 19 }}>{board.usedCodes.length}</span></h2><p style={s.muted}>나에게만 보이는 사용 기록이에요. 잘못 표시했다면 취소할 수 있어요.</p></div>
          {ready && board.usedCodes.length === 0 && <p style={{ ...s.panel, background: c.greenSoft, color: c.green, fontSize: 14, margin: 0 }}>아직 사용 완료로 표시한 코드가 없어요.</p>}
          <div style={s.grid}>{board.usedCodes.map(item => <MuseCodeCard key={item.id} item={item} member={member} used busy={busy} onCopy={onCopy} onUse={onUse} />)}</div>
        </section>}
      </div>
    </section>
  );
}
