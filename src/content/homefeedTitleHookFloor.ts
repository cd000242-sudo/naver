/**
 * Homefeed title hook floor.
 *
 * Root cause this addresses: the 248-line hook playbook
 * (prompts/title/homefeed/base.prompt — click psychology, 20% reversal, conclusion
 * withholding) is only loaded by generateTitleOnlyPatch, which fires only when
 * computeHomefeedTitleCriticalIssues finds a defect. Measured on 37 published
 * homefeed posts: 13 (35%) passed that gate with zero issues, so the playbook never
 * ran for them. "No defect" meant "no hook".
 *
 * This floor is deliberately STRUCTURAL, not a word list. A word list is gameable and
 * has already failed here: because 'valueTriggers' contains '의외', two published
 * titles simply opened with "의외로" and passed. A title clears this floor only when
 * two terms actually stand in opposition, a real quote is carried, or the conclusion
 * is withheld — and never when the title ends by summarizing its own information.
 *
 * Verified against the 37 published titles before wiring: the 11 that fail are exactly
 * the bland ones, and all 4 judged hooked pass. No false positives.
 *
 * [2026-12-01] The detected devices are the five the owner teaches in the lecture (홈판 1탄):
 * 예상 뒤집기 · 결론 차단(범주로 가림) · 시간 간격 · 대조 · 인용. Question words (왜 · 누구 · 정체 ·
 * 무엇일까) and the ellipsis are not lecture devices and no longer count.
 */

/** A real quoted fragment, not a stray quote mark. */
export function hasQuote(title: string): boolean {
  // [2026-09-17] 작은따옴표를 빠뜨리고 있었다. 실측에서 탈락한 홈판 제목
  //   "가난한 집 냉장고에 꼭 쌓여있다는 '이것'"
  // 처럼 한국어 제목은 정체를 '이것'·'그 사람' 으로 감출 때 작은따옴표를 쓴다.
  return hasDoubleQuote(title) || /[‘'].{1,}[’']/.test(title);
}

/** A real double-quoted fragment. Single-quote emphasis ('이것') is not a quotation and is excluded. */
export function hasDoubleQuote(title: string): boolean {
  return /["“”].{2,}["“”]/.test(title);
}

