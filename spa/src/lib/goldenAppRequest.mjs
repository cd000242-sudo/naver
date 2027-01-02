// Better Life Naver reads these five sections in contentRequestSections.ts.
// Keep room below the textarea's 2,000 UTF-16 units for the writer's own notes.
const clean=value=>String(value||'')
  .replace(/\[DAILY HOMEFEED EDITORIAL\]/gi,'')
  .replace(/[\r\n\u2028\u2029].*/su,'').replace(/\s+/g,' ').trim();
const bounded=(s,n)=>s.length<=n?s:s.slice(0,n-1).replace(/[\uD800-\uDBFF]$/,'')+'…';

function matrix(table) {
  const cells=values=>values.map(clean).filter(x=>x&&!/[[\]]/.test(x)).join(', ');
  const fields=cells(table.columns),labels=cells(table.rows.map(row=>row[0]));
  return '표는 '+fields+' 순으로 구성하세요.'+(labels?' 비교할 행은 '+labels+'입니다.':'')+
    ' 원문에서 확인한 값만 쓰고 표를 넣기 어려우면 같은 순서의 목록으로 정리하세요.';
}

export function appRequest(brief,title,keyword,day='') {
  const g=brief.guide;
  const specifics=(items,short)=>(items||[]).slice(0,3).map(clean).filter(Boolean)
    .map(item=>'- '+bounded(item,short?55:105));
  const query=bounded(clean(keyword).replace(/\s+·\s+/g,' '),100);
  const direction=[
    '이렇게 쓰세요: «'+bounded(clean(title),120)+'»의 질문에 첫 문단부터 답하세요. 제목과 본문은 확인한 사실에 맞춰 자연스럽게 쓰세요.',
    day?'독자가 '+clean(day)+'에 확인할 조건을 기준으로 쓰고, 예정과 확정을 구분하세요.':'',
    g?.task, g?.opening?'첫 문단 예시를 참고하세요. '+clean(g.opening):'', g?.table?matrix(g.table):''
  ].filter(Boolean);
  const steps=brief.outline.slice(0,6).map(({heading,text})=>[bounded(clean(heading),75),clean(text)]);
  const checks=[
    g?.evidence||'공식 원문에서 대상, 적용 기준과 확인 날짜를 대조하세요.',
    g?.caution,day&&g?.update
  ].filter(Boolean);
  const render=(short=false)=>[
    ...direction.map(line=>bounded(clean(line),short?105:270)),
    '노릴 검색어: '+query,
    '반드시 들어갈 내용:',
    ...specifics(g?.include,short),
    ...steps.map(([name,detail])=>'- '+(short||!detail?name:bounded(name+' — '+detail,160))),
    '넣지 않을 내용:',
    ...specifics(g?.avoid,short),
    '- 근거 없는 금액·날짜·효과, 가상의 사용 후기, 검색 순위 보장',
    '- 대괄호 빈칸, 작성 지시문, 미제공 자료를 직접 확인했다는 표현',
    '작성 전 확인:',
    ...checks.map(line=>'- '+bounded(clean(line),short?125:185)),
    '- 원문과 첨부 자료에 없는 값·사례·화면은 지어내지 말고 빼세요. 계산할 근거가 부족하면 금액 대신 계산 방법만 설명하세요.'
  ].join('\n');
  const full=render();
  return full.length<=1800?full:render(true);
}
