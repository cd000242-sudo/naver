import { useState } from 'react';
import { recurringFormats, type Gap } from '../../../lib/goldenGap.mjs';

const dateFormat = new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
export const stamp = (t:number|string)=>dateFormat.format(new Date(t));
const units = (n:number)=>n.toLocaleString('ko-KR');

type Actions = { onAnalyze:(keyword:string)=>void; onPlan?:(keyword:string)=>void };
export function GapCard({item:g,onAnalyze,onPlan}:Actions & {item:Gap}) {
    const [copy,setCopy]=useState('');
    const {seat,angle,keyword}=g;
    const query=encodeURIComponent(keyword);
    const copyTitle=async()=>{
        try { await navigator.clipboard.writeText(angle.title); setCopy('복사됨'); }
        catch { setCopy('제목을 직접 선택해 주세요'); }
    };
    const blogCount=seat.blogCount;
    const formats=recurringFormats(g.titles);
    const ratio=g.ratio<1.01?'1배 초과':g.ratio.toLocaleString('ko-KR',{maximumFractionDigits:2})+'배';
    return <article className="gg-card">
        <header>
            <span className="gg-grade" data-top={g.tier==='priority'}>{g.tier==='priority'?'★ 먼저 검토':'추가 검토'}</span>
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
        <div className="gg-proof">
            <strong>지금 살펴볼 이유</strong>
            <p>모바일 통합검색 첫 화면에 {typeof blogCount==='number' && Number.isInteger(blogCount) && blogCount>=seat.week
                ? '블로그 글 '+blogCount+'개가 보이고, 그중 ':''}최근 7일 글이 <b>{seat.week}개</b> 있습니다. {seat.small && seat.small.visitors>0 && <>하루 방문자 {units(seat.small.visitors)}명인 블로그도 보였습니다. </>}
                <small>{stamp(seat.at)} 확인</small></p>
            {g.demand?.fact && <p>{g.demand.fact} <small>{g.demand.asOf} 기준</small></p>}
            <p>블로그 탭 상위 {g.total}개 중 검색어를 모두 담은 제목은 <b>{g.facing}개</b>입니다.</p>
            {formats.length>0 && <p>상위 제목에 반복된 표현　{formats.join(' / ')} <small>중복 집계</small></p>}
            <p>‘{angle.terms}’ 중 하나라도 담은 제목은 <b>{angle.mentions}개</b>입니다.</p>
        </div>
        <div className="gg-writing">
            <div className="gg-sub">{angle.signal} <span>·</span> {angle.angle}</div>
            {angle.question && <a href={angle.question.link} rel="noopener noreferrer" target="_blank">질문 원문 · {angle.question.title} ↗</a>}
            {angle.word && !angle.question && <p>함께 살필 검색어 · {angle.word}</p>}
            <div className="gg-title"><div><small>추천 제목</small><strong>{angle.title}</strong></div>
                <button type="button" onClick={copyTitle}>{copy||'제목 복사'}</button></div>
            <ol>{angle.steps.map(step=><li key={step}>{step}</li>)}</ol>
        </div>
        <details>
            <summary>비교한 상위 제목 {g.total}개 확인</summary>
            <ol>{g.titles.map((title,i)=><li key={i}>{title}</li>)}</ol>
            <p className="gg-caption">제목에서 검색어의 각 단어를 공백 없이 대조했습니다. 본문까지 빠진 내용인지 원문을 확인하세요.</p>
        </details>
        <footer>
            <a href={'https://m.search.naver.com/search.naver?query='+query} target="_blank" rel="noopener noreferrer">모바일 통합검색 ↗</a>
            <a href={'https://search.naver.com/search.naver?where=blog&query='+query} target="_blank" rel="noopener noreferrer">블로그 탭 ↗</a>
            <button type="button" onClick={()=>onAnalyze(keyword)}>키워드 분석</button>
            {onPlan && <button type="button" className="gg-go" onClick={()=>onPlan(keyword)}>글 계획 세우기</button>}
        </footer>
    </article>;
}
