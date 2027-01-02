/**
 * [2026-09-03 live 224399815476] Sentence-style headings ("출발 전엔 개화와 혼잡을 따로 봐야 해요")
 * kept slipping through the prompt contract; the generator only warned. For search-driven modes
 * (seo / custom / mate / business / homefeed) a heading is a noun phrase or a short question, so
 * offending titles are rewritten once by the engine the user selected (the same route the
 * paraphrase analysis uses — never another vendor's key).
 * [2027-01-02 owner] Affiliate was excluded for its first-person voice; 207 of 256 saved headings ended like speech and the owner
 * asked for the name at the end instead (얼룩이 앉아도 눈이 덜 가는 색 “블랙”), so shopping headings are mended as well.
 *
 * [2026-09-04 measured, 24 posts] Homefeed was excluded outright because its contract allows
 * sentence signposts ("이 조건에서 갈립니다"). The measurement says the allowance became the rule:
 * SEO produced 0 sentence-style headings out of 44, while homefeed ran 4/7, 4/6, 4/5, 3/5. So homefeed kept a
 * minority and only the excess was rewritten into noun phrases.
 * [2026-12-09 R16] That rewrite is gone for homefeed: the owner's R16 prompt writes every homefeed heading as a
 * sentence that carries a reversal or a new fact, and the noun-label rewrite was one of the places that turned such
 * headings back into short tags. Homefeed keeps every sentence-style heading; only broken fragments are repaired.
 *
 * Pure parts (prompt / parse / validate) are unit-tested; the network call is injected.
 */
import { isSentenceStyleHeadingTitle } from '../contentBodyTransforms.js';

const MAX_TITLE_CHARS = 26;

export interface HeadingLike {
  readonly title?: unknown;
  readonly content?: unknown;
}

/**
 * [2026-09-09] 사진 모드(image-narrative)도 제외한다.
 *
 * 9/3 에 문장형 소제목을 걷어낸 것은 검색형 글(seo·custom·mate·business) 이야기였다.
 * 사진 글은 사장님이 정반대를 요청했다 — "소제목도 내 경험과 어우러져 문장형으로,
 * 끝맺음은 정확하거나 여운이 남게". 명사 라벨("근포땅굴 도착")이 성의 없어 보인다는 지적이다.
 * 지금은 사진 글이 buildNarrativeContent 를 타서 이 보정기를 지나지 않지만,
 * 나중에 경로가 합쳐져도 사진 글 소제목을 되돌리지 않도록 여기서 못박는다.
 */
export function isHeadingRepairEligibleMode(mode: unknown): boolean {
  const value = String(mode || '').trim();
  if (value === 'image-narrative') return false;
  return value.length > 0;
}

/** Spoken endings the search-mode check lets through ("순하거든요", "손이 자꾸 가요"). Things whose name ends in 요 are not speech. */
export function endsLikeTalk(title: string): boolean {
  const cleaned = String(title || '').trim().replace(/[.!?~\s]+$/u, '');
  if (/(?:담요|필요|수요|중요|주요|개요|동요|민요)$/u.test(cleaned)) return false;
  return /[가-힣](?:요|죠)$/u.test(cleaned) || isSentenceStyleHeadingTitle(cleaned);
}

const isAffiliate = (mode: unknown): boolean => String(mode || '').trim() === 'affiliate';

/** Sentence-style headings a mode may keep. Homefeed keeps a minority; search modes keep none. */
export function sentenceStyleAllowance(mode: unknown, total: number): number {
  const count = Math.max(0, Math.floor(total));
  return String(mode || '').trim() === 'homefeed' ? count : 0;
}

/** A homefeed heading this long is a sentence with a demonstrative ("이 조건에서 …"), never a clipped fragment. */
const HOMEFEED_FRAGMENT_MAX_CHARS = 12;

/**
 * [2026-09-04 measured] 3 of 8 SEO posts opened with a fragment heading — "의 출발점", "의 핵심",
 * "세 가지" — the model dropped the keyword it was told not to repeat and left the tail. A lone
 * particle token ("… 의 …") or a title under 4 characters cannot be a heading; it takes the same
 * rewrite as a sentence-style title.
 */
