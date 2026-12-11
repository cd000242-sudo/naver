import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { loginPath } from '../../lib/siteAuthModel.mjs';
import { MUSE_PAGE_PATH, normalizeMuseCode, type MuseCode } from '../../lib/museModel.mjs';
import { disabledStyle, museColor as c, museStyles as s } from './museStyles';
import MuseMaskedCode from './MuseMaskedCode';

type Props = { member: boolean; nickname: string; ownCode: MuseCode | null; busy: string; ready: boolean; onSave: (code: string, status: 'active' | 'paused') => Promise<boolean>; onDelete: () => void };

export default function MuseOwnCode({ member, nickname, ownCode, busy, ready, onSave, onDelete }: Props) {
  const [draft, setDraft] = useState('');
  useEffect(() => { if (ownCode) setDraft(''); }, [ownCode?.id]);
  const unavailable = Boolean(busy) || !ready;
  const paused = ownCode?.status === 'paused';
  return (
    <section aria-labelledby="muse-own-title" style={{ ...s.panel, background: c.goldSoft, borderColor: '#eadfb7', display: 'grid', gap: 16 }}>
      <div style={{ ...s.row, justifyContent: 'space-between' }}>
        <h2 id="muse-own-title" style={{ ...s.h2, fontSize: 19 }}>내 추천코드</h2>
        {ownCode && <span style={{ fontSize: 13, color: paused ? c.muted : c.green, fontWeight: 600 }}>{paused ? '공유 일시중지' : '공유 중'}</span>}
      </div>
      {member ? (
        <>
          <p style={s.muted}>{nickname || '회원'}님의 코드 1개를 공유할 수 있어요. Muse ‘초대하기’에서 남은 횟수를 확인하고, 모두 사용했다면 공유를 멈춰 주세요.</p>
          {ownCode ? (
            <div style={{ ...s.row, gap: 18 }}>
              <MuseMaskedCode code={ownCode.code} />
              <div style={s.row}>
                <button type="button" disabled={unavailable} onClick={() => { void onSave(ownCode.code, paused ? 'active' : 'paused'); }} style={{ ...s.button, ...(paused ? s.primary : {}), ...disabledStyle(unavailable) }}>{busy === 'save' ? '저장 중…' : paused ? '다시 공유' : '공유 멈추기'}</button>
                <button type="button" disabled={unavailable} onClick={onDelete} style={{ ...s.button, color: '#a3392d', ...disabledStyle(unavailable) }}>{busy === 'delete' ? '삭제 중…' : '삭제'}</button>
              </div>
            </div>
          ) : (
            <form onSubmit={async event => { event.preventDefault(); if (!unavailable && await onSave(draft, 'active')) setDraft(''); }} style={{ display: 'grid', gap: 10 }}>
              <label htmlFor="muse-own-code" style={{ fontSize: 14, fontWeight: 600 }}>Muse 초대코드 6자리</label>
              <div style={s.row}>
                <input id="muse-own-code" value={draft} onChange={event => setDraft(normalizeMuseCode(event.target.value))} disabled={unavailable} maxLength={6} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="6자리 입력" style={{ width: 180, maxWidth: '100%', minWidth: 0, boxSizing: 'border-box', minHeight: 46, border: `1px solid ${c.line}`, borderRadius: 10, padding: '10px 14px', background: c.white, color: c.ink, fontFamily: 'ui-monospace, monospace', fontSize: 19, fontWeight: 600, letterSpacing: 2, ...disabledStyle(unavailable) }} />
                <button type="submit" disabled={unavailable} style={{ ...s.button, ...s.primary, ...disabledStyle(unavailable) }}>{busy === 'save' ? '등록 중…' : '내 추천코드 등록'}</button>
              </div>
            </form>
          )}
          <p style={{ ...s.muted, fontSize: 13 }}>{ownCode ? '다른 코드로 바꾸려면 삭제 후 다시 등록해 주세요. 내 코드는 회원 목록에서 따로 관리됩니다.' : '코드와 현재 닉네임이 다른 회원에게 공개됩니다. 비밀번호나 인증번호는 입력하지 마세요.'}</p>
        </>
      ) : (
        <div style={{ ...s.row, justifyContent: 'space-between' }}>
          <p style={s.muted}>로그인하면 내 코드를 등록하고, 사용한 코드를 따로 보관할 수 있어요.</p>
          <Link to={loginPath(MUSE_PAGE_PATH)} style={{ ...s.button, ...s.primary }}>로그인하고 코드 공유</Link>
        </div>
      )}
    </section>
  );
}
