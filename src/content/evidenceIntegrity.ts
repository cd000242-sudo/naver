export type EvidenceAwareMode = 'seo' | 'homefeed' | 'business' | 'custom' | 'mate';

export interface EvidenceIntegritySource {
  readonly title?: string;
  readonly rawText?: string;
  readonly personalExperience?: string;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface EvidenceIntegrityIssue {
  readonly code: 'UNSUPPORTED_FIRST_PERSON' | 'UNSUPPORTED_CONCRETE_CLAIM';
  readonly message: string;
  readonly examples: readonly string[];
  readonly hard: boolean;
}

export interface EvidenceIntegrityAudit {
  readonly score: number;
  readonly hardFail: boolean;
  readonly issues: readonly EvidenceIntegrityIssue[];
}

const FIRST_PARTY_METADATA_KEYS = [
  'personalExperience',
  'userExperience',
  'firstPartyExperience',
  'firsthandExperience',
] as const;

const FIRST_PERSON_EXPERIENCE_PATTERNS = [
  /(?:제가|저는|저도|나는|내가|나도|우리가|우리도)[^.!?\n]{0,35}(?:직접|써\s*봤|사용해\s*봤|해\s*봤|가\s*봤|먹어\s*봤|다녀\s*왔|구매했|신청해\s*봤|받아\s*봤|겪었|경험했|복용했|비교해\s*봤)/gi,
  /(?:직접\s*(?:써|사용|신청|구매|방문|복용|먹어|해)\s*(?:본|봤|보니)|내돈내산|실사용\s*(?:후기|경험|결과))/gi,
  /(?:한\s*(?:달|주|해)|\d+\s*(?:일|주|개월|달|년))\s*(?:동안\s*)?(?:써|사용|복용|신청|다녀|먹어)[^.!?\n]{0,20}/gi,
] as const;

const CONCRETE_CLAIM_PATTERN = /-?\d[\d,]*(?:\.\d+)?[ \t]*(?:%|퍼센트|원|천원|만원|억원|일|주|개월|달|년|시간|분|초|kg|g|cm|mm|mAh|GB|TB|Hz|점|명|건|회)/gi;

// [2026-11-05] A number never pairs with a unit on the next line ([ \t]* above, not \s*), and phone numbers are
//   contact details, not claims: "010-0000-0201 주소" was read as "-0201 주" (weeks) and capped safety at 35.
const PHONE_NUMBER_PATTERN = /(?<![\d-])0\d{1,2}-\d{3,4}-\d{4}(?![\d-])/g;

function claimsIn(text: string): string[] {
  return unique(String(text || '').replace(PHONE_NUMBER_PATTERN, ' ').match(CONCRETE_CLAIM_PATTERN) || []);
}

function meaningful(value: unknown): string {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  return text.length >= 8 ? text : '';
}

/** [2026-09-04] "1546만5천원"(자료) 과 "1546만5000원"(본문) 이 다른 주장으로 갈려 안전 점수를 35 로 끌어내렸다 — 천 단위 표기를 맞춘다. */
function normalizeClaim(value: string): string {
  return value.toLowerCase().replace(/[,\s]/g, '').replace(/(\d+)천원/g, (_m, n: string) => `${n}000원`);
}

/** A bare year ("2026년") is context, not a fabricated figure, when the year appears anywhere in the material. */
function isYearGroundedInText(claim: string, groundingText: string): boolean {
  const match = /^(\d{4})\s*년$/.exec(claim.trim());
  // 올해 연도는 앱이 프롬프트에 오늘 날짜를 넣어 주므로 자료에 없어도 조립된 문맥이다("2026년 9월 2일" 의 2026).
  return !!match && (groundingText.includes(match[1]) || Number(match[1]) === new Date().getFullYear());
}

function unique(values: readonly string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

/**
 * [2026-07-29 신설, 2026-07-30 분리 export] 근거 메타 노출 금지 — 라이브 실측
 * (224357080956): "현재 자료에는 ~가 제시되지 않았으므로 안내할 수 없어요" 류
 * 근거 메타 서술이 본문에 노출돼 독자가 이탈했다. 근거 게이트는 내부 판단
 * 규칙이지 독자용 문장이 아니다. FINAL CONTRACT(일반 모드)와 쇼핑커넥트
 * finalContract 양쪽에서 공유한다.
 */
export function buildEvidenceMetaLeakRule(): string {
  return `- 자료의 존재·부족·범위를 독자에게 말하지 않는다. "제공된 문구", "현재 자료에는", "원문에 특정되지 않", "확인되지 않았습니다", "이 숫자만으로는" 같은 근거 메타 서술을 본문에 쓰지 않는다. 모르는 항목은 조용히 생략하거나, 필요하면 "공식 안내에서 확인하는 게 정확합니다" 한 번으로만 처리한다.
- [2026-09-03 라이브 224399815476] 자료 목록 자체를 서술하지 않는다: "검색 결과에는 2025년 9월 17일에 작성된 글도 남아 있습니다", "~글에는 ~이 등장합니다" 처럼 자료의 작성일·개수·출처를 나열하는 문단은 통째로 금지. 자료는 읽고 소화해서 사실만 쓴다.
- 남의 글을 중계하지 않는다: "후기에서는", "~라는 후기도 있어", "현장 후기의 관찰이므로", "~라고 소개됐습니다". 사실은 사실로 말하고, 변동 가능한 것은 "출발 전 확인" 한 줄로 묶는다.
- "~인지가 기준이에요", "~인지를 보면 됩니다" 같은 추상 판정문으로 문단을 닫지 않는다. 판단은 구체 행동으로 쓴다(예: "이동이 1시간 넘으면 당일치기 대신 1박으로").`;
}

export function hasExplicitFirstPartyEvidence(source?: EvidenceIntegritySource | null): boolean {
  if (!source) return false;
  if (meaningful(source.personalExperience)) return true;

  const metadata = source.metadata || {};
  for (const key of FIRST_PARTY_METADATA_KEYS) {
    if (meaningful(metadata[key])) return true;
  }

  // [2026-08-05] 후킹 도입부에 적힌 실제 경험도 1차 경험으로 인정한다.
  //   hookHint 는 프롬프트에 들어가 본문에 반영되는데 인정 경로에는 없어서,
  //   사용자가 후킹란에 진짜 경험을 적을수록 본문 1인칭이 "근거 없음"으로
  //   하드 실패하는 자기모순이 있었다(앱이 시키는 대로 쓰면 감점되는 구조).
  //   단, 무조건 인정하면 수사적 훅("이 시간에 검색하셨다면…")만으로 1인칭이
  //   글 전체에서 열려 체험 날조 license 가 된다. 그래서 **내용 기준**으로 —
  //   출력을 감점할 때 쓰는 것과 같은 패턴(FIRST_PERSON_EXPERIENCE_PATTERNS)이
  //   훅 안에서 매치될 때만 근거로 센다. 같은 잣대라야 대칭이 맞는다.
  const hookHint = meaningful((source as { hookHint?: unknown }).hookHint);
  if (hookHint && FIRST_PERSON_EXPERIENCE_PATTERNS.some((pattern) => {
    pattern.lastIndex = 0;
    return pattern.test(hookHint);
  })) {
    return true;
  }

  return /===\s*(?:작성자|사용자)\s*직접\s*(?:사용|경험)\s*메모\s*===/i.test(String(source.rawText || ''));
}

export function collectUnsupportedFirstPersonClaims(
  text: string,
  firstPartyEvidenceAvailable: boolean,
): string[] {
  if (firstPartyEvidenceAvailable) return [];
  const matches: string[] = [];
  for (const pattern of FIRST_PERSON_EXPERIENCE_PATTERNS) {
    pattern.lastIndex = 0;
    matches.push(...(text.match(pattern) || []));
  }
  return unique(matches).slice(0, 5);
}

export function collectUnsupportedConcreteClaims(text: string, groundingText: string): string[] {
  const claims = claimsIn(text);
  if (claims.length === 0) return [];

  const groundedClaims = new Set(claimsIn(groundingText).map(normalizeClaim));
  const grounding = String(groundingText || '');
  return claims
    .filter((claim) => !groundedClaims.has(normalizeClaim(claim)) && !isYearGroundedInText(claim, grounding))
    .slice(0, 8);
}

export function collectSupportedConcreteClaims(text: string, groundingText: string): string[] {
  const claims = claimsIn(text);
  if (claims.length === 0) return [];

  const groundedClaims = new Set(claimsIn(groundingText).map(normalizeClaim));
  return claims.filter((claim) => groundedClaims.has(normalizeClaim(claim)));
}

export function auditEvidenceIntegrity(input: {
  readonly title?: string;
  readonly body: string;
  readonly groundingText?: string;
  readonly firstPartyEvidenceAvailable?: boolean;
}): EvidenceIntegrityAudit {
  const text = `${input.title || ''}\n${input.body || ''}`.trim();
  const unsupportedFirstPerson = collectUnsupportedFirstPersonClaims(
    text,
    input.firstPartyEvidenceAvailable === true,
  );
  const unsupportedConcrete = collectUnsupportedConcreteClaims(text, input.groundingText || '');
  const issues: EvidenceIntegrityIssue[] = [];

  if (unsupportedFirstPerson.length > 0) {
    issues.push({
      code: 'UNSUPPORTED_FIRST_PERSON',
      message: '사용자 직접 경험 근거 없이 작성자 체험을 주장했습니다.',
      examples: unsupportedFirstPerson,
      hard: true,
    });
  }
  if (unsupportedConcrete.length > 0) {
    issues.push({
      code: 'UNSUPPORTED_CONCRETE_CLAIM',
      message: '입력 자료에서 확인되지 않는 수치·기간·금액 표현이 있습니다.',
      examples: unsupportedConcrete,
      hard: true,
    });
  }

  const penalty = unsupportedFirstPerson.length * 35 + unsupportedConcrete.length * 18;
  return {
    score: Math.max(0, 100 - penalty),
    hardFail: issues.some((issue) => issue.hard),
    issues,
  };
}

/**
 * [2026-11-05] Business branch of the last-position contract. The old line ("전환 문구보다 정보
 * 정확성과 근거 구분을 우선한다") pushed the closing contact guidance out of the post; accurate
 * information and a clear next step do not conflict.
 */
function buildBusinessModeRule(operatorVoice: boolean): string {
  const voiceRule = operatorVoice
    ? `
- 업체 본인 블로그다. 업체 메모에 적힌 범위 안에서는 운영자 시점("저희", "상담 오시면 먼저 ~를 여쭙니다")을 쓸 수 있다. 손님 체험·후기는 만들지 않는다.`
    : '';
  return `- 독자가 판단하는 데 필요한 사실·조건·한계를 먼저 제공하고, 마지막 소제목에서 다음 행동 하나(채널·시간·준비할 것)를 분명히 안내한다. 정확한 정보와 문의 안내는 충돌하지 않는다.
- 제목이 던진 질문·숫자·조건·방법은 도입부 첫 3~5문장 안에서 직접 답한다. 근거로 답할 수 없는 약속은 제목에서 뺀다.${voiceRule}`;
}

export function buildEvidenceAndIntentFinalContract(
  source: EvidenceIntegritySource,
  mode: EvidenceAwareMode,
  options?: { usesIssueStorySkeleton?: boolean; operatorVoice?: boolean },
): string {
  const firstParty = hasExplicitFirstPartyEvidence(source);
  const grounded = String(source.rawText || '').trim().length >= 50;
  const evidenceRule = firstParty
    ? '- 사용자 직접 경험 메모가 있다. 메모에 적힌 행동·기간·결과만 1인칭으로 쓰고 빈칸은 만들지 않는다.'
    : '- 사용자 직접 경험 메모가 없으므로 작성자가 써봤다·가봤다·신청했다·받았다는 1인칭 체험을 만들지 않는다. 다만 판단·조사·정리·권유는 1인칭으로 쓴다(체험만 금지). "제가 직접~", "제가 ~해 봤는데"는 조사에도 쓰지 않는다.';
  const groundingRule = grounded
    ? '- 입력 자료에서 확인되는 사실만 사용한다. 자료의 제3자 경험은 출처를 구분해 요약하고 작성자 경험으로 바꾸지 않는다.'
    : `- 근거 자료가 부족하다. 확정 사실처럼 채우지 말고 판단 기준·확인 순서·공식 확인처 중심으로 쓴다.
- 이때 제목은 근거 없이 답할 수 없는 약속(정체 공개·숫자 충격·내부자 정보·확인 방법)을 걸지 않는다. 답을 못 줄 제목이면 그 제목을 버린다.`;
  const metaLeakRule = buildEvidenceMetaLeakRule();
  // [2026-08-04] The issue-story skeleton used to allow one "왜 그런지 알아볼게요" announcement, and this contract carried the
  // allowance last so it would not be re-locked. [2026-12-01] Lecture 홈판 1탄 84~86 rejects both the news lead and the
  // announcement, so the skeleton and this contract now say the same thing: the hidden subject and the key event show up within
  // the first 3~5 sentences, with no "최근 ○○가 화제입니다" opening and no 진행 안내 예고.
  const homefeedPayoffRule = options?.usesIssueStorySkeleton
    ? `- 제목이 숨긴 정체와 핵심 사건은 도입부 첫 3~5문장 안에서 직접 공개한다. "최근 ○○가 화제입니다" 같은 뉴스 리드로 열지 않고 "알아볼게요" 류 진행 안내 예고도 쓰지 않는다. 본문은 미루지 않고 순서대로 답을 준다.`
    // [2026-09-17 실측 보정] 홈판 1,283편의 답 위치는 제목 유형에 따라 갈렸다.
    //   정체를 감춘 제목 → 본문 8~20%(중앙값 12%) / 대상이 드러난 제목 → 10~36%(중앙값 20%)
    // 전자는 도입 3~5줄과 사실상 같지만, 후자까지 3~5문장으로 묶으면 홈판에 못 간 글의
    // 패턴(앞에서 다 풀어버림)이 된다. homefeed/base.prompt 의 TITLE PAYOFF 와 같은 기준이다.
    : `- 제목이 던진 질문·숫자·정체·방법은 본문에서 직접 답한다. 제목에서 정체를 감췄으면 도입부 첫 3~5문장 안에서 답하고, 대상이 이미 드러나 있으면 본문 앞 10~36% 구간 안에서 답한다. 확인 절차 안내로 답을 대체하지 않는다.`;
  const modeRule = mode === 'homefeed'
    ? `- 첫 화면은 과장된 감정어가 아니라 독자가 겪을 법한 구체 상황과 이 글에서 얻을 한 가지로 멈추게 한다.
${homefeedPayoffRule}
- 저장·댓글·공유를 모두 요구하지 않는다. 내용상 가장 자연스러운 행동 이유가 있을 때 하나만 남긴다.
- 작은 장면은 입력 자료에서 관찰 가능한 장면이거나 독자 상황이어야 하며, 작성자의 가짜 회상 장면이면 안 된다.`
    : mode === 'seo' || mode === 'mate'
      ? `- 검색 의도에 대한 짧은 답을 먼저 주고 조건·예외·절차·확인처로 깊이를 더한다.
- 제목이 던진 질문·숫자·조건·방법은 도입부 첫 3~5문장 안에서 직접 답한다. 근거로 답할 수 없는 약속은 제목에서 뺀다.
- 메인 키워드는 제목과 본문에 의미상 필요한 만큼만 쓴다. 제목 첫 3글자, 밀도, 소제목 반복을 맞추기 위한 문장 삽입은 금지한다.
- 숫자나 표가 없더라도 정확한 답이 우선이다. 표·체크리스트는 비교나 절차를 실제로 더 명확하게 만들 때만 쓴다.`
      : mode === 'business'
        ? buildBusinessModeRule(options?.operatorVoice === true)
        : `- 독자가 판단하는 데 필요한 사실·조건·한계를 먼저 제공한다.
- 제목이 던진 질문·숫자·조건·방법은 도입부 첫 3~5문장 안에서 직접 답한다. 근거로 답할 수 없는 약속은 제목에서 뺀다.
- 전환 문구보다 정보 정확성과 근거 구분을 우선한다.`;

  return `[EVIDENCE AND INTENT FINAL CONTRACT]
이 블록과 충돌하는 앞선 규칙은 무효이며, 숫자 채우기·키워드 밀도·가짜 체험·감정어 개수를 맞추지 않는다.
${evidenceRule}
${groundingRule}
${metaLeakRule}
- 숫자·날짜·인용·명단은 팩트 규율 6(WRITER GROUNDING 정본)을 따른다. 구체성이 필요하면 실제 조건, 대상, 순서, 예외를 쓴다.
- 사람다운 문장은 감탄사나 추임새가 아니라 구체적 맥락, 판단 이유, 한계, 다음 확인 행동으로 만든다.
${modeRule}`;
}

export function buildTitleEvidenceFinalContract(
  source: EvidenceIntegritySource,
  mode: string,
): string {
  const firstPartyRule = hasExplicitFirstPartyEvidence(source)
    ? '- 사용자 직접 경험 메모에 적힌 범위에서만 1인칭 행동·기간·결과를 제목에 사용할 수 있다.'
    : '- 사용자 직접 경험 메모가 없으므로 써보니·가봤더니·신청해보니·내돈내산·사용 기간·가족 반응을 제목에 만들지 않는다.';
  const modeRule = mode === 'homefeed'
    ? '- 홈판 제목은 과장된 감정어나 집단 반응 대신 독자의 구체 상황·차이·판단 기준 중 하나를 보여준다.'
    : mode === 'affiliate'
      ? '- 쇼핑 제목은 확인된 제품명과 구매 판단 기준을 보여준다. 제3자 리뷰를 작성자 실사용으로 바꾸지 않는다.'
      : '- 검색 제목은 질문에 대한 답·조건·방법·대상 중 실제 본문이 설명할 요소를 보여준다.';

  return `[TITLE EVIDENCE FINAL CONTRACT]
이 블록은 제목 프롬프트와 제목 공식보다 우선하며, 충돌하는 앞선 예시와 규칙은 무효다.
${firstPartyRule}
- 입력 자료에 정확히 있는 숫자·연도·금액·고유명사만 사용한다. 같은 연도나 핵심어를 중복하지 않는다.
- 메인 주제는 자연스러운 위치에 한 번 드러내고 제목 맨 앞이나 첫 3글자로 강제하지 않는다.
- 서브키워드 개수를 맞추거나 단어를 나열하지 않는다. 독자가 한 번에 이해하는 자연스러운 문장을 우선한다.
- 본문이 증명하지 못하는 충격·반전·비밀·손실·집단 반응·최신성은 약속하지 않는다.
${modeRule}`;
}
