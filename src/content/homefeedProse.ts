import { userAuthoredPrompt } from '../contentRequestSections.js';

export const HOMEFEED_VOICE = [
  '[퇴고할 때]',
  '한 사람에게 이야기하듯 첫 문장부터 한 목소리로 쓴다. 앞에서 주어가 분명하면 이름과 직함을 문장마다 붙이지 않는다. 존댓말이라면 해요체를 중심으로 쓰고 문장 끝만 번갈아 바꾸지 않는다. 직접 인용과 사용자가 지정한 말투는 그대로 둔다.',
  '“~라는 점이 저는 눈에 들어왔습니다”처럼 감상을 설명하지 말고 무엇이 의외였는지 바로 쓴다. 소제목은 장면이나 사물을 짧게 짚고 첫 문장은 그다음 이야기로 들어간다. 사진에서 확인할 수 없는 감각이나 경험은 보태지 않는다.',
  '직접 인용이 있으면 그 문단에서는 발언을 한 번만 전한다. 바로 앞에서 같은 발언을 간접 화법으로 먼저 말하지 않는다. 인용 전에는 질문이 나온 배경, 뒤에는 그 말이 바꾼 판단 중 필요한 것 하나만 둔다. 시간·기록·소재는 독자의 궁금증에 필요한 만큼만 쓰고 제품 사양표나 전환용 질문은 뺀다.',
  '처음부터 끝까지 문단의 첫 다섯 어절을 비교한다. 같은 인물 이름과 직함이 이어지면 두 번째 문단은 시점이나 행동으로 시작한다. 인물이 바뀌면 이름을 다시 밝힌다. 도입에서 이미 설명한 사건은 첫 소제목에서 재방송하지 않는다. 발언을 소개하는 빈 문장을 빼고 인용문에 화자를 한 번만 표시한다.',
  '도입은 가장 큰 차이를 하나만 보여 주고 멈춘다. 바로 아래 소제목과 같은 결론을 미리 말하거나 어떻게 달라질까요 같은 질문을 달지 않는다. 소제목이 누가 무엇을 했는지 밝혔다면 첫 문장은 기간·대상·비율·다른 사례 중 아직 전하지 않은 정보로 시작한다. 소제목과 본문 첫 두 문장에 같은 내용이 세 번 등장하면 근거가 구체적인 한 문장에만 남긴다.',
  '제출 전 마지막 두 문단을 한 문장씩 대조한다. 같은 발언·기록·계획이 두 번 나오면 날짜나 조건이 더 뚜렷한 쪽에만 담고, 남은 새 사실은 그 옆에 붙인다. 인용문 직전과 직후에 같은 말을 풀어 쓰지 않는다. 끝에는 새 정보가 없으면 문단을 추가하지 않는다.',
].join('\n');

type Prose = {
  bodyPlain?: string; bodyHtml?: string; introduction?: string; conclusion?: string; content?: string;
  headings?: ReadonlyArray<{ title?: string; content?: string; body?: string }>;
};

// Compare only unformatted declarative text. Keep names, negation, dates and quantities intact.
function sentences(text: string): string[] {
  if (text.length > 600 || !/^[가-힣a-zA-Z0-9 ,.]+[다요죠]\.$/.test(text) || /^(출처|자료|사진|기사|참고) /.test(text)) return [];
  return text.split(/(?<=[다요죠]\.) +/);
}

const key = (s: string) => s.replace(/(했|밝혔|였|됐|었|았)(?:다|어요|습니다|죠)\.$/, '$1.');

// A bare team-selection announcement can precede the same plan with a deadline.
// Require the same speaker, evaluation, competition and affirmative announcement in order.
function expandedPlan(short: string, long: string): boolean {
  if (short.length >= long.length) return false;
  const brief = /^([가-힣]{2,12} (?:감독|코치)은) 선수(?:들을|를) 더 파악한 뒤 ([가-힣A-Z]{2,15}) (대표팀|명단)을 (?:꾸릴|확정할) 계획[도을] 밝혔(?:습니다|어요|다)\.$/.exec(short);
  if (!brief) return false;
  const full = /^([가-힣]{2,12} (?:감독|코치)은) (?:평가전|훈련|경기)에서 더 많은 선수를 파악하고,? [가-힣0-9]{1,10}까지 ([가-힣A-Z]{2,15})(?:에 나설)? (대표팀|명단)을 확정하겠다는 계획[을도] 밝혔(?:어요|습니다|다)\.$/.exec(long);
  return !!full && brief.slice(1).every((part,i) => full[i+1] === part);
}

