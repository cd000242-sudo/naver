import { useEffect } from 'react';
import LegalLayout from '../components/LegalLayout';
import { light, type } from '../styles/tokens';

const h2: React.CSSProperties = { fontSize: type.lead, fontWeight: 600, lineHeight: 1.4, color: light.text, margin: '32px 0 12px' };
const ul: React.CSSProperties = { paddingLeft: 24, margin: '0 0 16px' };
const table: React.CSSProperties = { width: '100%', borderCollapse: 'collapse', margin: '12px 0 20px', fontSize: type.small };
const th: React.CSSProperties = { background: light.raised, color: light.text, padding: 12, textAlign: 'left', border: `1px solid ${light.line}`, fontWeight: 600 };
const td: React.CSSProperties = { padding: 12, border: `1px solid ${light.line}`, color: light.text };

/** 개인정보처리방침 — payment-page/privacy.html 마이그 */
function PrivacyPage() {
    useEffect(() => {
        const prev = document.title;
        document.title = '개인정보처리방침 — Leaders Pro';
        return () => { document.title = prev; };
    }, []);

    return (
        <LegalLayout title="개인정보처리방침" effective="시행일: 2027년 1월 2일 (최종 수정)">
            <h2 style={{ ...h2, marginTop: 0 }}>1. 수집하는 개인정보</h2>
            <table style={table}>
                <thead>
                    <tr>
                        <th style={th}>수집 항목</th>
                        <th style={th}>수집 목적</th>
                        <th style={th}>보관 기간</th>
                    </tr>
                </thead>
                <tbody>
                    <tr><td style={td}>아이디, 비밀번호(암호화), 닉네임</td><td style={td}>회원 가입과 로그인, 커뮤니티 이용</td><td style={td}>회원 탈퇴 시까지</td></tr>
                    <tr><td style={td}>휴대폰 번호</td><td style={td}>본인 확인, 중복 가입 방지, 아이디·비밀번호 문의 응대</td><td style={td}>회원 탈퇴 시까지</td></tr>
                    <tr><td style={td}>LEWORD 웹 체험 신청 계정과 인증된 휴대폰 번호의 해시값, 체험 시작·종료 시각</td><td style={td}>체험 기간 확인 및 재가입을 통한 중복 체험 방지</td><td style={td}>탈퇴 후에도 중복 체험 방지 목적으로 해당 무료체험 운영 종료 시까지</td></tr>
                    <tr><td style={td}>연결한 네이버 블로그 주소, 최근 공개 글의 제목·주소·작성일, 공개 방문자 수, 추적 검색어와 노출 순위, 추천·이용 기록</td><td style={td}>LEWORD 맞춤 추천, 성과 추적 및 일일 사용량 확인</td><td style={td}>회원 탈퇴 시까지. 추적을 해제한 검색어의 순위 기록은 즉시 삭제</td></tr>
                    <tr><td style={td}>이메일 주소 (선택, 회원 가입 시)</td><td style={td}>아이디·비밀번호 문의 안내</td><td style={td}>회원 탈퇴 시까지</td></tr>
                    <tr><td style={td}>간편로그인(카카오·네이버·구글) 회원 식별값(암호화), 이메일 주소(동의한 경우)</td><td style={td}>간편로그인, 아이디·비밀번호 문의 안내</td><td style={td}>연결 해제 또는 회원 탈퇴 시까지</td></tr>
                    <tr><td style={td}>이메일 주소 (구매·무료 체험 시)</td><td style={td}>라이선스 코드 발송, 결제와 이용 안내</td><td style={td}>삭제 요청 시까지</td></tr>
                    <tr><td style={td}>결제 정보</td><td style={td}>결제 처리 (토스페이먼츠 위탁)</td><td style={td}>관련 법령에 따름</td></tr>
                    <tr><td style={td}>주문번호, 결제일시</td><td style={td}>주문 내역 관리 및 고객 지원</td><td style={td}>5년 (전자상거래법)</td></tr>
                </tbody>
            </table>

            <h2 style={h2}>2. 개인정보 처리 위탁</h2>
            <table style={table}>
                <thead>
                    <tr>
                        <th style={th}>수탁업체</th>
                        <th style={th}>위탁 업무</th>
                    </tr>
                </thead>
                <tbody>
                    <tr><td style={td}>토스페이먼츠 주식회사</td><td style={td}>결제 처리</td></tr>
                    <tr><td style={td}>솔라피(SOLAPI)</td><td style={td}>인증번호 문자 발송</td></tr>
                    <tr><td style={td}>Google LLC</td><td style={td}>회원 정보 보관 (Google 스프레드시트)</td></tr>
                </tbody>
            </table>

            <h2 style={h2}>3. 이용자의 권리</h2>
            <ul style={ul}>
                <li>로그인 후 내 정보 맨 아래 [회원 탈퇴]에서 탈퇴할 수 있습니다. 계정과 간편로그인 연결 및 블로그 추적 기록은 즉시 삭제되며, 중복 체험 방지에 필요한 해시값과 이용 기간은 위 표에 따라 보관합니다.</li>
                <li>탈퇴해도 작성한 글과 댓글은 작성자가 ‘탈퇴한 회원’으로 바뀐 채 남습니다. 프로그램 이용권과 주문 내역은 위 표의 보관 기간을 따릅니다.</li>
                <li>개인정보 열람, 정정, 삭제 요청: tjdgus24280@naver.com</li>
                <li>요청 접수 후 10일 이내 처리됩니다.</li>
            </ul>

            <h2 style={h2}>4. 개인정보의 안전성 확보</h2>
            <ul style={ul}>
                <li>결제 정보는 토스페이먼츠의 PCI-DSS 인증 시스템에서 처리됩니다.</li>
                <li>라이선스 코드는 접근 권한이 제한된 시스템에 저장되며 관리됩니다.</li>
                <li>회원의 휴대폰 번호와 이메일 주소는 관리자 화면에서만 볼 수 있습니다.</li>
            </ul>

            <h2 style={h2}>5. 개인정보 보호책임자</h2>
            <p>이메일: tjdgus24280@naver.com</p>

            <h2 style={h2}>6. 방침 변경</h2>
            <p>본 방침은 변경 시 본 페이지를 통해 공지됩니다.</p>
        </LegalLayout>
    );
}

export default PrivacyPage;
