// Only a linked blog's own canonical post may become a destination.
export function verifiedPost(id, value) {
    if (!value || !/^[a-z0-9_-]{2,50}$/i.test(id)) return null;
    try {
        const u = new URL(value);
        if (!['https://blog.naver.com','https://m.blog.naver.com'].includes(u.origin) || u.username || u.password) return null;
        const path = u.pathname.match(/^\/([a-z0-9_-]+)\/(\d+)\/?$/i);
        if (!path && (u.pathname !== '/PostView.naver' || u.searchParams.getAll('blogId').length !== 1 ||
            u.searchParams.getAll('logNo').length !== 1)) return null;
        const owner = path?.[1] ?? u.searchParams.get('blogId');
        const post = path?.[2] ?? u.searchParams.get('logNo');
        if (owner?.toLowerCase() !== id.toLowerCase() || !post || !/^[1-9]\d{0,19}$/.test(post)) return null;
        return 'https://blog.naver.com/' + id.toLowerCase() + '/' + post;
    } catch { return null; }
}
const validPoint = (p,now) => p && Number.isFinite(p.at) && p.at>0 && p.at<=now &&
    Number.isSafeInteger(p.checked) && p.checked>=0 && p.checked<=20 &&
    (p.rank===null || (Number.isSafeInteger(p.rank) && p.rank>0 && p.rank<=p.checked));
export function measuredPoints(row,now) {
    if (!row.available) return [];
    const samples = row.history?.length ? row.history : [{at:row.updated,rank:row.rank,checked:row.checked}];
    return [...new Map(samples.filter(p=>validPoint(p,now)).map(p=>[p.at,p])).values()]
        .sort((a,b)=>a.at-b.at);
}
const norm = s => String(s||'').normalize('NFKC').toLowerCase().replace(/\s+/g,'');
const cues = [
    ['price','가격·비용',/가격|요금|비용|할인|금액|수수료/,'공식 가격표의 적용 날짜와 단위를 밝히고 기본 금액, 추가 항목, 최종 합계를 한 표에 적으세요.'],
    ['comparison','비교·차이',/비교|차이|대비|vs\b/i,'같은 조건에서 한 항목만 바꾼 두 사례를 표로 비교하고, 각각 누구에게 맞는지 한 줄씩 적으세요.'],
    ['schedule','일정·기한',/일정|영업시간|기간|마감|날짜|언제|접수일/,'공식 공지와 대조해 시작일과 마감 시각을 첫 단락에 놓고 변경 공지 확인처를 붙이세요.'],
    ['documents','준비물·서류',/준비물|구비서류|제출서류|서류/,'모두에게 필요한 항목과 상황에 따라 달라지는 항목을 나눠 체크리스트로 보여 주세요.'],
    ['conditions','대상·조건',/자격|대상|조건|제외/,'적용되는 경우와 제외되는 경우를 나란히 놓고, 어떤 조건에서 답이 달라지는지 근거를 붙이세요.'],
    ['route','교통·주차',/주차|가는길|교통편|찾아가는|출구/,'공식 안내도의 입구와 가까운 정류장, 주차 위치를 확인하고 입구까지의 이동 순서를 적으세요.'],
    ['steps','방법·절차',/순서|사용법|설정|하는법|방법|절차/,'시작 조건과 실제 순서를 번호로 나누고, 각 단계에서 정상적으로 끝났는지 알아볼 기준을 넣으세요.'],
    ['exceptions','예외·해결',/주의|오류|해결|실패|취소|환불/,'자주 막히는 상황 하나를 고르고, 발생 조건과 예외, 공식 해결 절차 순서로 정리하세요.'],
];
function evidence(comparison,title,keyword) {
    const c=comparison && comparison.size>=3 && comparison.size<=10 ? comparison : null;
    const measured=c ? cues.filter(([key])=>Number.isInteger(c.counts?.[key]) && c.counts[key]>=2 && c.counts[key]<=c.size)
        .sort((a,b)=>c.counts[b[0]]-c.counts[a[0]]) : [];
    const missing=title && measured.find(([, ,re])=>!re.test(norm(title)));
    const preferred=missing || measured[0];
    const own=preferred || cues.find(([, ,re])=>re.test(norm(keyword)));
    const signal=preferred ? preferred[1]+' 관련 표현이 '+c.counts[preferred[0]]+'개 제목에 있어요.'+
        (missing?' 내 글 제목에는 이 표현이 없어요. 본문에 실제 답이 있을 때만 제목에 반영하세요.':'') : '';
    return {signal,edit:own?.[3] || '첫 단락에 질문의 답을 먼저 쓰고, 달라진 항목과 확인 날짜를 공식 자료에 맞춰 고치세요.'};
}
function labelFor(row,href) {
    if(row.switched)return '노출 글 변경';
    if(row.rank===null)return !row.checked?'검색 결과 없음':href?'기존 글 먼저 확인':'노출 여부 재확인';
    if(row.previousRank>0 && row.previousRank<row.rank)return '하락 원인 점검';
    return row.rank>10?'기존 글 보강':'상위 글 유지';
}
function relatedPost(row,blog,now){
    const today=new Date(now+32400000).toISOString().slice(0,10);
    const posts=blog.postsAvailable ? blog.posts.filter(p=>p.date && p.date<=today && verifiedPost(blog.id,p.url)) : [];
    if(row.rank) {
        const href=verifiedPost(blog.id,row.url);
        return {href,title:href && (row.comparison?.ownTitle || posts.find(p=>verifiedPost(blog.id,p.url)===href)?.title)};
    }
    const key=norm(row.keyword);
    const similar=key.length>=2 && posts.find(p=>norm(p.title).includes(key));
    return {href:similar ? verifiedPost(blog.id,similar.url):null,title:similar?.title};
}
export function planPost(row,blog,now) {
    if(!blog || !row.available || !validPoint({at:row.updated,rank:row.rank,checked:row.checked},now))return null;
    const {href,title}=relatedPost(row,blog,now);
    const label=labelFor(row,href);
    const {signal,edit}=evidence(row.comparison,title,row.keyword);
    const points=measuredPoints(row,now);
    const prior=row.rank===null && points.length>1 ? points[points.length-2].rank : null;
    const request=['검색어 “'+row.keyword+'”로 찾은 독자를 위해 기존 원고를 다듬어 주세요.',
        edit,'기존 글의 확인 가능한 사실과 출처를 유지하세요. 근거 없는 수치나 체험은 추가하지 마세요.',
        '자료가 부족한 부분은 확인할 질문으로 남기고, 본문과 일치하는 제목 한 개와 교체할 문단을 제시하세요.'].join('\n');
    return {href,title:title||'',label,signal,edit,prior,request};
}
