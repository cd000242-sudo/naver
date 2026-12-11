import { MUSE_JOIN_URL } from '../../lib/museModel.mjs';
import { museColor as c, museStyles as s } from './museStyles';

const red = '#d62f32';

function GuideImage({ src, alt }: { src: string; alt: string }) {
  return <a href={src} target="_blank" rel="noopener noreferrer" aria-label={`${alt} · 크게 보기`} style={{ display: 'block', border: `1px solid ${c.line}`, borderRadius: 12, overflow: 'hidden', background: '#fff' }}>
    <img src={src} alt={alt} loading="lazy" style={{ display: 'block', width: '100%', height: 'auto' }} />
  </a>;
}

function InviteLocation() {
  return <div role="img" aria-label="위치 안내도: Muse 화면 우측의 초대하기에서 내 초대코드를 복사합니다." style={{ border: `1px solid ${c.line}`, borderRadius: 14, padding: '20px 16px', background: '#fff', display: 'grid', gap: 20 }}>
    <span style={{ fontSize: 12, color: c.muted }}>버튼 위치 안내도</span>
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
      <strong style={{ fontSize: 20 }}>Muse</strong>
      <span style={{ border: `3px solid ${red}`, borderRadius: '50%', padding: '13px 18px', fontWeight: 700, fontSize: 16, whiteSpace: 'nowrap' }}>초대하기</span>
    </div>
    <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 8, color: red, fontWeight: 600, fontSize: 14 }}>
      <span>가입 후 화면 우측을 확인하세요</span><span aria-hidden="true" style={{ fontSize: 34, lineHeight: 1 }}>↗</span>
    </div>
    <div style={{ padding: 16, borderRadius: 10, background: c.goldSoft, display: 'grid', gap: 6 }}>
      <strong style={{ fontSize: 14 }}>내 초대코드 복사</strong>
      <span style={{ fontSize: 14, color: c.muted }}>복사한 코드를 이 페이지의 ‘내 추천코드’에 붙여넣고 등록하세요.</span>
    </div>
  </div>;
}

