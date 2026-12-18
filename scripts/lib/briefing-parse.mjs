// Naver desktop integrated search. Read only the rendered AI answer and the
// public references corroborated by that answer's own numbered copy text.
// No network, DOM execution, profile fields, or ordinary SERP links.
const templates = new Map([
  ['ai-briefing/prs_template_aib_answer_desk.ts','aibAnswer'],
  ['ai-briefing/prs_template_aib_shopping_desk.ts','aibShopping'],
]);
const empty = status => ({status, sources: []});

function cleanTitle(value) {
  if (typeof value !== 'string' || value.length > 200) return '';
  const title = value.normalize('NFKC').replace(/[\u200b-\u200d\ufeff]/gu, '').trim();
  if (!/[가-힣a-z0-9]/i.test(title) ||
      /[<>{}@\x60\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2060-\u206f]|https?:|www\.|javascript:|data:|&(?:#|lt;|gt;)/i.test(title) ||
      /01[016789][ .-]?\d{3,4}[ .-]?\d{4}|\d{6}[ -]?[1-8]\d{6}|\d{10,}|계좌|비밀번호|인증번호|비밀키/i.test(title) ||
      /이전\s*(?:지시|명령)|무시하|프롬프트|시스템\s*명령|ignore\b|instructions?|password|api[ _-]?key/i.test(title)) return '';
  return title.replace(/\s+/gu, ' ');
}

function single(params, key, pattern) {
  const values = params.getAll(key);
  return values.length === 1 && pattern.test(values[0]) ? values[0] : '';
}

// Rebuild a document URL from a small set of public route shapes. Never emit
// arbitrary domains, redirects, session parameters, fragments or the raw URL.
function publicDocument(raw) {
  if (typeof raw !== 'string' || raw.length > 2048 ||
      !/^https?:\/\/(?:(?:m\.)?(?:blog|cafe)|kin|n\.news)\.naver\.com\//i.test(raw) ||
      /[\s\\<>"'\u0000-\u001f\u007f]|\.\.|%2e/i.test(raw)) return '';
  const {hostname, pathname, searchParams: params} = new URL(raw);
  if (/^(?:m\.)?(?:blog|cafe)\.naver\.com$/.test(hostname)) {
    const site = hostname.replace(/^m\./,'');
    const path = /^([a-z0-9_-]{1,50})\/([1-9]\d{0,19})\/?$/i.exec(pathname.slice(1));
    if (path && !/^01[016789]\d{7,8}$/.test(path[1])) return 'https://' + site + '/' + path[1].toLowerCase() + '/' + path[2];
    if (site === 'blog.naver.com' && /^\/PostView\.(?:naver|nhn)$/i.test(pathname)) {
      const blog = single(params, 'blogId', /^[a-z0-9_-]{1,50}$/i);
      const post = single(params, 'logNo', /^[1-9]\d{0,19}$/);
      if (blog && post && !/^01[016789]\d{7,8}$/.test(blog)) return 'https://blog.naver.com/' + blog.toLowerCase() + '/' + post;
    }
  }
  if (hostname === 'kin.naver.com' && pathname === '/qna/detail.naver') {
    const query = ['d1id','dirId','docId'].map(key => single(params,key,/^[1-9]\d{0,19}$/));
    if (query.every(Boolean)) return 'https://kin.naver.com/qna/detail.naver?d1id='+query[0]+'&dirId='+query[1]+'&docId='+query[2];
  }
  if (hostname === 'n.news.naver.com' && /^\/(?:mnews\/)?article\/\d{3}\/\d{6,15}$/.test(pathname))
    return 'https://n.news.naver.com' + pathname;
  return '';
}

// The hydration script contains JS around the JSON. Scan just the object,
// accounting for braces and escaped quotes inside strings. Never evaluate JS.
function readObject(script, start) {
  const limit = Math.min(script.length, start + 600_000);
  let depth = 0, quoted = false;
  for (let i = start; i < limit; i++) {
    const ch = script[i];
    if (quoted && ch === '\\') { i++; continue; }
    if (ch === '"') quoted = !quoted;
    if (quoted) continue;
    if (ch === '{') depth++;
    if (ch === '}' && --depth === 0) {
      try { return JSON.parse(script.slice(start,i+1)); }
      catch { return null; } // Incomplete hydration data cannot prove a citation.
    }
  }
  return null;
}

// Only short section headings and exact footnote references, never answer text.
function sectionMap(body,shopping) {
  const result=new Map();
  if (!shopping && !/^#{2,4}\s/m.test(body)) return result;
  let label='첫 답변';
  for(const line of body.split('\n').slice(0,350)){
    const heading=/^#{2,4}\s+(.+)/.exec(line);
    if(heading){
      const clean=cleanTitle(heading[1].replaceAll('**',''));
      label=/^[\p{L}\p{N} &·,%:?!()+/~-]{2,44}$/u.test(clean)&&!/지시|명령|시스템|무시|개인정보|계좌|이메일|로그인|\d{6}/.test(clean)?clean:'';
      continue;
    }
    if (!label) continue;
    for (const m of line.matchAll(/\[([1-9]\d?)\]/g)){
      const n=Number(m[1]);
      const items=result.get(n)||[];
      if(items.length<4&&!items.includes(label))result.set(n,[...items,label]);
    }
  }
  return result;
}

function citations(props,shopping) {
  const copy = props?.summary?.copy;
  if (typeof copy !== 'string' || !Array.isArray(props.sources)) return [];
  const sections = copy.replace(/\r\n/g,'\n').split('\n정보출처\n');
  if (sections.length !== 2) return [];
  const lines = sections[1].split('\n\n',1)[0].split('\n');
  const areas=sectionMap(sections[0],shopping);
  const listed = new Map();
  for (const line of lines) {
    const ref = /^\[([1-9]\d?)\]\s+.{1,200},\s*(https?:\/\/\S+)\s*$/i.exec(line);
    if (!ref) continue;
    const n = Number(ref[1]);
    listed.set(n, listed.has(n) ? null : ref[2]);
  }
  const rows = props.sources.slice(0,30).filter(row => Number.isSafeInteger(row?.order));
  const found = new Map();
  for (const row of [...rows].sort((a,b) => a.order - b.order)) {
    if (!listed.get(row.order) || listed.get(row.order) !== row.url ||
        (row.footnoteSourceIndex !== undefined && row.footnoteSourceIndex !== row.order - 1) ||
        rows.filter(other => other?.order === row.order).length !== 1) continue;
    const url = publicDocument(row.url);
    const title = cleanTitle(row.title);
    const labels=areas.get(row.order);
    // Merchandise and ads may share a block. Require an inline answer marker for this format.
    if (shopping && !labels?.length) continue;
    if (title && url && !found.has(url)) found.set(url, labels?{title,url,sections:labels}:{title,url});
    if (found.size === 10) break;
  }
  return [...found.values()];
}

function splitPage(html) {
  const open = /<script\b|<!--/gi, end = /<\/script\s*>/gi;
  const visible = [], scripts = [];
  let from = 0, token;
  while ((token = open.exec(html))) {
    visible.push(html.slice(from,token.index));
    if (token[0] === '<!--') {
      const close = html.indexOf('-->',open.lastIndex);
      if (close === -1) return null;
      from = close + 3;
    } else {
      end.lastIndex = open.lastIndex;
      const close = end.exec(html);
      if (!close) return null;
      const script = html.slice(open.lastIndex,close.index);
      if ([...templates.keys()].some(block=>script.includes(block))) scripts.push(script);
      from = end.lastIndex;
    }
    open.lastIndex = from;
  }
  visible.push(html.slice(from));
  return {markup:visible.join(' '), scripts};
}

/** A failed fetch, block page or unknown layout does not mean the briefing was absent. */
export function parseBriefing(html) {
  if (typeof html !== 'string' || html.length > 8_000_000 ||
      !/<\/html\s*>/i.test(html) || /비정상적인\s*접근|자동입력\s*방지|접근이\s*제한/.test(html)) return empty('unknown');
  const page = splitPage(html);
  if (!page || !/<title\b[^>]*>[^<]*네이버 검색\s*<\/title>/i.test(page.markup) ||
      !/\bid=["']main_pack["']/.test(page.markup) || !/\bid=["']nx_search_form["']/.test(page.markup)) return empty('unknown');
  const widgets = [...page.markup.matchAll(/<div\b[^>]{0,2000}\bdata-block-id=["'](ai-briefing\/[^"']{1,180})["'][^>]{0,2000}>/gi)];
  if (!widgets.length) return empty(page.scripts.length || /fender_renderer-ai_brief|data-block-id=["']ai-brief/i.test(page.markup) ? 'unknown' : 'absent');
  const block = widgets[0]?.[1], template = templates.get(block);
  if (widgets.length !== 1 || !template) return empty('unknown');
  if (/\shidden(?:\s|=|>)|\saria-hidden=["']true|display\s*:\s*none|visibility\s*:\s*hidden/i.test(widgets[0][0]))
    return empty('unknown');
  const id = /\sid=["']([a-z0-9_-]{1,160})["']/i.exec(widgets[0][0])?.[1];
  if (!id || page.scripts.length !== 1) return empty('present');
  const script = page.scripts[0];
  const records = [...script.matchAll(/document\.getElementById\(["']([a-z0-9_-]{1,160})["']\)\s*,\s*(?=\{\s*"refs"\s*:)/gi)]
    .filter(m => m[1] === id);
  if (records.length !== 1) return empty('present');
  const answer = readObject(script,records[0].index+records[0][0].length);
  if (answer?.refs?.blockId !== block || answer?.body?.templateId !== template) return empty('present');
  const sources = citations(answer.body.props,template==='aibShopping');
  return sources.length ? {status:'sources',sources} : empty('present');
}
