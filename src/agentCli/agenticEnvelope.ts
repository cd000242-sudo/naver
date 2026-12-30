// Agentic envelope — turns a one-shot API prompt into an autonomous-reasoning task.
//
// Why: codex `exec` and claude `-p` are agent loops, but a "write this, output JSON"
// prompt makes them answer in a single pass — same prompt, bigger bill. This envelope
// wraps the existing prompt (which already carries the persona, materials, and quality
// rubric) so the CLI runs its OWN internal loop: analyze -> draft -> self-critique vs the
// embedded rubric -> revise until it passes -> emit ONLY the final JSON.
//
// Mode-aware: each content mode (홈판/SEO/쇼핑/사진) has a different goal, so the self-critique
// is told what to obsess over for that mode — the upgrade must beat the base prompt per mode,
// not just generically.
//
// [2026-09-02] Grounding is restated inside the loop itself: the CLI runs with every tool blocked,
// so each revise pass can only add facts from memory. The self-critique now checks that every
// number/date/org/product/procedure exists in the supplied materials, and the revise step is told
// to drop or narrow rather than invent. Form rule, not a word list.
//
// Contract preserved: the final message must be a single JSON object so the app's existing
// safeParseJson / quality gates keep working. The iteration happens inside one subscription
// call, so request count (and rate-limit pressure) does not increase.

/**
 * Recommended hard deadline for an agentic run — internal iteration is slower than one-shot.
 * [2026-09-03 self-run 20:15] 360s killed every Claude Code post twice in a row (retry included).
 * Measured on the same runner/env/args: a 12K-char prompt answers in 144s on the CLI's default
 * model; the app's real prompt is ~3-4x that and the body is 3,000자, so 360s was below the
 * normal completion time, not a safety net. A timeout must sit above the honest run time.
 */
export const AGENTIC_TIMEOUT_MS = 900_000;