// Only skip a vague lead-in when the very next sentence dates the same tenure explicitly.
function datedTenure(s: string, next?: string): boolean {
  if (!next || !/\d{4}년부터/.test(next)) return false;
  const match = /^([가-힣]{2,6}[이가]) ([가-힣 ]{2,20}[을를]) 맡아온 기간은 (?:길어요|깁니다|길죠)\.$/.exec(s);
  if (!match || /아니|않|없|못|취소|부인|오보|정정/.test(next)) return false;
  return next.includes(match[1] + ' ') && next.includes(match[2] + ' 맡아왔');
}

// A lead-in can disappear only when the next line itself names the same speaker.
// Preserve source, date, location, differing words, and quotation marks verbatim.
function repeatsQuote(line: string, next?: string): boolean {
  if (!next || line.length > 240 || next.length > 600) return false;
  const quote = /^([가-힣]{2,8}(?: (?:감독|코치|선수|대표|배우))?[은는]) (?:“([^“”]+)”|"([^"]+)")라?고 (?:말했|밝혔|전했)(?:어요|죠|습니다|다)\.$/.exec(next);
  if (!quote || !line.startsWith(quote[1] + ' ')) return false;
  const lead = line.slice(quote[1].length + 1);
  if (/^이렇게 말했(?:어요|죠|습니다|다)\.$/.test(lead)) return true;
  const reported = /^([가-힣 ]{8,180}다)고 (?:말했|밝혔|전했)(?:어요|죠|습니다|다)\.$/.exec(lead);
  return !!reported && reported[1] === (quote[2] ?? quote[3]).replace(/\.$/, '');
}

// Elide a subject only within a paragraph, never after an intervening person or quotation.
function varySubject(text: string): string {
  const pair = sentences(text);
  if (pair.length !== 2) return text;
  const speaker = /^([가-힣]{2,8} (?:감독|코치|선수|대표|배우)[은는]) [가-힣 ]{1,48}(?:을|를) (?:밝혔|전했|소개했|공개했|설명했)(?:습니다|어요|죠|다)\.$/.exec(pair[0]);
  if (!speaker || !pair[1].startsWith(speaker[1] + ' ')) return text;
  const rest = pair[1].slice(speaker[1].length + 1);
  if (!/^[가-힣 ]{1,48}(?:도|을|를) (?:밝혔|전했|소개했|공개했|설명했)(?:습니다|어요|죠|다)\.$/.test(rest)) return text;
  return pair[0] + ' ' + rest;
}

