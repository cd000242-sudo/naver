/**
 * [Phase 3-20/v2.10.166] contentGenerator god file decomposition — keyword prefix + review title.
 *
 * 키워드/제품명 prefix 보장 + review 제목 정제. 모두 pure (console.log only).
 */

import { coversAirportLook, namesKeywordSubject } from './content/keywordTitlePrefixPolicy.js';
import type { StructuredContent } from './contentGenerator';
import { collapseDuplicateLeadingYearTitle } from './contentTitleYearGuard';
import { normalizeTitleWhitespace } from './contentTextHelpers';
import { measureTitleWidth } from './content/titleLengthPolicy.js';

export interface KeywordPrefixOptions {
  homefeed?: boolean;
  /**
   * [SPEC-KEYWORD-ENDGAME Phase 1] 제목 앞 3자 내 메인 키워드 강제.
   * 기존 "토큰이 어디든 있으면 스킵" 조기탈출이 SEO 앞3자 요건을 뚫는 구멍이었다
   * (예: "바꿨더니 효과 본 다이어트 식단" — 토큰 존재하나 선두 아님 → 스킵 → 경고만 뜨고 발행).
   * true면 제목이 키워드로 시작하지 않을 때 조기탈출 없이 재배치 로직을 태운다.
   */
  ensureFront3?: boolean;
  /**
   * [2026-08-05] 결과 제목 길이 상한. 기본 70자.
   *
   * 쇼핑 모드는 상품명이 앞에 붙어 클릭 이유가 뒤로 밀리므로 더 짧은 상한이
   * 필요하다. 다만 이 함수는 SEO·연속발행 제목도 공유하므로 상한을 전역으로
   * 낮추면 그쪽 제목까지 잘린다 — 호출자가 필요할 때만 좁힌다.
   */
  maxLength?: number;
  /**
   * [2026-08-27] 폭 기준 상한. 지정하면 maxLength 대신 이걸 쓴다.
   *
   * 한글은 한 칸, 공백·숫자·영문은 반 칸으로 센다 — 잘림은 글자 수가 아니라 폭으로
   * 정해지기 때문이다(사장님 지적: "글자수가 33자인데? 띄어쓰기는 왜 카운팅하는 거니?").
   *
   * 단위를 나눠 두는 이유: 쇼핑 경로의 45는 **글자 수**로 보정된 값이다. 그걸 폭으로
   * 해석하면 영문 상품명이 훨씬 길어져 판단 문구가 밀린다. 새 단위는 지정한 쪽에만 건다.
   */
  maxWidth?: number;
}

/** 옵션 미지정 시의 제목 길이 상한 (기존 동작 유지). */
const DEFAULT_TITLE_MAX_LENGTH = 70;

/**
 * True when `text` contains a run of consecutive keyword tokens as one phrase
 * (whitespace-insensitive) that is at least two tokens and at least half the keyword,
 * e.g. "이불 세탁 방법" of "가을 이불 세탁 방법". One shared token is ordinary overlap, and a
 * two-token run out of a ten-token product name is not a variant of that product name.
 */
function hasKeywordTokenRun(text: string, keyword: string): boolean {
  const squash = (s: string) => String(s || '').toLowerCase().replace(/\s+/g, '');
  const tokens = String(keyword || '').split(/\s+/).filter((t) => t.length >= 2);
  const haystack = squash(text);
  if (!haystack || tokens.length < 2) return false;
  const minRun = Math.max(2, Math.ceil(tokens.length / 2));
  for (let start = 0; start + minRun <= tokens.length; start += 1) {
    if (haystack.includes(squash(tokens.slice(start, start + minRun).join(' ')))) return true;
  }
  return false;
}

/** 스캐너(mainKeywordPositionScanner)와 동일 기준: 정규화 후 제목 앞 3자 == 키워드 앞 3자. */
function titleStartsWithKeywordFront3(title: string, keyword: string): boolean {
  const norm = (s: string) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const t = norm(title);
  const k = norm(keyword);
  return Boolean(t && k && t.slice(0, 3) === k.slice(0, 3));
}

