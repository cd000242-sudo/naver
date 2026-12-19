import { benchmarkTopic, soloSearchKey, SOLO_TOPIC } from './homefeedTopic.mjs';

const MAX_AGE = 36 * 60 * 60 * 1000;
const str = (v, max = 2400) => typeof v === 'string' ? v.trim().slice(0, max) : '';
const list = (v) => Array.isArray(v) ? v.slice(0, 30).map(x => str(x)).filter(Boolean) : [];
const date = (v) => typeof v === 'string' && Number.isFinite(Date.parse(v)) ? new Date(v).toISOString() : null;
const number = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
/**
 * 원문 썸네일(2026-10-22 사장님 "이미지도 같이 볼 수 있게") — 네이버 이미지 서버 · 유튜브 썸네일의 https 주소만.
 * 앱 레포 homefeed-benchmarks-core.cjs 의 IMAGE_HOST 와 같은 규칙(쌍둥이). 화면은 리퍼러 없이 불러온다(네이버는 다른 사이트 리퍼러면 403).
 */
const IMAGE_HOST = /^https:\/\/([a-z0-9-]+\.)*(pstatic\.net|ytimg\.com)\//i;
export function safeBenchmarkImage(value) {
 const url = typeof value === 'string' ? value.trim() : '';
 return IMAGE_HOST.test(url) && url.length <= 600 ? url : null;
}
export function safeBenchmarkUrl(value) {
 try { const u = new URL(value); return ['https:', 'http:'].includes(u.protocol) && !u.username && !u.password ? u.href : null; } catch { return null; }
}
export function metricText(value) { const n = number(value); return n === null ? '미측정' : n.toLocaleString('ko-KR'); }
export function benchmarkTime(value) { const d = date(value); return d ? new Intl.DateTimeFormat('ko-KR', { timeZone:'Asia/Seoul', month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit', hour12:false }).format(new Date(d)) : '미확인'; }
function source(raw = {}) {
 return { id:str(raw.id,120), name:str(raw.name,160) || str(raw.id,120) || '출처', platform:str(raw.platform,40), url:safeBenchmarkUrl(raw.url), status:['ok','unavailable','failed'].includes(raw.status) ? raw.status : 'unavailable', reason:str(raw.reason), postCount:number(raw.postCount) ?? 0, capturedAt:date(raw.capturedAt), publishedAt:date(raw.publishedAt), title:str(raw.title), summary:str(raw.summary), discoveryOnly:raw.discoveryOnly !== false, metrics:{views:number(raw.metrics?.views), likes:number(raw.metrics?.likes), comments:number(raw.metrics?.comments)}, growth:growthOf(raw.growth), image:safeBenchmarkImage(raw.image), homefeedTops:topsCount(raw.homefeedTops) };
}
/** 이전 수집 대비 반응 증가(CI 판이 잰 값, 2026-10-01). 모양이 맞는 칸만 옮긴다. */
function growthOf(raw) {
 const one=(g)=>g && typeof g==='object' && number(g.change)!==null && number(g.elapsedMinutes)!==null ? {change:number(g.change),elapsedMinutes:number(g.elapsedMinutes)} : null;
 if(!raw || typeof raw!=='object') return null;
 const out={views:one(raw.views),likes:one(raw.likes),comments:one(raw.comments)};
 return out.views||out.likes||out.comments ? out : null;
}
function candidate(raw, index) {
 // seoTitle(검색형)은 폐기. homeTitle 은 편집자가 손으로 고른 한 줄, homeTitles 는 소재당 홈판 후킹형 20개.
 const fields = ['keyword','title','freshnessLabel','summary','summaryAttribution','homeTitle','writingDirection'];
 const strings = Object.fromEntries(fields.map(key => [key,str(raw[key])]));
 const homeTitles = Array.isArray(raw.homeTitles) ? raw.homeTitles.slice(0,20).map(x => str(x,120)).filter(Boolean) : [];
 const officialSources = Array.isArray(raw.officialSources) ? raw.officialSources.slice(0,6).filter(x=>x && typeof x==='object').map(x=>({title:str(x.title,150),url:safeBenchmarkUrl(x.url)})).filter(x=>x.url) : [];
 return {...strings, homeTitles, id:str(raw.id,120) || `candidate-${index}`, category:benchmarkTopic({ ...strings, category:str(raw.category,80), sources:Array.isArray(raw.sources) ? raw.sources.slice(0,30) : [] }), status:['review-now','verify','stale'].includes(raw.status) ? raw.status : 'verify', recommended:raw.recommended === true, priority:number(raw.priority) ?? 0, publishedAt:date(raw.publishedAt), eventAt:date(raw.eventAt), capturedAt:date(raw.capturedAt), reviewedUntil:date(raw.reviewedUntil), officialSources, why:list(raw.why), mustInclude:list(raw.mustInclude), mustAvoid:list(raw.mustAvoid), searchTargets:list(raw.searchTargets).slice(0,6), relatedKeywords:list(raw.relatedKeywords), verificationNeeded:list(raw.verificationNeeded), flags:list(raw.flags), imageGuide:{url:safeBenchmarkUrl(raw.imageGuide?.url),instruction:str(raw.imageGuide?.instruction)}, metrics:{searchVolume:number(raw.metrics?.searchVolume),documentCount:number(raw.metrics?.documentCount),rankingPossibility:'unmeasured',reactionGrowth:number(raw.metrics?.reactionGrowth)}, homefeedExposure:raw.homefeedExposure === 'confirmed' ? 'confirmed' : 'unverified', sources:Array.isArray(raw.sources) ? raw.sources.slice(0,30).filter(x=>x && typeof x==='object').map(source) : []};
}
/*
 * 홈판 흐름 요약(2026-10-06) — 사장님 "오늘의 자주 뜨는 홈판 주제는 없네? · 고수 블로거들을 어떻게 썼고 우리는 어떻게".
 * 수집기(앱 레포 scripts/homefeed-benchmarks-trends.cjs)가 계산해 판에 싣는다 — 화면은 검사만 하고 그대로 그린다.
 */
const int = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : 0);
const story = (raw = {}) => ({ keyword:str(raw.keyword,80), title:str(raw.title,200), category:str(raw.category,40) || '기타', channels:int(raw.channels), homeTitle:str(raw.homeTitle,120) });
export function normalizeTrends(raw) {
 if (!raw || typeof raw !== 'object' || !Array.isArray(raw.categories) || !Array.isArray(raw.topStories)) return null;
 const stats = raw.writing?.stats || {};
 return {
  windowHours:int(raw.windowHours) || 24, from:date(raw.from), to:date(raw.to), posts:int(raw.posts), channels:int(raw.channels),
  categories:raw.categories.slice(0,12).filter(x=>x && typeof x==='object').map(c=>({ category:str(c.category,40) || '기타', posts:int(c.posts), channels:int(c.channels), stories:Array.isArray(c.stories) ? c.stories.slice(0,3).map(story) : [], examples:Array.isArray(c.examples) ? c.examples.slice(0,3).filter(x=>x && typeof x==='object').map(x=>({ title:str(x.title,200), name:str(x.name,80), url:safeBenchmarkUrl(x.url) })).filter(x=>x.title) : [] })),
  topStories:raw.topStories.slice(0,10).filter(x=>x && typeof x==='object').map(story).filter(x=>x.keyword),
  writing:{ basis:str(raw.writing?.basis,40), stats:{ count:int(stats.count), length:{ median:int(stats.length?.median), p25:int(stats.length?.p25), p75:int(stats.length?.p75) }, quoteStart:int(stats.quoteStart), ellipsis:int(stats.ellipsis), question:int(stats.question), exclaim:int(stats.exclaim), number:int(stats.number), colloquial:int(stats.colloquial) }, guide:list(raw.writing?.guide).slice(0,8) },
 };
}
/** 홈판 상위 횟수(2026-10-27 실측 · 어드바이저) — 양의 정수만. */
function topsCount(value) { const n = Number(value); return Number.isInteger(n) && n > 0 && n < 10000 ? n : null; }
/** CI 판이 싣는 블로그별 홈판 상위 횟수 — 실시간 판이 같은 추천 규칙을 쓰게 넘긴다. */
function topBlogsOf(raw) {
 const out = {};
 if (!raw || typeof raw !== 'object') return out;
 for (const [blog, n] of Object.entries(raw).slice(0, 5000)) { const c = topsCount(n); if (c && /^[a-z0-9_-]{1,60}$/.test(blog)) out[blog] = c; }
 return out;
}
export function normalizeBenchmarkBoard(raw) {
 if (!raw || raw.schemaVersion !== 1 || !Array.isArray(raw.candidates) || !Array.isArray(raw.sources)) throw new Error('벤치마크 데이터 형식을 확인하지 못했습니다.');
 if (!date(raw.generatedAt)) throw new Error('마지막 수집 시각을 확인하지 못했습니다.');
 // 출처 · 카드 상한 1,000(2026-10-06) — 300이면 출처 786곳 중 300곳 · 추천 791장 중 300장만 보였다. 판 생성기 MAX_CARDS 와 같은 값.
 const sources = raw.sources.slice(0,1000).filter(x=>x && typeof x==='object').map(source);
 return {schemaVersion:1,generatedAt:date(raw.generatedAt),attemptedAt:date(raw.attemptedAt),status:['fresh','partial','stale'].includes(raw.status) ? raw.status : 'partial',sources,sourceCount:sources.length,collectedPostCount:sources.filter(s=>s.status==='ok').reduce((sum,s)=>sum+s.postCount,0),candidates:raw.candidates.slice(0,1000).filter(x=>x && typeof x==='object').map(candidate),trends:normalizeTrends(raw.trends),homefeedTopBlogs:topBlogsOf(raw.homefeedTopBlogs)};
}
export function benchmarkView(board, now = Date.now()) {
 const isOld = (value) => !value || now - Date.parse(value) > MAX_AGE || Date.parse(value) > now + 5*60*1000;
 const stale = board.status === 'stale' || isOld(board.generatedAt);
 const candidates = board.candidates.map(c => {
  const old = stale || isOld(c.capturedAt);
  // 사람이 검토한 작성안은 검토 만료 시각이 지나면 별을 내리고 다시 확인 대상으로 돌린다
  const reviewExpired = Boolean(c.reviewedUntil) && !(Date.parse(c.reviewedUntil) > now);
  const status = old ? 'stale' : reviewExpired && c.status === 'review-now' ? 'verify' : c.status;
  // 작성 안내는 AI 가 지은 카드에만 있다(2026-10-10 하드코딩 폐기) — 별은 소재 근거(이유 · 출처 · 제목)로만 정한다
  const qualified = !old && !reviewExpired && c.status === 'review-now' && c.why.length > 0 && c.sources.some(s=>s.url) && (c.homeTitles.length > 0 || Boolean(c.homeTitle));
  return {...c,status,recommended:c.recommended && qualified};
 }).sort((a,b)=>Number(b.recommended)-Number(a.recommended) || b.priority-a.priority);
 return {...board,stale,candidates};
}
export function filterBenchmarks(items, {category='전체',status='all',query=''} = {}) {
 const q = query.trim().toLocaleLowerCase();
 const soloQuery=soloSearchKey(q);
 return items.filter(c=>{
  if(category!=='전체'&&c.category!==category)return false;
  if(status!=='all'&&!(status==='recommended'?c.recommended:c.status===status))return false;
  if(!q)return true;
  const text=`${c.keyword} ${c.title} ${c.summary} ${c.relatedKeywords.join(' ')}`.toLocaleLowerCase();
  return text.includes(q)||(c.category===SOLO_TOPIC&&!!soloQuery&&soloSearchKey(text).includes(soloQuery));
 });
}
