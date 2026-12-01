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
function hasQuote(title: string): boolean {
  // [2026-09-17] 작은따옴표를 빠뜨리고 있었다. 실측에서 탈락한 홈판 제목
  //   "가난한 집 냉장고에 꼭 쌓여있다는 '이것'"
  // 처럼 한국어 제목은 정체를 '이것'·'그 사람' 으로 감출 때 작은따옴표를 쓴다.
  return /["“”].{2,}["“”]/.test(title) || /[‘'].{1,}[’']/.test(title);
}

/**
 * Two terms standing in opposition (lecture device ④ 대조): negation pairing, state transition, or a numeric gap.
 * "~인 줄 알았는데" lives in hasExpectationReversal and "8년 만에" in hasTimeGap — they are separate devices.
 */
function hasContrast(title: string): boolean {
  if (/(아니고|아니라|아닌|없이|없어도|빠진|말고|대신|보다|안 \S|못 \S)/.test(title)) return true;
  if (/(\d+\s*년 전|하루도|떠나는|끝내고|앞둔|넘기 전|\S기 전|\S 전 )/.test(title)) {
    return true;
  }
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
  return /\d+\s*(?:년|개월|달|주|일|시간)\s*만(?:에|의)?(?![가-힣])/.test(title);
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
    || /(이것|그것|이 사람|그 사람|이 제품|이 음식|이 습관)/.test(title);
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
 * The lecture's five devices (홈판 1탄 16~21), by name. Ellipsis is not one of them — the lecture never
 * teaches it — so it no longer counts here even though it appeared in many published titles.
 */
function detectHookSignals(t: string): string[] {
  if (!t) return [];
  return [
    hasExpectationReversal(t) && '예상 뒤집기',
    hasCategoryIdentity(t) && '결론 차단',
    hasTimeGap(t) && '시간 간격',
    hasContrast(t) && '대조',
    hasQuote(t) && '인용',
  ].filter((label): label is string => typeof label === 'string');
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
      `후킹 구조 부족 — 예상 뒤집기·결론 차단·시간 간격·대조·인용 중 ${signals.length}개`
      + `(최소 ${MIN_HOOK_SIGNALS}개 필요${signals.length > 0 ? `, 현재: ${signals.join('·')}` : ''})`,
    );
  }

  return issues;
}