const LONE_PARTICLE_TOKEN_RE = /(^|\s)(의|은|는|이|가|을|를|과|와|도|에|로|에서|부터|까지)(\s|$)/u;

/** A title that is nothing but a count ("세 가지") lost the noun the count belonged to. */
const BARE_QUANTIFIER_RE = /^(한|두|세|네|다섯|여섯|일곱|여덟|아홉|열|\d+)\s*(가지|곳|개|군데|단계|줄|번)$/u;

export function isFragmentHeadingTitle(title: string): boolean {
  const cleaned = String(title || '').trim();
  if (cleaned.length === 0) return false;
  return cleaned.length < 4 || LONE_PARTICLE_TOKEN_RE.test(cleaned) || BARE_QUANTIFIER_RE.test(cleaned);
}

export function collectSentenceStyleHeadingIndexes(headings: readonly HeadingLike[]): number[] {
  return headings
    .map((heading, index) => ({ index, title: String(heading?.title || '').trim() }))
    .filter(({ title }) => title.length > 0 && (isSentenceStyleHeadingTitle(title) || isFragmentHeadingTitle(title)))
    .map(({ index }) => index);
}

/**
 * Which headings this mode actually sends for a rewrite. Fragments always go — no mode wants
 * "의 출발점" (a homefeed heading longer than a short fragment is a sentence and stays). Sentence-style titles go only
 * beyond the mode's allowance, earliest kept first; homefeed's allowance is every heading.
 */
export function selectHeadingRepairTargets(headings: readonly HeadingLike[], mode: unknown): number[] {
  const titled = headings.map((heading, index) => ({ index, title: String(heading?.title || '').trim() }));
  const homefeed = String(mode || '').trim() === 'homefeed';
  const fragments = titled
    .filter(({ title }) => title.length > 0 && isFragmentHeadingTitle(title) && (!homefeed || title.length <= HOMEFEED_FRAGMENT_MAX_CHARS))
    .map(({ index }) => index);
  const sentences = titled
    .filter(({ title }) => title.length > 0 && (isAffiliate(mode) ? endsLikeTalk(title) : isSentenceStyleHeadingTitle(title)) && !isFragmentHeadingTitle(title))
    .map(({ index }) => index);
  const excess = sentences.slice(sentenceStyleAllowance(mode, titled.length));
  return [...fragments, ...excess].sort((a, b) => a - b);
}

export function buildHeadingRepairPrompt(titles: readonly string[], keyword: string, mode?: unknown): string {
  const list = titles.map((title, index) => `${index + 1}. ${title}`).join('\n');
  const isHomefeed = String(mode || '').trim() === 'homefeed';
  if (isAffiliate(mode)) return [
    '다음은 쇼핑 글의 소제목인데 본문처럼 말끝("~이에요", "~해요", "~거든요")으로 끝나 눈에 안 걸린다. 말끝을 떼고 다시 써라.',
    '- 벌어지는 일이나 궁금한 것을 앞에, 그 주인공(색, 부품, 종류)의 이름을 맨 뒤에 놓는다. 예: "블랙은 얼룩이 앉아도 눈이 덜 가는 색이에요" → "얼룩이 앉아도 눈이 덜 가는 색 “블랙”"',
    '- 이름을 따옴표(“ ”)로 묶는 것은 많아야 둘이다. 나머지는 따옴표 없이 이름씨로 끝낸다. 예: "장갑 낀 손으로 여닫는 벨크로 덮개"',
    `- 뜻은 그대로. 새 정보를 보태지 않는다. 8~${MAX_TITLE_CHARS + 4}자. 번호와 순서를 지킨다.`,
    '- 출력은 JSON 배열 하나만: ["소제목1", "소제목2", ...]. 소제목 안의 따옴표는 “ ” 만 쓴다.',
    '',
    list,
  ].join('\n');
  return [
    '다음은 블로그 글의 소제목인데 문장처럼 끝나거나 앞이 잘려("의 출발점"처럼 조사로 시작) 소제목으로 어색하다. 각각을 다시 써라.',
    isHomefeed
      ? `- 형식: 명사구 또는 짧은 질문형(예: "계약 전에 볼 세 가지", "이사 당일엔 뭐가 먼저?"). 12~${MAX_TITLE_CHARS}자.`
      : `- 형식: 명사구 또는 짧은 질문형(예: "출발 전 개화·혼잡 확인", "당일치기와 1박 중 어느 쪽?"). 12~${MAX_TITLE_CHARS}자.`,
    '- "~해요", "~합니다", "~돼요", "~입니다" 같은 서술어로 끝내지 않는다.',
    isHomefeed
      ? '- 피드에서 읽히는 글이다. "개요·정리·총정리·알아보기·결론" 같은 검색 목차형 라벨을 쓰지 않는다. 독자가 겪는 상황이나 갈리는 지점이 그대로 보이게 한다.'
      : (keyword ? `- 메인 키워드 "${keyword}" 는 자연스러울 때만 넣고 억지로 넣지 않는다.` : ''),
    '- 뜻은 그대로. 새 정보를 보태지 않는다. 번호와 순서를 지킨다.',
    '- 출력은 JSON 배열 하나만: ["소제목1", "소제목2", ...]',
    '',
    list,
  ].filter(Boolean).join('\n');
}

