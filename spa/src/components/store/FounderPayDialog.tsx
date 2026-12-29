import {useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {generateOrderId,loadTossPayments,prepareBillingAuth} from '../../lib/billingAuth';
import {FOUNDER} from '../../lib/founderOffer';
import {won} from '../../lib/productCatalog';
import StoreIcon from './StoreIcons';
import StoreStyles from './StoreStyles';
import {useDialog} from './useDialog';

const newCustomerKey=()=>'LP'+crypto.randomUUID().replace(/-/g,'');

/** E-mail and consent, then the card window. The server charges the first payment when the card is registered. */
export default function FounderPayDialog({close}:{close:()=>void}){
    const [email,setEmail]=useState('');
    const [warn,setWarn]=useState(false);
    const [agreed,setAgreed]=useState(false);
    const [busy,setBusy]=useState(false);
    const [problem,setProblem]=useState('');
    const box=useRef<HTMLDivElement>(null);
    useDialog(box,close);
    async function start(){
        const mail=email.trim();
        if(busy||!agreed)return;
        if(!/^\S+@\S+\.\S+$/.test(mail)){setWarn(true);return;}
        setBusy(true);setProblem('');
        let told='';
        try{
            const customerKey=newCustomerKey();
            const auth=await prepareBillingAuth(customerKey,mail,generateOrderId(),FOUNDER.name,
                {productId:FOUNDER.productId,amount:FOUNDER.first,version:FOUNDER.consent},message=>{told=message;});
            if(!auth){
                setProblem((told||'서버에서 신청을 확인하지 못했습니다. 잠시 뒤 다시 눌러 주세요.')+' 카드는 결제되지 않았습니다.');
                setBusy(false);return;
            }
            const toss=await loadTossPayments();
            await toss.payment({customerKey}).requestBillingAuth(auth);
        }catch(error){
            const cause=error as {code?:string;message?:string}|null;
            if(cause?.code!=='USER_CANCEL'&&!String(cause?.message||'').includes('취소'))
                setProblem('카드 등록 창을 열지 못했습니다. 잠시 뒤 다시 눌러 주세요. 카드는 결제되지 않았습니다.');
            setBusy(false);
        }
    }
    return createPortal(<div className="st st-pay-backdrop" role="dialog" aria-modal="true" aria-label={FOUNDER.name+' 결제'} onClick={close}>
        <StoreStyles/>
        <div className="st-pay" ref={box} onClick={event=>event.stopPropagation()}>
            <div className="st-pay-head">
                <b>결제</b><span>{FOUNDER.name}</span>
                <button type="button" className="st-pay-close" aria-label="닫기" onClick={close}><StoreIcon name="cross" size={20}/></button>
            </div>
            <div className="st-pay-sum"><span>오늘 결제 · 첫 30일 포함 · 부가세 포함</span><b>{won(FOUNDER.first)}원</b></div>
            <div className="st-pay-sum"><span>30일 뒤부터 30일마다 · 부가세 포함</span><b>{won(FOUNDER.monthly)}원</b></div>
            <label className="st-pay-mail">
                <span>라이선스를 받을 이메일</span>
                <input type="email" value={email} placeholder="example@email.com" autoComplete="email" className={warn?'warn':''}
                    onChange={event=>{setEmail(event.target.value);setWarn(false);}}/>
                <em>{warn?'이메일을 정확히 적어 주세요. 여기로만 코드가 갑니다.':'결제가 끝나면 이 주소로 라이선스 코드가 갑니다.'}</em>
            </label>
            <label className="st-pay-consent">
                <input type="checkbox" checked={agreed} onChange={event=>setAgreed(event.target.checked)}/>
                <span>카드를 등록하면 바로 {won(FOUNDER.first)}원을 결제하고, 30일 뒤부터 해지 전까지 30일마다 {won(FOUNDER.monthly)}원을 자동결제하는 데 동의합니다.{' '}
                    다음 결제일 전 <a href="/lookup" target="_blank" rel="noopener noreferrer">구독 조회·해지</a>에서 해지할 수 있습니다.</span>
            </label>
            <button type="button" className="st-pay-opt" disabled={!agreed||busy} style={!agreed||busy?{opacity:.45,cursor:'not-allowed'}:undefined} onClick={()=>{void start();}}>
                <span className="st-pay-ico" aria-hidden="true"><StoreIcon name="card" size={22}/></span>
                <span className="st-pay-body"><b>{busy?'확인하는 중…':'카드 등록하고 시작하기'}</b><em>오늘 {won(FOUNDER.first)}원 · 다음 달부터 {won(FOUNDER.monthly)}원 · 토스페이먼츠 보안 결제</em></span>
                <i aria-hidden="true"><StoreIcon name="chevron"/></i>
            </button>
            {problem&&<p className="st-pay-term" role="alert">{problem}</p>}
            <p className="st-pay-term">이미 정기구독을 쓰고 계시면 먼저 해지한 뒤 신청해 주세요. 해지한 뒤 다시 오실 때는 첫 결제 없이 월 구독료만 내시면 됩니다.</p>
            <p className="st-pay-foot">코드 발급 후 7일 이내 미사용이면 전액 환불됩니다 · 결제를 진행하면 이용약관과 개인정보처리방침에 동의하는 것으로 봅니다.</p>
        </div>
    </div>,document.body);
}
