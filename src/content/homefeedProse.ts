import { userAuthoredPrompt } from '../contentRequestSections.js';

export const HOMEFEED_VOICE = [
  '[퇴고할 때]',
  '한 사람에게 이야기하듯 첫 문장부터 한 목소리로 쓴다. 앞에서 주어가 분명하면 이름과 직함을 문장마다 붙이지 않는다. 존댓말이라면 해요체를 중심으로 쓰고 문장 끝만 번갈아 바꾸지 않는다. 직접 인용과 사용자가 지정한 말투는 그대로 둔다.',
  '“~라는 점이 저는 눈에 들어왔습니다”처럼 감상을 설명하지 말고 무엇이 의외였는지 바로 쓴다. 소제목은 장면이나 사물을 짧게 짚고 첫 문장은 그다음 이야기로 들어간다. 사진에서 확인할 수 없는 감각이나 경험은 보태지 않는다.',
  '직접 인용이 있으면 그 문단에서는 발언을 한 번만 전한다. 바로 앞에서 같은 발언을 간접 화법으로 먼저 말하지 않는다. 인용 전에는 질문이 나온 배경, 뒤에는 그 말이 바꾼 판단 중 필요한 것 하나만 둔다. 시간·기록·소재는 독자의 궁금증에 필요한 만큼만 쓰고 제품 사양표나 전환용 질문은 뺀다.',
  '처음부터 끝까지 문단의 첫 다섯 어절을 비교한다. 같은 인물 이름과 직함이 이어지면 두 번째 문단은 시점이나 행동으로 시작한다. 인물이 바뀌면 이름을 다시 밝힌다. 도입에서 이미 설명한 사건은 첫 소제목에서 재방송하지 않는다. 발언을 소개하는 빈 문장을 빼고 인용문에 화자를 한 번만 표시한다.',
  '제출 전 마지막 두 문단을 한 문장씩 대조한다. 같은 발언·기록·계획이 두 번 나오면 날짜나 조건이 더 뚜렷한 쪽에만 담고, 남은 새 사실은 그 옆에 붙인다. 인용문 직전과 직후에 같은 말을 풀어 쓰지 않는다. 끝에는 새 정보가 없으면 문단을 추가하지 않는다.',
].join('\n');

type Prose = {
  bodyPlain?: string; bodyHtml?: string; introduction?: string; conclusion?: string; content?: string;
  headings?: ReadonlyArray<{ content?: string; body?: string }>;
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

export function editHomefeedProse<T extends Prose>(draft: T, prompt?: string): T {
  if (userAuthoredPrompt(prompt)) return draft;
  return {
    ...draft, bodyPlain:plain(draft.bodyPlain), bodyHtml:html(draft.bodyHtml),
    introduction:plain(draft.introduction), conclusion:plain(draft.conclusion), content:plain(draft.content),
    headings:draft.headings?.map(h=>({...h,content:plain(h.content),body:plain(h.body)})),
  };
}
