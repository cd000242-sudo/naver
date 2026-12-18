import {useState} from 'react';
import {sectionImages} from '../../lib/dailySectionImages';
import type {DailyStory} from '../../lib/dailyTen';

type Item=ReturnType<typeof sectionImages>[number];

function Prompt({item}:{item:Item}){
    const [state,set]=useState<'idle'|'ok'|'manual'>('idle');
    async function copy(){
        try{await navigator.clipboard.writeText(item.prompt);set('ok');}
        catch{set('manual');}
    }
    return <details>
        <summary>AI 설명 그림 만들기</summary>
        {state==='manual'?<textarea readOnly rows={5} autoFocus aria-label="복사할 AI 이미지 문구" value={item.prompt} onFocus={e=>e.target.select()}/>:<p>{item.prompt}</p>}
        <p className="dt-note">그림 아래 표시　{item.caption}</p>
        <button type="button" onClick={copy}>AI 이미지 문구 복사</button>
        <span role="status">{state==='ok'?' 복사했습니다.':state==='manual'?' 문구를 선택해 직접 복사하세요.':''}</span>
    </details>;
}

export function DailySectionImages({s}:{s:DailyStory}){
    const items=sectionImages(s);
    return <details className="dt-sections">
        <summary>소제목별 이미지 · 실제 자료와 AI 그림</summary>
        <p className="dt-note">원문은 참고용입니다. 게시 허락을 확인하고 AI 그림은 설명용으로만 쓰세요.</p>
        {items.map((item,i)=><section key={i}>
            <strong>{i+1}. {item.heading}</strong>
            <p>{item.guide}</p>
            {item.ref?<a href={item.ref.link} target="_blank" rel="noreferrer">{item.ref.label} ↗</a>:
                item.search&&<a href={item.search} target="_blank" rel="noreferrer">이미지 검색 · 원문 미확인 ↗</a>}
            <Prompt item={item}/>
        </section>)}
    </details>;
}