function compact(lines: string[]): string[] {
  const groups = lines.map(sentences);
  const kept = groups.map((group,i) => group.filter((s,j) => {
    if (s.length < 20) return true;
    const before = groups[i-1] || [];
    const after = groups[i+1] || [];
    if (datedTenure(s,group[j+1] ?? after[0])) return false;
    const previous = j ? group[j-1] : before[before.length-1];
    if (previous && key(s) === key(previous)) return false;
    return ![...before,...after].some(other => expandedPlan(s,other));
  }));
  return lines.map((line,i) => {
    if (repeatsQuote(line,lines[i+1])) return '';
    const revised = varySubject(groups[i].length === kept[i].length ? line : kept[i].join(' '));
    // Match a polite conditional in first-person narration only, leaving quoted dialogue intact.
    return /^나라면 [^\n.!?"“”‘’]{2,140}(?:요|죠|습니다|니다)\./.test(revised)
      ? '저' + revised.slice(1) : revised;
  });
}

function plain(text?: string) {
  if (!text) return text;
  const parts = text.split(/(\r?\n(?:\r?\n)*)/);
  const lines = compact(parts.filter((_,i) => i%2===0));
  return lines.map((line,i) => line ? (i ? parts[i*2-1] : '')+line : '').join('').replace(/^\s*\n/,'');
}

function html(text?: string) {
  if (!text) return text;
  // No HTML reserialization, no deletion of links, marked spans or image containers.
  return text.replace(/(?:<p>[^<>]+<\/p>)+/gi, block => {
    const values = Array.from(block.matchAll(/<p>([^<>]+)<\/p>/gi), m=>m[1]);
    return compact(values).map(s=>s ? '<p>'+s+'</p>' : '').join('');
  });
}

type OpeningCut = { old: string; replacement?: string };

// Keep the name, person, action and tense when the heading already supplies a modifier.
function repeatedModifier(title: string, text: string): OpeningCut | undefined {
  if (title.length > 90 || /아니|않|못|부인|취소|무산|정정|없었|[?“”]/.test(title)) return;
  const named = /^([가-힣]{2,12}) ('[가-힣a-zA-Z0-9 ]{1,60}'(?:\([가-힣a-zA-Z0-9 ]{1,60}\))?)[은는] ((?:첫|두|세|네|다섯|여섯|일곱|여덟|아홉|열|\d{1,2}) 번째 (?:트랙|곡|순서|작품|무대))(?:이에요|예요|입니다|이다)\.(?=\s|$)/.exec(text);
  if (named) {
    const subject = title.match(/^([가-힣]{2,12})[은는] /);
    if (subject?.[1] !== named[1] || !title.startsWith(subject[0] + named[3])) return;
    const rest = title.slice(subject[0].length + named[3].length);
    if (!/^(?:에 (?:놓였|배치됐|실렸|담겼)(?:어요|습니다|다)|이에요|예요|입니다|이다)?\.?$/.test(rest)) return;
    const ending = named[0].endsWith('이다.') ? '이다.' : '입니다.';
    return { old: named[0], replacement: subject[0] + named[2] + ending };
  }
  const modifier = /^((?:이번|새) [가-힣]{2,12}에서(?:는)? )(?:별도의 )?((?:피처링|반주|대역|게스트|보정|편집|자막) 없이 )([가-힣]{2,10}[이가] [가-힣 ]{2,54}(?:예정이에요|예정입니다|예정이다|했습니다|했어요|했다)\.)(?=\s|$)/.exec(text);
  if (modifier && /^(?:목소리|보컬|노래|연주)(?:는|은) (?:피처링|반주) 없이 (?:담을|녹음할|선보일) 예정(?:이에요|입니다|이다)\.?$/.test(title) &&
    title.includes(' ' + modifier[2]) &&
    title.includes('예정') === modifier[3].includes('예정') && !/않|못|아니|무산/.test(modifier[3])) {
    return { old: modifier[0], replacement: modifier[1] + modifier[3] };
  }
}

// A teaser about an already identified collaboration can move entirely to the first section.
// Require the same work, contributor and action in the title and opening. Never strip speech.
function duplicateTeaser(line: string, title: string, opening: string): boolean {
  const item = /^([가-힣]{2,10}) ('[가-힣a-zA-Z ]{2,70}')[은는] ([가-힣 ]{2,24}[과와] 함께) (작곡했|제작했|녹음했|촬영했|발표했|공개했)(?:는데요|어요|습니다|죠|다)\.$/.exec(line);
  if (!item || !opening.includes(item[1]+' '+item[2]) || !title.includes(item[1])) return false;
  const heading = title.split(item[3]+' ')[1];
  const body = opening.split(item[3]+' ')[1];
  if (!heading || !body || /아니|않았|없었|못했|취소|무산|부인/.test(title+opening)) return false;
  if (heading.startsWith(item[4]) && body.startsWith(item[4])) return true;
  return item[4]==='작곡했' && heading.startsWith('만들었') && body.startsWith('곡을 만들었');
}

// A single shared credit can occur in three different grammatical forms. Transfer
// the album identifier to the lead only when the performer, work and credit agree.
function albumCreditCuts(lines: string[], title: string, opening: string): OpeningCut[] {
  if (lines.length !== 3 || !/^다른 (?:수록곡|곡)에는 어떤 (?:음악가|작곡가|뮤지션)들이 참여했을까요\?$/.test(lines[2])) return [];
  const credit = /^\d{1,3}곡(?:의)? 가사를 ([가-힣]{2,8})[이가] (?:혼자|홀로) 썼(?:어요|습니다|다)\.$/.exec(lines[0]);
  const album = /^((?:정규|미니) \d{1,2}집) (타이틀곡|선공개곡) ('[가-힣a-zA-Z0-9 ]{2,70}')[은는] ((?:해외|국내|국내외) 작곡진[과와]) 함께 작곡했(?:는데요|어요|습니다|다)\.$/.exec(lines[1]);
  if (!credit || !album) return [];
  const [,number,role,work,partners] = album;
  const heading = /^(타이틀곡|선공개곡)[은는] (.+) 함께 만들었(?:어요|습니다|다)\.?$/.exec(title);
  const song = /^(?:[가-힣]{1,4} 번째|\d{1,2}번) (?:트랙|곡) ('[가-힣a-zA-Z0-9 ]{2,70}')에서 ([가-힣]{2,8})[은는] 가사를 쓰고 (.{2,24}) 작곡을 함께했(?:어요|습니다|다)\.(?:\s|$)/.exec(opening);
  if (!heading || heading[1] !== role || heading[2] !== partners || !song ||
      song[1] !== work || song[2] !== credit[1] || song[3] !== partners) return [];
  return [{old:lines[0],replacement:number+'의 '+lines[0]},{old:lines[1]},{old:lines[2]}];
}

function albumVocalCut(title:string, text:string, introduction?:string):OpeningCut | undefined {
  if (!/^피처링 없이 부르고 작곡에는 (?:동료들|음악가들|작곡가들)이 참여(?:해요|합니다|한다)\.?$/.test(title)) return;
  const vocal = /^((?:이번|새) 앨범[은는] )(?:별도의 )?피처링 없이 (([가-힣]{2,8})[이가] 전곡을 (?:소화할|부를) 예정(?:이에요|입니다|이다)\.)(?:\s|$)/.exec(text);
  if (!vocal || !introduction?.split(/\s+/).some(s=>s===vocal[3]+'가'||s===vocal[3]+'이')) return;
  return {old:vocal[0].trimEnd(),replacement:vocal[1]+vocal[2]};
}

// Keep the actual contrast, including who made it. Drop a generic preview only
// when a later section explicitly compares the two cases on the same dimension.
function comparisonPreview(lines:string[], sections:NonNullable<Prose['headings']>, conclusion?:string):OpeningCut[] {
  const old=lines.at(-1) || '';
  const preview=/^두 ([가-힣]{2,8})[이가] 이뤄진 방식에도 차이가 있습니다\.$/.exec(old);
  if (!preview || !lines.slice(0,-1).some(s=>s.includes(preview[1]))) return [];
  const details=sections.slice(1).map(h=>h.content || h.body || '').concat(conclusion || '');
  const lead=lines.slice(0,-1).join(' ');
  const comparison=details.some(section=>section.split(/\r?\n\s*\r?\n/).some(paragraph=>{
    if (!paragraph.includes('두 사례를 비교') || /어렵|어려|못하|못했|않|불가능|이르다|유보|보류|단정/.test(paragraph)) return false;
    if (paragraph.includes(preview[1]+' 방식')) return true;
    // A paraphrase of "how" must explain the contrast and name the same two parties.
    if (!/비교할 때[^.!?\n]{1,100}어떻게/.test(paragraph) || !paragraph.includes('때문')) return false;
    const common=new Set((lead.match(/[가-힣]{3,}/g) ?? []).map(token=>token.replace(/[이가을를은는의]$/,''))
      .filter(token=>token.length>=3 && token!==preview[1] && paragraph.includes(token)));
    return common.size>=2;
  }));
  return comparison ? [{old}] : [];
}

function attributedQuote(text:string):OpeningCut | undefined {
  const pair=/^((?:[가-힣 ,.]{1,120}[다요죠]\. )?한 [가-힣]{2,10}[은는]) 이렇게 (말했(?:습니다|어요|다)\.)\r?\n\r?\n("[^"\r\n]{1,240}"|“[^“”\r\n]{1,240}”)(?=\r?\n|$)/.exec(text);
  if (pair) return {old:pair[0],replacement:pair[1]+' '+pair[3]+'라고 '+pair[2]};
}

function openingCuts(draft:Prose): OpeningCut[] {
  const sections=draft.headings ?? [];
  const cuts = sections.flatMap<OpeningCut>(h=>{
    const old=h.content || h.body;
    if (!old || !h.title || old.length>12000 || h.title.length<10) return [];
    const trimmed = attributedQuote(old) ?? repeatedModifier(h.title, old) ?? albumVocalCut(h.title, old, draft.introduction);
    if (trimmed) return [trimmed];
    const opening=/^([가-힣 ]{10,90}[다요죠]\.)\s+(\S[\s\S]*)$/.exec(old);
    if (!opening || key(opening[1])!==key(h.title.replace(/\.$/,'')+'.')) return [];
    return [{old:opening[1]}];
  });
  const intro=draft.introduction;
  const first=sections[0];
  if (!intro || intro.length>1600 || !first?.title) return cuts;
  const lines=intro.trim().split(/(?<=[다요죠]\.)\s+/);
  if (lines.length<2 || lines.length>5) return cuts;
  const preview=comparisonPreview(lines,sections,draft.conclusion);
  if (preview.length) return [...cuts,...preview];
  const credits=albumCreditCuts(lines,first.title,first.content || first.body || '');
  if (credits.length) return [...cuts,...credits];
  const bridge=lines.at(-1) || '';
  const transition=/^[가-힣 ]{6,72} 어떻게 (?:달라질까요|이어질까요|다를까요|바뀌었을까요)\?$/.test(bridge);
  const teaser=lines.at(transition?-2:-1);
  if (!teaser || teaser===lines[0] || !duplicateTeaser(teaser,first.title,(first.content || first.body || '').split(/\r?\n/)[0])) return cuts;
  return [...cuts,{old:teaser},...(transition?[{old:bridge}]:[])];
}

// Skip edits on ambiguous placements or HTML with inline formatting around a target.
function syncOpeningCuts<T extends Prose>(draft:T):T {
  const cuts=openingCuts(draft);
  if (!cuts.length) return draft;
  const applyCut = (value:string, {old, replacement}:OpeningCut):string => {
    const target=value.includes('<p>') ? old.replace(/\r?\n\r?\n/g,'</p><p>') : old;
    const [prefix,tail,...duplicates]=value.split(target);
    if (tail===undefined || duplicates.length) return value;
    if (replacement) {
      if (prefix && !/(?:\n|<p>)$/.test(prefix)) return value;
      if (tail && !/^(?:\s|<\/p>)/.test(tail)) return value;
      return prefix + replacement + tail;
    }
    if (prefix.endsWith('<p>') && tail.startsWith('</p>')) return prefix.slice(0,-3)+tail.slice(4);
    if (prefix && !/(?:\n|[다요죠]\. |<p>)$/.test(prefix)) return value;
    if (!tail && prefix.endsWith('\n')) return prefix.trimEnd();
    if (prefix.endsWith(' ') && /^\r?\n/.test(tail)) return prefix.slice(0,-1)+tail;
    if (tail.startsWith(' ')) return prefix+tail.slice(1);
    if (/^\r?\n/.test(tail)) return prefix+tail.replace(/^(?:\r?\n){1,2}/,'');
    if ((!tail || tail.startsWith('</p>')) && prefix.endsWith(' ')) return prefix.slice(0,-1)+tail;
    return value;
  };
  // A partially edited summary can leave a dangling question or unmatched markup.
  const apply=(s?:string)=>typeof s==='string' ? cuts.reduceRight(applyCut,s) : s;
  if ([draft.bodyPlain,draft.bodyHtml].some(s=>s && cuts.some(cut=>applyCut(s,cut)===s))) return draft;
  return {...draft, introduction:apply(draft.introduction),bodyPlain:apply(draft.bodyPlain),bodyHtml:apply(draft.bodyHtml),
    content:apply(draft.content),headings:draft.headings?.map(h=>({...h,content:apply(h.content),body:apply(h.body)}))};
}

export function editHomefeedProse<T extends Prose>(draft: T, prompt?: string): T {
  if (userAuthoredPrompt(prompt)) return draft;
  const revised = syncOpeningCuts(draft);
  return {
    ...revised, bodyPlain:plain(revised.bodyPlain), bodyHtml:html(revised.bodyHtml),
    introduction:plain(revised.introduction), conclusion:plain(revised.conclusion), content:plain(revised.content),
    headings:revised.headings?.map(h=>({...h,content:plain(h.content),body:plain(h.body)})),
  };
}
