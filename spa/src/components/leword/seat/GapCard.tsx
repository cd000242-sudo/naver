import { useState } from 'react';
import { appRequest, compileBrief, type Gap, type WritingBrief } from '../../../lib/goldenGap.mjs';

const dateFormat = new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
export const stamp = (t:number|string)=>dateFormat.format(new Date(t));
const units = (n:number)=>n.toLocaleString('ko-KR');

type ToolsProps={brief:WritingBrief;keyword:string;title:string;day?:string;full?:string};

export function WritingTools({brief,keyword,title,day,full=brief.copy}:ToolsProps) {
    const request=appRequest(brief,title,keyword,day);
    const [copied,mark]=useState('');
    const [manual,showManual]=useState('');
    const copy=async(text:string)=>{
        try {await navigator.clipboard.writeText(text);mark(text);showManual('');}
        catch {mark('');showManual(text);}
    };
    const failure=!!manual&&[full,keyword,request,title].includes(manual);
    return <>
        <div className="gg-title">
            <div><small>{!brief.guide?'참고용 제목':day?'오늘 쓸 제목':'추천 제목'}</small><strong>{title}</strong></div>
            <button type="button" onClick={()=>copy(title)}>{copied===title?'제목 복사됨':'제목 복사'}</button>
        </div>
        <WritingSteps brief={brief}/>
        <div className="gg-app">
            <div className="gg-app-key">
                <div><small>자동화 앱 · 키워드 칸</small><strong>{keyword}</strong></div>
                <button type="button" onClick={()=>copy(keyword)}>{copied===keyword?'키워드 복사됨':'키워드 복사'}</button>
            </div>
            <div className="gg-copy">
                <details>
                    <summary>요청사항 미리 보기 · {request.length.toLocaleString('ko-KR')}자</summary>
                    <pre>{request}</pre>
                </details>
                <button type="button" onClick={()=>copy(full)}>{copied===full?'글 구성 복사됨':'글 구성 복사'}</button>
                <button type="button" className="gg-go" onClick={()=>copy(request)}>{copied===request?'추가 요청사항 복사됨':'자동화 추가 요청사항 복사'}</button>
            </div>
            <small role="status">{!brief.guide&&'참고용 초안입니다. 발행 전 경쟁 글과 근거를 확인하세요. '}{copied===request?'자동화 앱의 ‘추가 요청사항’ 칸에 붙여 넣으세요.':'자동화에는 추가 요청사항을, 직접 쓸 때는 글 구성을 복사하세요.'}</small>
            {failure&&<>
              <p role="alert">자동 복사가 차단됐습니다. 아래 내용을 선택해 복사하세요.</p>
              <textarea aria-label="직접 복사할 내용" readOnly value={manual} rows={5} onFocus={e=>e.currentTarget.select()}/>
            </>}
        </div>
    </>;
}

export function WritingSteps({brief}:{brief:WritingBrief}) {
    const {guide,lead,outline}=brief;
    const sections=<section>
        <h4>소제목과 본문에 쓸 내용</h4>
        <ol>{outline.map(({heading,text},i)=><li key={i}><b>{heading}</b><p>{text}</p></li>)}</ol>
    </section>;
    if(!guide)return <><h4>첫 문단 예시</h4><p className="gg-lead">{lead}</p>{sections}</>;
    return <div className="gg-practical">
        <h4>상위 제목과 다르게 쓸 부분</h4>
        <p>{guide.strategy}</p>
        <h4>첫 문단 예시 <small>대괄호는 확인한 값으로 바꾸세요</small></h4>
        <p className="gg-lead">{guide.answer}</p>
        <details><summary>다른 도입 예시 보기</summary><p>{lead}</p></details>
        <div className="gg-plan">
            <table>
                <caption>본문에 넣을 표</caption>
                <thead><tr>{guide.table.columns.map((cell,i)=><th key={i} scope="col">{cell}</th>)}</tr></thead>
                <tbody>{guide.table.rows.map(([label,...cells],i)=>
                    <tr key={i}><th scope="row">{label}</th>{cells.map((cell,j)=><td key={j}>{cell}</td>)}</tr>
                )}</tbody>
            </table>
            {sections}
        </div>
        <dl className="gg-checks">
            <div><dt>근거 자료 배치</dt><dd>{guide.evidence}</dd></div>
            <div><dt>발행 전 확인</dt><dd>{guide.caution}</dd></div>
            {guide.update&&<div><dt>내일 갱신</dt><dd>{guide.update}</dd></div>}
        </dl>
    </div>;
}