/** The text inside each double-quoted span of a title (single-quote emphasis excluded). */
export function extractHomefeedDoubleQuotes(title: string): string[] {
  return Array.from(String(title || '').matchAll(/["“”]([^"“”]{1,200})["“”]/g), (m) => m[1].trim()).filter(Boolean);
}

/**
 * The title with its quoted fragments removed. A quote hook repeats a word on purpose ("비가 오네요"…비가 올린 글),
 * so word-repetition checks look only at the text outside the quotes.
 */
export function stripHomefeedQuotedText(title: string): string {
  return String(title || '').replace(/(?:["“”][^"“”]*["“”]|[‘'][^‘’']*[’'])/g, ' ');
}

/**
 * Two terms standing in opposition (lecture device ④ 대조): negation pairing, state transition, or a numeric gap.
 * "~인 줄 알았는데" lives in hasExpectationReversal and "8년 만에" in hasTimeGap — they are separate devices.
 */
function hasContrast(title: string): boolean {
  if (/(아니고|아니라|아닌|없이|없어도|빠진|말고|대신|보다|안 \S|못 \S)/.test(title)) return true;
  // [2026-12-08] "A vs B" — the two sides of a split reaction ("골든걸 그 자체!" vs "너무 말랐다").
  if (/(?<![a-z])vs\.?(?![a-z])/i.test(title)) return true;
  if (/(\d+\s*년 전|하루도|떠나는|끝내고|앞둔|넘기 전|\S기 전|\S 전 )/.test(title)) {
    return true;
  }
  // [2026-12-08] A leading shock number is one device, not two: the numeric gap below is not counted again for a
  // title that already opens with 숫자 충격 ("3점슛 5개 넣은 …" cleared the two-device floor on numbers alone).
  if (hasNumberShock(title)) return false;
  // `만(?!에)` — "8년 만에" is the time-gap device, not a numeric contrast. `배(?!우)` — "40대 배우" is the
  // category device, not a "배" (times) unit; counting it here made one phrase score two devices.
  const digits = title.match(/\d+/g) ?? [];
  return digits.length >= 2 && /(만(?!에)|억|원|개|위|배(?!우)|%|kWh)/.test(title);
}

/**
 * Lecture device ① 예상 뒤집기: the title overturns a premise the reader takes for granted
 * ("~인 줄 알았는데", "정작", "알고 보니"). The body has to deliver the reversal.
 */
function hasExpectationReversal(title: string): boolean {
  return /(줄 알았|줄로 알|줄만 알|인 줄|정작|알고\s*보니|했더니|하더니)/.test(title);
}

/**
 * Lecture device ③ 시간 간격: a verified gap written as a number ("8년 만에", "3개월 만의 복귀").
 * The number must come from the material — an unverified "8년" is a lie, not a device (the prompt and the
 * source checks enforce that; this only recognises the shape).
 */
function hasTimeGap(title: string): boolean {
  // [2026-12-08] Games, rounds, tries, seasons and innings are gaps too ("10경기 만에 터진 첫 골"). Minutes and seconds are durations, not gaps.
  return /\d+\s*(?:년|개월|달|주|일|시간|경기|회|번|시즌|이닝|라운드)\s*만(?:에|의)?(?![가-힣])/.test(title);
}

/**
 * Units a leading number may carry for 숫자 충격, each guarded against the common nouns that merely start with the
 * same syllable ("1세대", "3회차", "2원칙", "5명품"). A rank ("2위 싸움") is not a quantity, size, amount, age or
 * span, so 위 is not a unit here.
 */
const SHOCK_UNITS = [
  '만\\s*[원명]', '천원', '억', '조(?!건|합|직|사|치|언|각|항|별)', '원(?!래|인|칙|본|문|조|서)', '%',
  '명(?!단|품|예|칭|령|문|확|백|작|소)', '경기(?!장|도|침체|부양)', '회(?!차|사|장|의|원|계|담|식)',
  '골(?!프|목|든|짜|절|동|반|치|방|판)', '점(?!검|심|령|포|유|거|원|화)', '승(?!리|부|인|객|용|차|강|진|격|계)',
  '패(?!턴|션|스|키|널|치|드|러)', '배(?!우|경|달|송|터리|려)', '세(?!대|금|상|계|무|기)', '살(?!인|림|아|피|리|해|균|충)',
  'kg', 'km', 'kWh', '개(?!월|선|발|인|막|최|봉|별|념|통|조|입|정|설|방|척|판|요|시|운|량|화|성)',
].join('|');
const NUMBER_SHOCK = new RegExp(`^(?:["“‘'「]\\s*)?\\d[\\d,.]*\\s*(?:${SHOCK_UNITS})(?![가-힣]*\\s*만(?:에|의))`);

/**
 * Lecture-adjacent device 숫자 충격: the title OPENS with a number that carries its unit ("17만원 …", "18세 …",
 * "\"100억 쓰고 9위\"…"). Calendar numbers (2026년, 12월 5일, 7월31일) and bare numbers are not shock, and a
 * leading "N경기 만에" is the time-gap device, so it is not counted twice.
 */
function hasNumberShock(title: string): boolean {
  return NUMBER_SHOCK.test(title.trim());
}

/**
 * Lecture device ② 결론 차단: the name is replaced by a category ("그 배우", "40대 배우", "이것").
 * 홈판 40% vs 미진입 23% — 1.77x in the owner's own measurement.
 *
 * This is NOT the interrogative title. A title that hides WHO or WHY behind a category noun is the device;
 * a title that ASKS "왜 · 누구의 · 정체는 · 무엇일까 · 뭘까" is the question form the lecture says not to write
 * (질문형 4% vs 아닌 제목 14%). Question words therefore never count here, whatever else the title carries.
 */
function hasCategoryIdentity(title: string): boolean {
  // 지시대명사 은폐('이것'·'그 사람')도 같은 축이다 — 이름을 안 주고 범주만 준다.
  return /(여배우|남배우|배우|여가수|남가수|가수|아이돌|연예인|개그맨|모델|톱스타|제작진|\d+대\s*\S{1,4}(배우|가수|남자|여자))/.test(title)
    || hasConcealedIdentity(title);
}

const HANGUL_START = '(?<![가-힣])';
const HANGUL_END = '(?![가-힣])';
const CONCEALED_IDENTITY_PATTERNS: readonly RegExp[] = [
  // "이것" / "그것" as a whole word (optional particle) — "이것저것" is a different word.
  new RegExp(`${HANGUL_START}(?:이것|그것)(?:은|는|이|가|을|를|도|만|까지|부터|의|에|으로|로|과|와|보다|처럼|이라|이란)?${HANGUL_END}`, 'g'),
  new RegExp(`${HANGUL_START}[이그] (?:사람|제품|음식|습관)`, 'g'),
  new RegExp(`${HANGUL_START}[이그]\\s(?:차|선수|아이돌|드라마|영화|노래|브랜드|가게|회사)(?:는|가|를|의|도|만|에|로|와|과|랑)?${HANGUL_END}`, 'g'),
  new RegExp(`${HANGUL_START}[이그]\\s(?:팀|감독|곡|식당|기업|신인|앱|폰)(?:은|이|을|의|도|만|에|으로|과|이랑)?${HANGUL_END}`, 'g'),
  new RegExp(`\\d+대\\s*\\S{0,4}(?:배우|가수|남자|여자)|${HANGUL_START}(?:[이그]|한)\\s(?:여배우|남배우|배우|여가수|남가수|가수|아이돌|연예인|개그맨|모델|톱스타)`, 'g'),
];

function concealedIdentitySpans(text: string): string[] {
  return CONCEALED_IDENTITY_PATTERNS.flatMap((pattern) => Array.from(text.matchAll(pattern), (m) => m[0]));
}

/**
 * [2026-12-08] The name is explicitly held back: "이것", "그 사람", "이 차", "이 선수", "40대 배우", "한 배우".
 * Narrower than hasCategoryIdentity (a bare "배우" in "배우 출신 감독" hides nothing), so only this one may excuse
 * a title for leaving out the keyword. "이 차이" is not "이 차": a particle must follow, and the particle set differs
 * by whether the noun ends in a vowel (차 → 가·는·를) or a consonant (팀 → 이·은·을). "이 / 그" must START a word —
 * "구단이 선수를" is a subject particle followed by a noun, not "이 선수".
 */
export function hasConcealedIdentity(title: string): boolean {
  return concealedIdentitySpans(title).length > 0;
}

/**
 * True when the WHOLE phrase is a concealed-identity word ("이것", "그 사람", "이 선수가") — nothing else left over.
 * A single-quoted span that passes this is emphasis; "이것을 먹으면 큰일난다" is a statement and does not.
 */
export function isConcealedIdentityPhrase(phrase: string): boolean {
  const text = String(phrase || '').trim();
  const spans = concealedIdentitySpans(text);
  if (spans.length === 0) return false;
  return !/[\p{L}\p{N}]/u.test(spans.reduce((rest, span) => rest.replace(span, ''), text));
}

/**
 * [2026-12-08] 끊어 읽기: the title stops at "…" and the rest is withheld until the click.
 * Counted as a 결론 차단 only in two narrow forms — a DOUBLE-quote hook ("당사자의 말"…누가, 어떤 상황에서: the cut
 * after a closing quote ties the quote to its speaker; single-quote emphasis + "…" is not counted again) or a closing phrase after the cut ("~에 생긴 일", "결국 이렇게 됐다",
 * "~한 사람은", "~의 시작"). An ellipsis on its own, or one followed by a plain summary, is still not a device.
 */
function hasCutReading(title: string): boolean {
  const parts = title.split(/(?:…|\.{2,})/);
  if (parts.length < 2) return false;
  const tail = parts.slice(1).join(' ').trim();
  if (tail.replace(/\s/g, '').length < 4) return false;
  if (hasDoubleQuote(title) && /["”」]\s*(?:…|\.{2,})/.test(title)) return true;
  return /(?:에|에게|한테)\s*(?:생긴|벌어진|일어난)\s*일|결국\s*(?:이렇게|이런)|한\s*사람은|의\s*시작(?![가-힣])/.test(tail);
}

const SUMMARY_TAILS = [
  '정리', '현황', '포인트', '확정', '정보', '목록', '일정',
  '총정리', '기준표', '모음', '안내', '요약', '내역', '비교', '근황',
] as const;

/** The title ends by summarizing its own content, leaving no reason to click. */
function isSummaryShaped(title: string): boolean {
  return SUMMARY_TAILS.some((tail) => title.endsWith(tail));
}

/**
 * Returns hook-floor shortfalls for a homefeed title. Empty array = floor cleared.
 *
 * An empty title returns no shortfall on purpose: that is
 * computeHomefeedTitleCriticalIssues' territory, and reporting it twice would double
 * count one defect.
 */
/** 실측 lift 가 1.0 을 넘기 시작하는 장치 개수. 1개는 0.79 로 여전히 불리하다. */
const MIN_HOOK_SIGNALS = 2;

/**
 * 제목이 담은 후킹 장치 개수. 길이 상한을 조건부로 열 때 쓴다 —
 * 후킹이 강한 제목은 길어도 실측상 불리하지 않았다(42~48 1.05배, 48 초과 1.57배).
 */
export function countHomefeedTitleHookSignals(title: string): number {
  return detectHookSignals(String(title || '').trim()).length;
}

/**
 * The lecture's five devices (홈판 1탄 16~21), by name, plus 숫자 충격 (2026-12-08 hook rules). A bare ellipsis is
 * still not a device — the lecture never teaches it; only the two narrow cut-reading forms count (see hasCutReading).
 */
function detectHookSignals(t: string): string[] {
  if (!t) return [];
  return [
    hasExpectationReversal(t) && '예상 뒤집기',
    (hasCategoryIdentity(t) || hasCutReading(t)) && '결론 차단',
    hasTimeGap(t) && '시간 간격',
    hasContrast(t) && '대조',
    hasQuote(t) && '인용',
    hasNumberShock(t) && '숫자 충격',
  ].filter((label): label is string => typeof label === 'string');
}

/** The names of the devices a homefeed title carries, in a fixed order (for score reasons and logs). */
export function listHomefeedTitleHookSignals(title: string): string[] {
  return detectHookSignals(String(title || '').trim());
}

/** 길이 상한을 면제받는 후킹 장치 개수. 3개 이상은 실측 1.88배 구간이다. */
export const STRONG_HOOK_SIGNALS = 3;

export function computeHomefeedTitleHookFloorIssues(title: string): string[] {
  const t = String(title || '').trim();
  if (!t) return [];

  const issues: string[] = [];

  if (isSummaryShaped(t)) {
    issues.push('요약형 종결 — 제목에서 정보가 끝나 클릭 이유가 없음');
  }

  const signals = detectHookSignals(t);

  // [2026-09-17 실측] 장치 개수별 lift(홈판 등장률 ÷ 미진입 등장률):
  //   0개 0.31 / 1개 0.79 / 2개 0.95 / 3개 이상 1.51
  // 1개는 여전히 불리하다. 바닥을 1 → 2 로 올린다. 3개 이상은 프롬프트가 권한다.
  //
  // 이 바닥이 1개였을 때 통과한 실제 사례:
  //   "식당 오픈 전 대기 목격담, 즉흥 먹방 여행은 어디까지 리얼일까"
  //   → hasContrast 의 `\S 전 ` 이 "오픈 전 대기" 에 걸려 '대조' 1개로 통과했다.
  //     실제로는 대조가 아니고, 장치 0개짜리 제목이었다(lift 0.31 구간).
  if (signals.length < MIN_HOOK_SIGNALS) {
    issues.push(
      `후킹 구조 부족 — 예상 뒤집기·결론 차단·시간 간격·대조·인용·숫자 충격 중 ${signals.length}개`
      + `(최소 ${MIN_HOOK_SIGNALS}개 필요${signals.length > 0 ? `, 현재: ${signals.join('·')}` : ''})`,
    );
  }

  return issues;
}
