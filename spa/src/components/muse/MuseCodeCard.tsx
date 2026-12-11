import { Link } from 'react-router-dom';
import { loginPath } from '../../lib/siteAuthModel.mjs';
import { MUSE_JOIN_URL, MUSE_PAGE_PATH, type MuseCode } from '../../lib/museModel.mjs';
import { disabledStyle, museColor as c, museStyles as s } from './museStyles';

type Props = { item: MuseCode; member: boolean; used?: boolean; busy: string; onCopy: (code: string) => void; onUse: (item: MuseCode, used: boolean) => void };

export default function MuseCodeCard({ item, member, used = false, busy, onCopy, onUse }: Props) {
  const pending = busy === item.id;
  const unavailable = Boolean(busy);
  return (
    <article aria-label={`${item.nickname}의 추천코드`} data-muse-code={item.id} style={{ ...s.panel, background: used ? c.greenSoft : c.white, borderColor: used ? '#b9dfc5' : c.line, display: 'grid', gap: 16, alignContent: 'start', minWidth: 0 }}>
      <div style={{ ...s.row, justifyContent: 'space-between', gap: 8 }}>
        <span style={{ fontSize: 14, color: c.muted, overflowWrap: 'anywhere' }}>{item.nickname}</span>
        <span style={{ fontSize: 12, fontWeight: 600, color: used ? c.green : c.gold, padding: '4px 9px', borderRadius: 99, background: used ? '#dff2e5' : c.goldSoft }}>
          {used ? '✓ 내가 사용함' : '공유 중'}
        </span>
      </div>
      <strong style={{ fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace', fontSize: 30, fontWeight: 700, letterSpacing: 3, color: used ? c.green : c.ink }}>{item.code}</strong>
      {used ? (
        <>
          <p style={s.muted}>직접 사용 완료로 표시한 코드입니다.{item.status !== 'active' ? ' · 공유 종료' : ''}</p>
          <button type="button" disabled={unavailable} style={{ ...s.button, justifySelf: 'start', ...disabledStyle(unavailable) }} onClick={() => onUse(item, false)}>{pending ? '저장 중…' : '표시 취소'}</button>
        </>
      ) : (
        <>
          <div style={s.row}>
            <button type="button" style={{ ...s.button, flex: '1 1 auto' }} onClick={() => onCopy(item.code)}>코드 복사</button>
            <a href={MUSE_JOIN_URL} target="_blank" rel="noopener noreferrer" style={{ ...s.button, flex: '1 1 auto' }}>Muse 열기 ↗</a>
          </div>
          {member ? (
            <button type="button" disabled={unavailable} style={{ ...s.button, color: c.green, borderColor: '#b9dfc5', ...disabledStyle(unavailable) }} onClick={() => onUse(item, true)}>{pending ? '저장 중…' : '사용 완료 표시'}</button>
          ) : <Link to={loginPath(MUSE_PAGE_PATH)} style={{ fontSize: 13, color: c.green, textAlign: 'center' }}>로그인하면 사용 기록을 남길 수 있어요</Link>}
        </>
      )}
    </article>
  );
}