// Mode-specific focus injected into the self-critique step. Keyed by the app's PromptMode
// (plus 'photo' for the image-narrative path). Unknown modes fall back to no focus block.
const MODE_FOCUS: Record<string, string> = {
  homefeed: `이 글의 목적은 네이버 "홈피드 노출"입니다. 자기비평에서 다음을 특히 끌어올리세요.
   - 첫 문장이 제목의 장면·숫자·당사자 발언으로 열렸는가 — "헷갈리기 쉽다·흐릿할 수 있다"처럼 독자의 기분을 말하며 열지 않았는가
   - "상황 + 판단"이 입력 근거에 맞는가 — 사용자 경험 메모가 없으면 작성자 체험을 만들지 않았는가
   - 봇 같은 상투어·AI 티가 0에 가까운가 (사람이 직접 쓴 글로 읽혀야 함)
   - 감정어보다 구체 맥락·판단 이유·한계가 살아 있는가
   - 짧은 단락과 변별된 소제목을 지키되 댓글·저장·공유를 기계적으로 모두 요구하지 않았는가
   - [소제목] 명사 딱지가 아니라 반전·새 사실이 담긴 문장인가 — 소제목만 위에서 아래로 읽었을 때
     기사 순서가 아니라 한 줄기로 이어지는가. 항목 나열로 읽히면 피드에서 스크롤이 지나간다
   - 표·목록, 의례적인 감상과 억지 질문을 걷어냈는가. 같은 발언을 풀어 쓰고 다시 인용하지 않았는가. 마지막 장면이나 결과가 선명한가
   - [소제목] 검색어를 앞에 접두로 박은 소제목이 0건인가 ("○○ 조건", "○○ 방법 정리" 형태)
   - [소제목] 만능 라벨("달라진 ○○", "꼭 챙겨야 할 ○○", "총정리", "마무리")이 0건인가`,
  seo: `이 글의 목적은 네이버 "검색 노출(SEO)"입니다. 자기비평에서 다음을 특히 끌어올리세요.
   - 제목과 첫 화면에서 검색 질문의 답과 적용 조건이 분명한가
   - 키워드 횟수·앞배치보다 검색 의도를 충족하는 정보와 소제목 구조를 우선했는가
   - 입력에 있는 근거·조건·예외를 정확히 쓰고, 없는 실경험·수치를 만들지 않았는가
   - 팩트가 정확하고 추정·환각이 없는가
   - [소제목] 각 소제목이 서로 다른 질의 축(정의·조건·절차·비용·비교·예외·확인처)을 하나씩 맡는가 —
     같은 답을 각도만 바꿔 반복한 소제목이 없는가
   - [소제목] 소제목만 위에서 아래로 읽었을 때 그 검색어의 목차가 되는가
   - [소제목] 답을 본문으로 미루는 소제목(정체 숨김·말줄임표·"그 이유는?")이 0건인가 —
     홈판에서는 유효해도 검색 유입에서는 이탈 신호다`,
  affiliate: `이 글의 목적은 "구매 전환"입니다. 자기비평에서 다음을 특히 끌어올리세요.
   - 제품의 가치·차별점이 독자 입장에서 와닿게 설명됐는가
   - 작성자 경험·구매자 리뷰·스펙을 구분해 신뢰를 주는가 (과장·허위 없이)
   - 구매를 망설이는 이유를 짚고 결정을 돕는 동선이 있는가`,
  photo: `이 글은 "사진 기반" 글쓰기입니다. 자기비평에서 다음을 특히 끌어올리세요.
   - 본문이 실제 이미지/장면과 일관되는가 (없는 사실을 지어내지 않음)
   - 독자가 보고 있는 사진을 말로 다시 설명한 줄이 없는가 (보이는 것 말고 그때 일을 말한다)
   - 재료에 없는 맛·냄새·소리·느낌을 지어 붙이지 않았는가`,
  shopPhoto: `이 글은 업체가 자기 현장 사진으로 쓰는 글입니다. 같은 일을 겪는 손님이 되어 처음부터 읽으며 다음을 특히 끌어올리세요.
   - 첫 두 줄에서 "우리 집 이야기네" 싶은가, 그리고 어떻게 됐는지가 아직 남아 있는가
   - 읽다가 나가고 싶어지는 줄(안내문, 뻔한 주의, 앞말 되풀이)이 하나라도 있는가 — 있으면 빼거나 방금 벌어진 일에 붙인다
   - 짐작과 다른 사실, 왜 쉬운 길로 가지 않았는지가 드러나는가
   - 덜 해도 되는 경우, 부르기 전에 집에서 볼 것, 견적에서 물어볼 것이 한 줄씩 있는가 — 없으면 겁나서 전화하지 않는다
   - 끝에서 무엇을 말해 주면 되는지, 그러면 무엇을 들을 수 있는지가 분명한가
   - 없는 사실, 없는 약속, 사진을 다시 설명한 줄이 0건인가`,
};

/** Normalize the app's mode label to a MODE_FOCUS key, or undefined when there is no match. */
function resolveModeKey(mode?: string): string | undefined {
  if (!mode) return undefined;
  const m = mode.trim().toLowerCase();
  if (m === 'homefeed') return 'homefeed';
  if (m === 'seo') return 'seo';
  if (m === 'affiliate' || m === 'shopping') return 'affiliate';
  if (m === 'shop-photo') return 'shopPhoto';
  if (m === 'photo' || m === 'image-narrative' || m === 'image') return 'photo';
  return undefined;
}

/**
 * The mode's self-critique focus text exactly as wrapAsAgenticTask shows it, or undefined when the mode has none.
 * The harmony envelope reuses this instead of retyping it (2026-11-04).
 */
export function getAgenticModeFocus(mode?: string): string | undefined {
  const key = resolveModeKey(mode);
  return key ? MODE_FOCUS[key] : undefined;
}