export default function MuseGuide() {
  return <section aria-labelledby="muse-guide-title" style={{ ...s.panel, display: 'grid', gap: 20 }}>
    <div style={{ ...s.row, justifyContent: 'space-between' }}>
      <h2 id="muse-guide-title" style={{ ...s.h2, fontSize: 20 }}>초대코드 사용부터 내 코드 공유까지</h2>
      <a href={MUSE_JOIN_URL} target="_blank" rel="noopener noreferrer" style={{ ...s.button, color: c.green }}>Muse 열기 ↗</a>
    </div>
    <aside aria-labelledby="muse-invite-deadline-title" style={{ border: '1px solid #efc5bb', background: '#fff4ed', borderRadius: 12, padding: 18, display: 'grid', gap: 8 }}>
      <h3 id="muse-invite-deadline-title" style={{ margin: 0, fontSize: 16, color: '#89451f' }}>Muse 가입 후 48시간 이내에 입력하세요</h3>
      <p style={{ ...s.muted, color: c.ink }}>다른 회원의 추천코드는 <strong>코드를 입력하는 사람이 Muse에 가입한 시점부터 48시간 이내</strong>에 설정에서 입력해야 합니다. 가입했다면 먼저 코드를 입력해 주세요.</p>
      <p style={{ ...s.muted, fontSize: 13 }}>48시간은 새 가입자의 입력 기한이며, 공유된 코드가 등록 후 48시간 만에 만료된다는 뜻은 아닙니다. 실제 입력 가능 여부는 본인 Muse 설정에서 확인해 주세요. <a href="https://ai-muninn.com/en/blog/meta-muse-taiwan-invite-code-guide#get-an-invite-code-before-you-sign-up-because-the-48-hours-start-when-you-join" target="_blank" rel="noopener noreferrer" style={{ color: c.green }}>앱 화면 안내 보기 ↗</a></p>
    </aside>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: 18 }}>
      <div style={{ display: 'grid', gap: 8, padding: 18, background: c.greenSoft, borderRadius: 12 }}>
        <strong style={{ color: c.green, fontSize: 16 }}>다른 회원 코드 사용하기</strong>
        <p style={{ ...s.muted, color: c.ink }}>아래 카드에서 <strong>코드 복사</strong> → Muse 왼쪽 아래 메뉴 → <strong>설정 → 일반 → 초대코드 입력</strong></p>
        <p style={s.muted}>입력을 마쳤다면 이곳으로 돌아와 ‘사용 완료 표시’를 눌러 주세요.</p>
      </div>
      <div style={{ display: 'grid', gap: 8, padding: 18, background: c.goldSoft, borderRadius: 12 }}>
        <strong style={{ color: '#80631d', fontSize: 16 }}>내 코드 공유하기</strong>
        <p style={{ ...s.muted, color: c.ink }}>Muse 가입 후 우측 <strong>초대하기</strong> → <strong>내 초대코드 복사</strong> → 아래 <strong>내 추천코드</strong>에 붙여넣고 등록</p>
        <p style={s.muted}>내 코드는 관리 영역에 따로 표시됩니다. 사용할 코드는 다른 회원의 카드에서 골라 주세요.</p>
      </div>
    </div>
    <aside aria-labelledby="muse-invite-limit-title" style={{ border: '1px solid #eadfb7', background: '#fffcf2', borderRadius: 12, padding: 18, display: 'grid', gap: 8 }}>
      <h3 id="muse-invite-limit-title" style={{ margin: 0, fontSize: 16 }}>초대 횟수 · 30회 표시 사례 확인</h3>
      <p style={{ ...s.muted, color: c.ink }}>현재 초대 화면에 <strong>30회</strong>로 표시되는 사례가 있어요. 정확한 남은 횟수는 <strong>본인 Muse 우측 ‘초대하기’</strong>에서 확인해 주세요. 한도를 모두 사용했다면 이곳의 ‘공유 멈추기’를 눌러 주세요.</p>
      <p style={{ ...s.muted, fontSize: 13 }}>모든 계정에 30회가 보장되는 것은 아닙니다. 코드 복사와 이곳의 ‘사용 완료’ 표시는 실제 남은 초대 횟수와 달라요. <a href="https://ai-muninn.com/en/blog/meta-muse-taiwan-invite-code-guide" target="_blank" rel="noopener noreferrer" style={{ color: c.green }}>화면 사례 보기 ↗</a> · 2026.12.11 확인</p>
    </aside>
    <details style={{ borderTop: `1px solid ${c.line}`, paddingTop: 16 }}>
      <summary style={{ cursor: 'pointer', color: c.ink, fontWeight: 700, fontSize: 15, minHeight: 44, lineHeight: '44px' }}>빨간 동그라미로 보는 화면 안내</summary>
      <div style={{ display: 'grid', gap: 24, marginTop: 14 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: 24, alignItems: 'start' }}>
          <figure style={{ margin: 0, display: 'grid', gap: 12 }}>
            <figcaption style={{ display: 'grid', gap: 6 }}><strong>1. 왼쪽 아래 메뉴 → 설정</strong><p style={s.muted}>Muse 화면 왼쪽 아래의 두 줄 메뉴를 열고, 톱니바퀴 모양 ‘설정’을 누르세요.</p></figcaption>
            <GuideImage src="/images/muse-guide/settings-menu.png" alt="Muse 왼쪽 아래 메뉴와 설정 항목을 빨간 동그라미와 화살표로 표시한 화면" />
          </figure>
          <figure style={{ margin: 0, display: 'grid', gap: 12 }}>
            <figcaption style={{ display: 'grid', gap: 6 }}><strong>2. 일반 → 초대코드 입력</strong><p style={s.muted}>‘일반’에서 초대코드 입력 항목을 찾아, 복사해 둔 다른 회원의 코드를 붙여넣으세요.</p></figcaption>
            <GuideImage src="/images/muse-guide/settings-general.png" alt="Muse 설정에서 일반 메뉴를 빨간 동그라미와 화살표로 표시한 화면. 이미 코드를 사용한 계정의 예시입니다." />
            <p style={{ ...s.muted, padding: 14, background: '#fff4ed', borderRadius: 10, color: '#89451f' }}><strong>입력칸이 사진에 없나요?</strong><br />위 캡처는 이미 초대코드를 사용한 계정이라 입력 항목이 보이지 않는 예시입니다. 처음 입력하는 분은 ‘일반’의 초대코드 입력 항목을 확인해 주세요.</p>
          </figure>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: 24, alignItems: 'center', paddingTop: 22, borderTop: `1px solid ${c.line}` }}>
          <div style={{ display: 'grid', gap: 10 }}>
            <h3 style={{ margin: 0, fontSize: 18 }}>3. 우측 ‘초대하기’에서 내 코드 복사</h3>
            <p style={s.muted}>가입한 뒤 Muse 화면 우측에 나타나는 ‘초대하기’를 누르면 내 초대코드를 확인할 수 있어요. 그 코드를 복사해 이 페이지의 ‘내 추천코드’에 붙여넣으세요.</p>
            <p style={{ ...s.muted, fontSize: 13 }}>옆 그림은 버튼 위치를 설명하는 안내도입니다. 실제 화면 모양은 기기와 계정에 따라 다를 수 있어요.</p>
          </div>
          <InviteLocation />
        </div>
      </div>
    </details>
    <p style={{ ...s.muted, fontSize: 13 }}>입력 가능 시간·초대 한도·실제 혜택은 Muse 계정 화면에서 확인해 주세요. 이곳의 사용 표시는 내가 남기는 기록이며 토큰 지급 확인이 아닙니다.</p>
  </section>;
}
