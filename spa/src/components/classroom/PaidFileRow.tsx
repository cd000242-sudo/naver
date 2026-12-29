import {useState} from 'react';
import {openPaidFile} from '../../lib/ebookShelf';
import type {PaidFile} from '../../lib/paidEbooks';

/**
 * One file of an open book. The first press fetches and opens it, then two plain links appear: a link the reader
 * presses is never stopped by a pop-up blocker, while a window opened after the download would be.
 */
export function PaidFileRow({file,bookKey}:{file:PaidFile;bookKey:string}){
    const [state,setState]=useState<'closed'|'opening'|'failed'>('closed');
    const [url,setUrl]=useState('');
    const readable=!file.mime.startsWith('application/vnd');
    async function open(){
        setState('opening');
        try{setUrl(await openPaidFile(file,bookKey));setState('closed');}
        catch{setState('failed');}
    }
    return <li>
        <span className="pe-file"><b>{file.label}</b><small>{file.note}</small></span>
        {url?<span className="pe-ready">
            {readable&&<a href={url} target="_blank" rel="noopener" aria-label={file.label+' 읽기'}>읽기</a>}
            <a href={url} download={file.download} aria-label={file.label+' 내려받기'}>내려받기</a>
        </span>:<button type="button" onClick={()=>{void open();}} disabled={state==='opening'} aria-label={file.label+' 열기'}>
            {state==='opening'?'여는 중…':state==='failed'?'다시 열기':'열기'}
        </button>}
        {state==='failed'&&<p role="alert">파일을 열지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.</p>}
    </li>;
}