export function parseHeadingRepairResponse(raw: string, expectedCount: number, mode?: unknown): string[] | null {
  const text = String(raw || '').trim();
  const start = text.indexOf('[');
  const end = text.lastIndexOf(']');
  if (start < 0 || end <= start) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
  if (!Array.isArray(parsed) || parsed.length !== expectedCount) return null;
  const titles = parsed.map((value) => String(value || '').replace(/^\s*\d+[.)]\s*/, '').replace(/[.!?。]+$/u, '').trim());
  const valid = titles.every((title) => title.length >= 4 && title.length <= MAX_TITLE_CHARS + 4 && !(isAffiliate(mode) ? endsLikeTalk(title) : isSentenceStyleHeadingTitle(title)) && !isFragmentHeadingTitle(title));
  return valid ? titles : null;
}

export interface HeadingRepairDeps {
  readonly complete: (prompt: string) => Promise<string>;
  readonly log?: (message: string) => void;
}

/** Returns a new content object with sentence-style headings rewritten; the original on any failure. */
export async function repairSentenceStyleHeadings<T extends { headings?: readonly HeadingLike[] }>(
  content: T,
  options: { readonly mode?: unknown; readonly keyword?: string },
  deps: HeadingRepairDeps,
): Promise<T> {
  if (!isHeadingRepairEligibleMode(options.mode)) return content;
  const headings = Array.isArray(content?.headings) ? content.headings : [];
  const indexes = selectHeadingRepairTargets(headings, options.mode);
  if (indexes.length === 0) return content;
  const titles = indexes.map((index) => String(headings[index]?.title || '').trim());
  const log = deps.log ?? (() => undefined);
  try {
    const raw = await deps.complete(buildHeadingRepairPrompt(titles, String(options.keyword || '').trim(), options.mode));
    const repaired = parseHeadingRepairResponse(raw, titles.length, options.mode);
    if (!repaired) {
      log(`[HeadingRepair] ⚠️ 응답을 쓸 수 없어 원래 소제목 유지 (${titles.length}개)`);
      return content;
    }
    const nextHeadings = headings.map((heading, index) => {
      const position = indexes.indexOf(index);
      return position < 0 ? heading : { ...heading, title: repaired[position] };
    });
    indexes.forEach((index, position) => log(`[HeadingRepair] ✏️ "${titles[position]}" → "${repaired[position]}"`));
    return { ...content, headings: nextHeadings };
  } catch (error) {
    log(`[HeadingRepair] ⚠️ 선택 엔진 호출 실패 — 원래 소제목 유지: ${(error as Error)?.message || error}`);
    return content;
  }
}