function buildHeader(modeKey?: string): string {
  const focusBlock = modeKey
    ? `\n[이 모드에서 특히 끌어올릴 것]\n${MODE_FOCUS[modeKey]}\n`
    : '';
  return `당신은 네이버 블로그 글을 쓰는 자율 에이전트입니다.
아래 [작업 명세]를 한 번에 받아쓰지 말고, 스스로 반복하며 품질을 끌어올린 뒤 최종 결과만 제출하세요.
[작업 명세] 안에 목표·키워드·자료·금지사항·평가 기준이 모두 들어 있습니다.

[자율 작업 절차] — 아래는 머릿속/작업공간에서 수행하세요. 중간 산출물(초안, 채점표, 메모)은 제출하지 마세요.
1. 분석: [작업 명세]의 목표·키워드·자료·금지사항·평가 기준을 빠짐없이 읽고 요구사항을 정리한다.
2. 초안: 그 기준을 충족하는 초안을 작성한다.
3. 자기비평: 초안을 [작업 명세]의 평가 기준으로 스스로 채점한다. 특히 다음을 정량으로 점검한다.
   - 봇 같은 상투어 / AI 티가 나는 표현이 있는가
   - 감탄사·추임새("헐·ㄹㅇ·와·아니 잠깐·이거 저만 그런가요·찐으로" 류)가 글 전체 3회를 넘지 않는가 — 'AI 탐지 높음'을 부르는 1순위 원인
   - [제목] 입력 키워드를 그대로 제목에 옮겨놓지 않았는가 — 키워드 복사는 제목을 안 쓴 것이다
   - [제목] 읽는 사람의 상황·조건·시점·갈림길 중 최소 하나가 제목에 들어갔는가
   - [제목] "○○ 총정리 / ○○ 방법 / ○○ 가이드 / ○○ 확인 / ○○ 정리 / ○○ 알아보기"처럼
     주제어 + 템플릿 종결어로 끝내지 않았는가 — 그 자리는 AI 요약이 이미 답했다
   - [제목] titleCandidates 3개가 서로 다른 각도인가 — 같은 틀에 단어만 바꾼 변형은 1개로 친다
   - [본문] 검색하면 누구나 아는 내용을 나열만 하지 않았는가 — 조건이 갈리는 지점, 예외,
     판단 근거처럼 "읽어야 할 이유"가 각 소제목에 하나씩 있는가
   - 각 소제목이 서로 다른 정보 단위인가 — 같은 결론·같은 정보를 소제목만 바꿔 반복하지 않았는가
   - 같은 단어·표현·문장 패턴을 과하게 반복하지 않았는가
   - "상황 + 판단"이 입력 근거와 일치하고, 없는 작성자 경험을 만들지 않았는가
   - 본문의 수치·날짜·기관명·제품명·절차가 전부 [작업 명세]의 자료 안에 있는가 — 자료에 없는 것은 하나라도 환각이다. 검색이 막혀 있으니 기억으로 보태지 마라
   - 앱이 [작업 명세]에서 지정한 카테고리·글톤·금지어를 그대로 지켰는가
   - 키워드·서브키워드·분량·문체 요구를 모두 지켰는가
   - 요구된 JSON 스키마를 정확히 따랐는가
4. 수정: 비평에서 찾은 문제를 고친다. 고칠 때 자료에 없는 사실을 새로 넣지 않는다 — 근거가 없으면 빼거나 범위를 좁힌다. 기준을 통과할 때까지 3~4단계를 반복한다.
5. 제출: 통과한 최종본만 출력한다.
${focusBlock}
[제출 형식 — 절대 규칙]
- 마지막 메시지는 오직 [작업 명세]가 요구한 JSON 객체 하나여야 한다.
- 사고 과정·설명·채점 내용·마크다운 코드펜스·인사말을 최종 메시지에 절대 포함하지 마라.
- JSON 외의 텍스트가 한 글자라도 섞이면 실패로 간주된다.

────────────────────────────
[작업 명세]
`;
}

/**
 * Wrap an existing content prompt as an autonomous, mode-aware agentic task.
 *
 * The base prompt is preserved verbatim (materials and rubric must not be lost); only the
 * autonomous-workflow directive, the mode-specific focus, and the strict JSON-only output
 * rule are prepended.
 *
 * @param basePrompt The full API-style prompt already containing persona, materials, rubric,
 *                    and the JSON schema instruction.
 * @param mode       The app PromptMode ('seo' | 'homefeed' | 'affiliate') or 'photo'. Unknown
 *                    or omitted modes use the generic writing envelope (no focus block).
 * @returns The wrapped prompt, or the input unchanged when it is empty/blank.
 */
export function wrapAsAgenticTask(basePrompt: string, mode?: string): string {
  if (typeof basePrompt !== 'string' || !basePrompt.trim()) {
    return basePrompt;
  }
  return `${buildHeader(resolveModeKey(mode))}${basePrompt}`;
}
