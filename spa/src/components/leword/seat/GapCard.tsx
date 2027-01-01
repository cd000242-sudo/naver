import { useState } from 'react';
import { compileBrief, type Gap } from '../../../lib/goldenGap.mjs';

const dateFormat = new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
export const stamp = (t:number|string)=>dateFormat.format(new Date(t));
const units = (n:number)=>n.toLocaleString('ko-KR');

export function GapCard({item:g}: {item:Gap}) {
    const [copy,setCopy]=useState('');
    const {seat,angle,keyword}=g;
    const query=encodeURIComponent(keyword);
    const brief=compileBrief(g);
    const copyText=async(text:string)=>{
        try { await navigator.clipboard.writeText(text); setCopy(text); }
        catch { setCopy('failed'); }
    };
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
            <div className="gg-title"><div><small>추천 제목</small><strong>{angle.title}</strong></div>
                <button type="button" onClick={()=>copyText(angle.title)}>{copy===angle.title?'복사됨':'제목 복사'}</button></div>
            <h4>첫 문단 예시</h4>
            <p className="gg-lead">{brief.lead}</p>
            <h4>소제목과 본문에 쓸 내용</h4>
            <ol>{brief.outline.map(({heading,text},i)=><li key={i}><b>{heading}</b><p>{text}</p></li>)}</ol>
            <div className="gg-copy">
              <small>자료와 수치는 원문을 확인한 뒤 넣어 주세요.</small>
              <button type="button" className="gg-go" onClick={()=>copyText(brief.copy)}>{copy===brief.copy?'복사됨':'글 구성 복사'}</button>
            </div>
            {copy==='failed'&&<p role="alert">자동 복사가 차단됐습니다. 필요한 부분을 직접 선택해 주세요.</p>}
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
