import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {generateOrderId,loadTossPayments} from '../../lib/billingAuth';
import {oneTimePaymentRequest} from '../../lib/cardCheckout.mjs';
import {productCardAmount,termLabelOf,won,type Product} from '../../lib/productCatalog';
import StoreIcon from './StoreIcons';
import StoreStyles from './StoreStyles';

const FOCUSABLE='button:not(:disabled), a[href], input:not(:disabled)';
const customerKey=()=>('LP'+crypto.randomUUID().replace(/-/g,'')).slice(0,40);

/** Email, then card or bank transfer. The same look as the store's payment window (st-pay). */
export default function EbookPayDialog({book,close}:{book:Product;close:()=>void}){
    const [email,setEmail]=useState('');
    const [warn,setWarn]=useState(false);
    const [busy,setBusy]=useState(false);
    const [problem,setProblem]=useState('');
    const box=useRef<HTMLDivElement>(null);
    const amount=book.prices.lifetime||0,cardAmount=productCardAmount(book,'lifetime');
    useEffect(()=>{
        const before=document.activeElement as HTMLElement|null;
        const overflow=document.body.style.overflow;
        document.body.style.overflow='hidden';
        box.current?.querySelector('input')?.focus();
        const onKey=(event:KeyboardEvent)=>{
            if(event.key==='Escape'){event.preventDefault();close();return;}
            if(event.key!=='Tab')return;
            const items=box.current?.querySelectorAll<HTMLElement>(FOCUSABLE);
            if(!items?.length)return;
            const edge=event.shiftKey?items[0]:items[items.length-1];
            if(document.activeElement!==edge)return;
            event.preventDefault();
            (event.shiftKey?items[items.length-1]:items[0]).focus();
        };
        document.addEventListener('keydown',onKey);
        return ()=>{
            document.body.style.overflow=overflow;
            document.removeEventListener('keydown',onKey);
            before?.focus();
        };
        // The window lives from open to close; `close` is a new function on every render of the page.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    },[]);
    const mail=email.trim();
    async function payByCard(){
        if(busy)return;
        if(!mail.includes('@')){setWarn(true);return;}
        setBusy(true);setProblem('');
        try{
            const toss=await loadTossPayments();
            await toss.payment({customerKey:customerKey()}).requestPayment(oneTimePaymentRequest({
                origin:window.location.origin,productId:book.id+'-lifetime',amount:cardAmount,
                orderId:generateOrderId(),orderName:book.name+' '+termLabelOf(book,'lifetime'),email:mail,
            }));
        }catch(error){
            const cause=error as {code?:string;message?:string}|null;
            if(cause?.code!=='USER_CANCEL'&&!String(cause?.message||'').includes('취소'))
                setProblem('결제창을 열지 못했습니다. 잠시 뒤 다시 눌러 주시거나 계좌이체를 이용해 주세요.');
            setBusy(false);
        }
    }
    return createPortal(<div className="st st-pay-backdrop" role="dialog" aria-modal="true" aria-label={book.name+' 결제'} onClick={close}>
        <StoreStyles/>
        <div className="st-pay" ref={box} onClick={event=>event.stopPropagation()}>
            <div className="st-pay-head">
                <b>결제</b><span>{book.name} · {termLabelOf(book,'lifetime')}</span>
                <button type="button" className="st-pay-close" aria-label="닫기" onClick={close}><StoreIcon name="cross" size={20}/></button>
            </div>
            <div className="st-pay-sum"><span>부가세 별도</span><b>{won(amount)}원</b></div>
            <label className="st-pay-mail">
                <span>코드를 받을 이메일</span>
                <input type="email" value={email} placeholder="example@email.com" autoComplete="email" className={warn?'warn':''}
                    onChange={event=>{setEmail(event.target.value);setWarn(false);}}/>
                <em>{warn?'이메일을 정확히 적어 주세요. 여기로만 코드가 갑니다.':'결제가 끝나면 코드가 메일로 갑니다. 강의실에 로그인해 한 번 등록하면 책이 열립니다.'}</em>
            </label>
            <button type="button" className="st-pay-opt" disabled={busy} onClick={()=>{void payByCard();}}>
                <span className="st-pay-ico" aria-hidden="true"><StoreIcon name="card" size={22}/></span>
                <span className="st-pay-body"><b>{busy?'결제창을 여는 중…':'카드결제'}</b><em>{won(cardAmount)}원 (부가세 포함) · 한 번만 결제 · 토스페이먼츠 보안 결제</em></span>
                <i aria-hidden="true"><StoreIcon name="chevron"/></i>
            </button>
            <a className="st-pay-opt" href={'/bank-order?items='+book.id+'&term=lifetime'+(mail?'&email='+encodeURIComponent(mail):'')}>
                <span className="st-pay-ico" aria-hidden="true"><StoreIcon name="bank" size={22}/></span>
                <span className="st-pay-body"><b>계좌이체</b><em>{won(amount)}원 · 본인 이름으로 입금 · 확인 후 코드 안내</em></span>
                <i aria-hidden="true"><StoreIcon name="chevron"/></i>
            </a>
            {problem&&<p className="st-pay-term" role="alert">{problem}</p>}
            <p className="st-pay-term">코드를 <b>등록하기 전</b>이면 7일 안에 전액 환불됩니다. 등록해서 책이 열린 뒤에는 환불이 안 되니{' '}
                <a href={book.detail} target="_blank" rel="noopener">맛보기</a>를 먼저 읽어 보세요.</p>
            <p className="st-pay-foot">결제를 진행하면 이용약관과 개인정보처리방침에 동의하는 것으로 봅니다.</p>
        </div>
    </div>,document.body);
}
