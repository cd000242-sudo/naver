import {Link} from 'react-router-dom';
import {FOUNDER} from '../../lib/founderOffer';
import {won} from '../../lib/productCatalog';
import './StoreQuestions.css';

const QUESTIONS:Array<[string,string]>=[
    ['LEWORD는 결제 전에 써 볼 수 있나요?', '로그인과 휴대폰 인증 후 웹에서 30일 동안 무료로 써 볼 수 있습니다. 인증 번호당 한 번이며 카드 등록과 자동결제는 없습니다. 내 블로그 한 개를 연결하면 맞춤 글감을 받고 검색어 10개까지 순위를 추적할 수 있습니다.'],
    ['100명 한정은 어떻게 결제되나요?',`오늘 ${won(FOUNDER.first)}원을 결제하면 첫 30일을 쓰고, 그다음부터 30일마다 ${won(FOUNDER.monthly)}원이 자동결제됩니다. 두 금액 모두 부가세가 들어 있습니다. 카드 정기결제라 할부와 계좌이체는 되지 않습니다.`],
    ['100명 한정을 해지했다가 다시 쓸 수 있나요?',`네. 이용 기간이 끝난 뒤 주문 조회에서 이메일을 인증하면 첫 결제 없이 월 ${won(FOUNDER.monthly)}원만 내고 이어서 쓰실 수 있습니다.`],
    ['LEWORD 월 구독은 어떻게 갱신하나요?','월 19,900원(부가세 포함)입니다. 카드 구독은 30일마다 자동결제되며, 계좌이체는 30일 이용권을 직접 입금해 수동 갱신합니다. 계좌에서 자동출금되지 않습니다.'],
    ['전자책은 어디서 보나요?','결제한 뒤 메일로 받은 코드를 강의실의 전자책에서 한 번 등록하면 열립니다. 올인원을 쓰고 계시면 따로 사지 않아도 열립니다(무료 체험 기간 제외).'],
    ['결제 정보는 안전한가요?','토스페이먼츠 공식 PG 로 처리됩니다. 카드 정보는 저희 서버에 저장되지 않습니다.'],
    ['환불이 정말 가능한가요?','라이선스 발급 후 7일 이내·서비스 미사용이면 전액 환불됩니다. 카카오톡 1:1 상담으로 바로 신청하실 수 있습니다.'],
    ['사용법이 어렵지 않나요?','Better Life Naver와 Orbit은 설치한 뒤 키워드만 넣으면 글과 이미지, 발행까지 이어집니다. LEWORD는 이용권을 등록한 계정으로 로그인하면 설치 없이 웹에서 쓸 수 있습니다. 막히면 카카오톡 1:1 문의로 물어보세요.'],
];

/** The last thing on /pricing (owner, 2026-12-29: "결제 전 자주 묻는 질문은 제일 아래에 와야지요"). */
export default function StoreQuestions(){
    return <section className="sq" id="questions" aria-labelledby="sq-title">
        <h2 id="sq-title">결제 전 자주 묻는 질문</h2>
        {QUESTIONS.map(([question,answer])=><details key={question}><summary>{question}</summary><p>{answer}</p></details>)}
        <p className="sq-note">라이선스 코드 발급 후 7일 이내, 서비스 미사용 시 전액 환불됩니다. <Link to="/refund">환불정책 보기 →</Link></p>
        <p className="sq-note">결제 진행 시 <Link to="/terms">이용약관</Link>과 <Link to="/privacy">개인정보처리방침</Link>에 동의하는 것으로 봅니다.</p>
    </section>;
}