// An occupation query describes the angle. Only the programme and cohort belong
// in a missing title prefix. Keep the author's spelling when the show is named.
function cohortJobHeadline(title: string, keyword: string): string | undefined {
  const query = /^(나는\s*(?:솔로|solo)|[가-힣a-z]{2,18})\s*(\d{1,3}기)\s+(?:출연진\s+)?직업$/i.exec(keyword);
  if (!query) return undefined;
  const [, show, cohort] = query;
  const existing = title.match(/\d+기(?!업)/g) ?? [];
  if (existing.some(value => value !== cohort)) return title;
  const name = /^(?:나솔|나는\s*(?:솔로|solo))$/i.test(show)
    ? /나솔(?!\s*사계)|나는\s*(?:솔로|solo)(?![a-z])/i
    : new RegExp(show, 'i');
  if (name.test(title)) {
    return existing.length ? title : title.replace(name, value => value + ' ' + cohort);
  }
  if (existing.length) return title.replace(cohort, show + ' ' + cohort);
  return [show, cohort, title].join(' ');
}

export function applyKeywordPrefixToTitle(title: string, keyword: string, options?: KeywordPrefixOptions): string {
  const cleanKeyword = (keyword || '').trim();
  const useWidth = typeof options?.maxWidth === 'number';
  const maxTitleLength = options?.maxWidth ?? options?.maxLength ?? DEFAULT_TITLE_MAX_LENGTH;
  if (!cleanKeyword) return collapseDuplicateLeadingYearTitle((title || '').trim());

  const cleanTitle = collapseDuplicateLeadingYearTitle((title || '').trim());
  if (!cleanTitle) return cleanKeyword;
  if (options?.homefeed && !options.ensureFront3) {
    if (coversAirportLook(cleanKeyword, cleanTitle)) return cleanTitle;
    const headline = cohortJobHeadline(cleanTitle, cleanKeyword);
    if (headline) {
      const size = (value: string) => useWidth ? measureTitleWidth(value) : value.length;
      return size(headline) <= maxTitleLength ? headline : cleanTitle;
    }
    if (namesKeywordSubject(cleanKeyword, cleanTitle)) return cleanTitle;
  }

  // [Phase 1] 앞3자 강제 모드: 이미 선두면 무변경, 아니면 조기탈출 건너뛰고 재배치로 직행.
  const front3Satisfied = titleStartsWithKeywordFront3(cleanTitle, cleanKeyword);
  if (options?.ensureFront3 && front3Satisfied) return cleanTitle;

  // ✅ [2026-02-08] 강화된 중복 방지: 키워드의 모든 토큰이 이미 제목에 포함되어 있으면 접두사 불필요
  //   (ensureFront3 모드에서는 이 조기탈출이 앞3자 구멍이므로 건너뛴다)
  const keywordTokens = cleanKeyword.split(/\s+/).filter(t => t.length >= 2);
  if (!options?.ensureFront3 && keywordTokens.length > 0) {
    const titleLower = cleanTitle.toLowerCase();
    const allTokensPresent = keywordTokens.every(t => titleLower.includes(t.toLowerCase()));
    if (allTokensPresent) {
      console.log(`[applyKeywordPrefix] 키워드 토큰 모두 제목에 포함됨 → 접두사 생략: "${cleanKeyword}" in "${cleanTitle}"`);
      return cleanTitle;
    }
  }

  const escapeRegex = (s: string): string => String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  const normalizeForCompare = (s: string) =>
    String(s || '')
      .trim()
      .replace(/[\s\-–—:|·•.,!?()\[\]{}"']/g, '')
      .toLowerCase();

  const normalizeWhitespace = (s: string): string =>
    String(s || '')
      .replace(/\s+/g, ' ')
      // ✅ [2026-02-24] 숫자 사이 쉼표 보호 (1,000원 등)
      .replace(/(?<!\d)\s*,\s*/g, ', ')
      .replace(/(?<=(?<!\d)\d{1,3}),\s+(?=\d{3}(?!\d))/g, ',')
      .replace(/\s*:\s*/g, ': ')
      .replace(/\s*\|\s*/g, ' | ')
      .trim();

  const stripTrailingKeywordSuffix = (s: string): string => {
    let t = normalizeWhitespace(String(s || ''));
    if (!t) return '';
    const suffixes = [
      /\s*(?:하는\s*)?방법\s*$/,
      /\s*(?:하는\s*)?법\s*$/,
      /\s*요령\s*$/,
      /\s*팁\s*$/,
      /\s*가이드\s*$/,
      /\s*(?:총\s*)?정리\s*$/,
    ];
    for (const rx of suffixes) {
      const next = t.replace(rx, '').trim();
      if (next && next !== t) t = next;
    }
    return t.trim();
  };

  const clampTitleLength = (s: string, maxLen: number): string => {
    // ✅ [2026-02-24] removeDuplicatePhrases 제거 (3중 실행 방지, 순수 길이 제한만)
    const t = collapseDuplicateLeadingYearTitle(normalizeWhitespace(String(s || '')).trim());
    if (!t) return '';
    // [2026-08-27] maxWidth 가 지정된 호출만 폭으로 잰다. 나머지는 예전대로 글자 수다.
    const measure = (v: string) => (useWidth ? measureTitleWidth(v) : v.length);
    if (measure(t) <= maxLen) return t;

    // 예산이 다하는 지점을 글자 자리로 환산한다.
    const budgetIndex = (): number => {
      let used = 0;
      let index = 0;
      for (const ch of t) {
        const next = used + measure(ch);
        if (next > maxLen) break;
        used = next;
        index += ch.length;
      }
      return index;
    };
    const cutAt = budgetIndex();

    // ✅ [2026-02-02] 불완전한 문장 방지: 더 나은 끊김 위치 찾기
    let cut = t.slice(0, cutAt);

    // 1. 완전한 문장 경계 찾기 (구두점)
    const lastPunctuation = Math.max(
      cut.lastIndexOf('!'),
      cut.lastIndexOf('?'),
      cut.lastIndexOf('。'),
      cut.lastIndexOf(')')
    );

    // 2. 한국어 어절 경계 찾기 (조사, 공백)
    const lastSpace = cut.lastIndexOf(' ');

    // 3. 단어 완성 지점 찾기 (쉼표, 콜론)
    const lastDelimiter = Math.max(
      cut.lastIndexOf(','),
      cut.lastIndexOf(':')
      // ✅ [2026-02-24] · 제거 (sanitizeTitleSpecialChars가 이미 제거함 — 사문 코드)
    );

    // ✅ 우선순위: 구두점 > 구분자 > 공백
    const minCutPosition = Math.floor(cutAt * 0.5);  // 최소 절반 이상 유지

    if (lastPunctuation >= minCutPosition) {
      cut = t.slice(0, lastPunctuation + 1);
    } else if (lastDelimiter >= minCutPosition) {
      cut = t.slice(0, lastDelimiter);  // 구분자 자체는 제외
    } else if (lastSpace >= minCutPosition) {
      cut = t.slice(0, lastSpace);
    } else {
      // 적절한 끊김 위치가 없으면 폭 예산이 다하는 자리에서 자르고 끝 정리
      cut = t.slice(0, cutAt);
    }

    // ✅ [2026-02-02 FIX] 끝 정리: 불완전한 문자 제거 (+, &, |, 등)
    return collapseDuplicateLeadingYearTitle(cut.replace(/[\s\-–—:|·•,+&|/\\]+$/g, '').trim());
  };


  const titleNorm = normalizeForCompare(cleanTitle);
  const kwNorm = normalizeForCompare(cleanKeyword);
  if (kwNorm && titleNorm.startsWith(kwNorm)) {
    let rest = cleanTitle.slice(cleanKeyword.length).trim();
    rest = rest.replace(/^[\s\-–—:|·•,]+/, '').trim();

    const kwStem = stripTrailingKeywordSuffix(cleanKeyword);
    const restNormalized = normalizeWhitespace(rest);
    if (kwStem) {
      const candidates = [
        kwStem,
        `${kwStem}법`,
        `${kwStem} 방법`,
        `${kwStem}하는 방법`,
        `${kwStem}하는법`,
        `${kwStem} 요령`,
        `${kwStem} 팁`,
        `${kwStem} 정리`,
      ];
      for (const c of candidates) {
        const rx = new RegExp(`^\\s*${escapeRegex(c)}\\s*`, 'i');
        if (rx.test(restNormalized)) {
          rest = restNormalized.replace(rx, '').trim();
          rest = rest.replace(/^[\s\-–—:|·•,]+/, '').trim();
          break;
        }
      }
    }

    const restNorm = normalizeForCompare(rest);
    if (kwNorm && restNorm.startsWith(kwNorm)) {
      const merged = `${cleanKeyword} ${rest}`.replace(new RegExp(`^${escapeRegex(cleanKeyword)}(?:\\s+${escapeRegex(cleanKeyword)})+`), cleanKeyword).trim();
      return clampTitleLength(merged, maxTitleLength);
    }
    // [2026-09-03 실측] 앞 3자 강제로 검색어를 앞에 붙이면 "9월 꽃구경 국내여행지 주말 하루 비울 때 평창 메밀꽃과…" 처럼
    //   41자 나열이 된다. 검색어 뒤에 상황이 이어질 때는 쉼표로 끊는다(제목 공식 "검색어, 상황"). 이미 구두점·조사로 시작하면 그대로.
    const joiner = options?.ensureFront3 && rest && /^[가-힣A-Za-z0-9]/.test(rest) && !/^(?:은|는|이|가|을|를|의|에|로|와|과|도)\s/.test(rest) ? ', ' : ' ';
    return clampTitleLength(`${cleanKeyword}${rest ? `${joiner}${rest}` : ''}`.trim(), maxTitleLength);
  }

  const removed = cleanTitle.split(cleanKeyword).join(' ').replace(/\s+/g, ' ').trim();
  let rest = removed.replace(/^[\s\-–—:|·•]+/, '').trim();

  /*
   * [2026-09-06 9/6 batch] A near-variant of the keyword already in the title means
   * prefixing duplicates the phrase, and the duplicate remover then chops the sentence.
   *
   *   "가을 이불 세탁 방법" + "여름 이불 세탁 방법, 소재별로 …"
   *     → "가을 이불 세탁 방법 여름 이불 세탁 방법, …" → dedupe → "가을 이불 세탁 방법 여름, …" (shipped at 100)
   *   "다리 공기압 마사지기" + "닥터웰 공기압 마사지기 DR-5180, …"
   *     → "다리 공기압 마사지기 닥터웰 공기압 마사지기 …" (0 → the gate swapped the promise away)
   *
   * A run of consecutive keyword tokens (two or more, at least half the keyword) left after
   * exact-phrase removal is that variant. Leave the title alone: a missed front-3 is a
   * warning, a chopped title is not. Scattered tokens (ENDGAME hole), an exact phrase moved
   * to the front, and long product names sharing only a couple of tokens are unaffected.
   */
  if (hasKeywordTokenRun(rest, cleanKeyword)) {
    console.log(`[applyKeywordPrefix] 검색어 변형구가 이미 제목에 있음 → 접두사 생략: "${cleanKeyword}" in "${cleanTitle}"`);
    return cleanTitle;
  }

  const kwStem = stripTrailingKeywordSuffix(cleanKeyword);
  if (kwStem && rest) {
    const restNormalized = normalizeWhitespace(rest);
    const candidates = [
      kwStem,
      `${kwStem}법`,
      `${kwStem} 방법`,
      `${kwStem}하는 방법`,
      `${kwStem}하는법`,
      `${kwStem} 요령`,
      `${kwStem} 팁`,
      `${kwStem} 정리`,
    ];
    for (const c of candidates) {
      const rx = new RegExp(`^\\s*${escapeRegex(c)}\\s*`, 'i');
      if (rx.test(restNormalized)) {
        rest = restNormalized.replace(rx, '').trim();
        rest = rest.replace(/^[\s\-–—:|·•,]+/, '').trim();
        break;
      }
    }
  }

  const merged = rest ? `${cleanKeyword} ${rest}` : cleanKeyword;
  /*
   * [2026-08-27 사장님 실측] 붙여서 넘칠 바에는 붙이지 않는다.
   *
   * 장동윤 결혼 글의 제목 후보가 전부 52~54자로 나왔다. 셋 다 키워드 접두사
   * "장동윤 김승윤 결혼발표" 로 시작했고, 발행 제목의 "결혼발표"·"결혼 발표" 중복도
   * 거기서 나왔다. 상한을 걸어 보니 이번엔 clamp 가 제목 뒤를 잘라 "누룩 펀딩의 진실"
   * 이 통째로 사라졌다 — 계약은 지켰는데 제목을 잃었다.
   *
   * 접두사는 주제가 빠진 제목을 보완하는 장치다. 그걸 붙이자고 원래 제목을 자르는 건
   * 앞뒤가 바뀐 것이다. 넘치면 원래 제목을 그대로 둔다.
   *
   * 폭으로 잰다 — 한글은 넓고 공백·숫자·영문은 절반이라, 글자 수로 재면 숫자가 섞인
   * 제목이 실제보다 길게 계산된다(사장님 지적).
   */
  const sizeOf = (v: string) => (useWidth ? measureTitleWidth(v) : v.length);
  /*
   * 폭 계약을 받은 경로에서만 생략한다.
   *
   * 쇼핑 경로는 상품명이 제목에 반드시 들어가야 하므로, 넘친다고 접두사를 빼면
   * 상품명이 통째로 사라진다. 거기서는 예전대로 잘라 맞춘다.
   */
  if (useWidth && sizeOf(merged) > maxTitleLength && sizeOf(cleanTitle) <= maxTitleLength) {
    console.log(
      `[applyKeywordPrefix] 접두사를 붙이면 ${sizeOf(merged)}${useWidth ? '폭' : '자'}으로 `
      + `상한(${maxTitleLength})을 넘어 생략: "${cleanTitle}"`,
    );
    return cleanTitle;
  }
  return clampTitleLength(merged, maxTitleLength);
}

export function applyKeywordPrefixToStructuredContent(content: StructuredContent, keyword: string, options?: KeywordPrefixOptions): void {
  const cleanKeyword = (keyword || '').trim();
  if (!content || !cleanKeyword) return;
  // 사용자 지정 제목은 건드리지 않는다 (manualTitleLocked — 라이브 발행 신뢰).
  if ((content as any).manualTitleLocked) return;

  if (content.selectedTitle) {
    content.selectedTitle = applyKeywordPrefixToTitle(content.selectedTitle, cleanKeyword, options);
  }

  if (Array.isArray(content.titleAlternatives)) {
    content.titleAlternatives = content.titleAlternatives
      .map(t => applyKeywordPrefixToTitle(t, cleanKeyword, options))
      .filter(Boolean);
  }

  if (Array.isArray(content.titleCandidates)) {
    content.titleCandidates = content.titleCandidates.map(c => ({
      ...c,
      text: applyKeywordPrefixToTitle(c.text, cleanKeyword, options),
    }));
  }
}

export function sanitizeReviewTitle(title: string, productName: string, options?: { ensureProductPrefix?: boolean }): string {
  const base = String(title || '').trim();
  const prod = String(productName || '').trim();

  if (!base) {
    return prod ? `${prod} 실사용 후기` : '실사용 후기';
  }

  let t = base;

  // ✅ [2026-02-08 완전 재작성] 제목 의미를 파괴하지 않는 최소한의 정제만 수행
  // 기존: 훅 키워드(써보고, 소름, 충격 등)를 무조건 제거 → 제목이 제품명만 남는 문제 발생
  // 수정: 정말 과도한 과장 표현만 제거하고, 창의적 훅 제목은 보존

  // 1. 과도한 감정 과장 단어만 제거 (제목 전체를 파괴하지 않는 수준)
  const excessivePatterns = [
    /[!?]{3,}/g,                    // 연속 느낌표/물음표 3개 이상
    /ㅋ{3,}/g,                       // ㅋㅋㅋ 이상
    /ㅎ{3,}/g,                       // ㅎㅎㅎ 이상
    /\.{4,}/g,                       // .... 4개 이상
  ];
  for (const p of excessivePatterns) {
    t = t.replace(p, '');
  }

  // 2. 기본 정규화
  t = normalizeTitleWhitespace(t);

  // 3. 제목이 너무 짧아졌으면 원본 유지
  if (t.length < 15 && base.length >= 15) {
    t = normalizeTitleWhitespace(base);
  }

  // 4. 제품명 prefix 보장 (1회만)
  // [2026-09-03 생성 실측] 쇼핑은 검색어가 앞에 와야 한다(ensureFront3). 여기서 상품명 앞머리를 붙이면
  //   "닥터웰 종아리 공기압 마사지기 닥터웰 종아리 마사지기 DR-5180 …" 처럼 검색어와 겹쳐 중복 제거기가 제목을 토막 냈다.
  if (prod && options?.ensureProductPrefix !== false) {
    t = applyKeywordPrefixToTitle(t, prod);
  }

  // 5. 완전히 비었을 때만 폴백
  if (!t || t.length < 5) {
    t = prod ? `${prod} 실사용 후기` : (base || '실사용 후기');
  }

  return t;
}