export function GapCard({item:g}: {item:Gap}) {
    const {seat,angle,keyword}=g;
    const query=encodeURIComponent(keyword);
    const brief=compileBrief(g);
    const blogCount=seat.blogCount;
    const ratio=g.ratio<1.01?'1배 초과':g.ratio.toLocaleString('ko-KR',{maximumFractionDigits:2})+'배';
    return <article className="gg-card">
        <header>
            <span className="gg-grade" data-top={g.tier==='priority'}>{g.tier==='priority'?'★ 먼저 검토':angle.confidence?'추가 검토':'추천 보류'}</span>
            <span>{g.topic}</span>
            <span>{g.source==='live'?'제목 조회':'저장된 제목'} {stamp(g.at)}</span>
        </header>
        <h3>{keyword}</h3>
        <dl className="gg-facts">
            <div><dt>월 검색량</dt><dd>{units(g.searchVolume)}</dd></div>
            <div><dt>블로그 문서</dt><dd>{units(g.documentCount)}</dd></div>
            <div><dt>황금비율</dt><dd>{ratio}</dd></div>
            <div><dt>정면 경쟁 제목</dt><dd>{g.facing} / {g.total}</dd></div>
        </dl>
        <p className="gg-caption">검색량·문서 수 {stamp(g.metricsAt)} 기준 · 검색량 ÷ 문서 수</p>
        <div className="gg-compare">
          <section>
            <h4>독자가 궁금한 점</h4>
            <strong>{brief.need}</strong>
            {angle.question && <a href={angle.question.link} rel="noopener noreferrer" target="_blank">실제 질문 · {angle.question.title} ↗</a>}
            {brief.source && <p>{brief.source}</p>}
            {!angle.confidence && <small>검색 의도 추정 · 직접 연결되는 질문과 연관 검색 수요는 확인되지 않았습니다.</small>}
          </section>
          <section>
            <h4>상위 제목에서 보이는 빈자리</h4>
            <p>{brief.focus} <b>{brief.contrast}</b></p>
            <ul>{brief.examples.map((t,i)=><li key={i}>{t}</li>)}</ul>
          </section>
        </div>
        <div className="gg-writing">
            {angle.writingFocus&&<p className="gg-caption">추가 비교 · ‘{angle.writingFocus}’ 관련 표현은 상위 제목 {g.total}개 중 {angle.focusHits?.[0]}개에 나옵니다.</p>}
            <WritingTools brief={brief} keyword={keyword} title={angle.title}/>
        </div>
        <div className="gg-proof">
            <p>모바일 통합검색 첫 화면에 {typeof blogCount==='number' && Number.isInteger(blogCount) && blogCount>=seat.week
                ? '블로그 글 '+blogCount+'개가 보이고, 그중 ':''}최근 7일 글이 <b>{seat.week}개</b> 있습니다. {seat.small && seat.small.visitors>0 && <>하루 방문자 {units(seat.small.visitors)}명인 블로그도 보였습니다. </>}
                <small>{stamp(seat.at)} 확인</small></p>
            {g.demand?.fact && <p>{g.demand.fact} <small>{g.demand.asOf} 기준</small></p>}
        </div>
        <details>
            <summary>비교한 상위 제목 {g.total}개 확인</summary>
            <ol>{g.titles.map((title,i)=><li key={i}>{title}</li>)}</ol>
            <p className="gg-caption">제목에서 검색어의 각 단어를 공백 없이 대조했습니다. 본문까지 빠진 내용인지 원문을 확인하세요.</p>
        </details>
        <footer>
            <a href={'https://m.search.naver.com/search.naver?query='+query} target="_blank" rel="noopener noreferrer">모바일 통합검색 ↗</a>
            <a href={'https://search.naver.com/search.naver?where=blog&query='+query} target="_blank" rel="noopener noreferrer">블로그 탭 ↗</a>
        </footer>
    </article>;
}
