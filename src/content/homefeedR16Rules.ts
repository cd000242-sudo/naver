/**
 * Homefeed body rules from the owner's R16 prompt (2026-12-09): the opening, the headings, one thread through the
 * piece, optional commentary and closing question, a friendly polite voice, no tables.
 *
 * Why this file exists: a measured comparison (same material, same model) showed the app's posts opening with a
 * reader-state sentence ("헷갈리기 쉽다"), walking through the article in order with noun-label headings, forcing plain
 * "~다" endings for entertainment / sports / IT / car, and often carrying a table. R16 opens on the title's scene,
 * uses sentence headings with a reversal or a new fact, and speaks in polite blog style. The static prompt files
 * state the same rules where each one lives; this block is read last so it wins when an older line still disagrees.
 * No imports, so promptLoader can use it without a cycle.
 */

/** One-line opening rule shared by the blueprint call, the JSON contract and the intro rewrite. */
export const HOMEFEED_OPENING_SCENE_RULE =
  '첫 문장은 제목이 앞세운 장면·숫자·당사자의 실제 발언(자료에 있는 것)으로 연다. "헷갈리죠 / 헷갈리기 쉽다 / 흐릿할 수 있다 / 갈피가 안 잡히죠 / 궁금하셨죠"처럼 독자의 상태를 말하는 문장으로 열지 않는다.';

/** Heading form shared by the blueprint call and the final block. */
export const HOMEFEED_HEADING_FORM_RULE =
  '소제목은 명사 딱지가 아니라, 그 대목의 반전이나 새 사실이 담긴 읽히는 문장 한 줄(15~35자 안팎)로 쓴다.';

/** Tail block of the homefeed system prompt. */
export const HOMEFEED_R16_BODY_FINAL_BLOCK = [
  '[홈판 본문 최종 규칙 — 도입 · 소제목 · 줄기 · 의견 · 맺음 · 말투 (위의 모든 도입 · 소제목 · 전개 · 마무리 · 말투 · 표 지시보다 우선)]',
  `- 도입: 2~3문장. ${HOMEFEED_OPENING_SCENE_RULE} 인사·프로필로 열지 않는다. 제목이 숨긴 것 하나를 도입 끝에서 풀고, 다음 궁금증 하나를 남긴다.`,
  `- 소제목: 3~5개. 소제목마다 반전이나 새 사실이 하나씩 들어간다. ${HOMEFEED_HEADING_FORM_RULE} 예) "가격은 올랐는데 정작 줄어든 건 용량이었습니다" — 예시는 형태일 뿐, 재료에 없는 사실은 쓰지 않는다.`,
  '- 줄기: 가장 센 장면에서 시작해 한 줄기로 잇는다. 새로운 결과로 의미가 달라질 때만 앞에서 나온 장면·말을 뒤에서 한 번 다시 불러온다.',
  '- 퇴고: 검색 질문이나 답을 설명하는 문장, 인용과 같은 뜻을 반복하는 문장, 자료 검증 절차를 본문에서 지운다. 쉬운 수치와 직업명은 한 번에 말한다. 각 소제목은 그 앞에 없던 발언·행동·결과로 이어져야 한다.',
  '- 작성자 의견은 선택 사항이다. 새 해석이 있을 때만 앞 문단의 근거에 기대어 한 문단 이내로 쓰고 사실과 구분한다. 사망·질병·피해·미성년자·수사 소재면 의견 문단을 빼고 확인된 사실로 쓴다.',
  '- 맺음: 마지막 장면이나 결과로 끝낸다. 요약·교훈·정리 문장을 덧붙이지 않는다. 실제로 선택이 갈릴 때만 conclusion 에 질문 하나를 써도 된다. 사망·피해 소재는 질문 없이 확인된 사실로 닫는다.',
  '- 말투: 친근한 존댓말, 블로그체. 선택한 말투를 유지하면서 문장 길이로 리듬을 준다. 문단마다 새 정보 하나를 준다. 전환용 질문 대신 다음 장면을 보여준다.',
  '- 같은 발언을 요약한 뒤 다시 인용하지 않는다. 인용은 화자를 밝혀 문장을 완결하고, 다음 문장에는 새 행동이나 결과를 잇는다. 제목에서 약속한 핵심 명사와 관계가 본문에도 정확히 남았는지 확인한다.',
  '- 표·목록·체크리스트는 쓰지 않는다. 비교는 문장으로 풀고, 숫자는 무엇의 숫자인지 붙여 문장 안에 둔다.',
  '- 실제 발언은 짧게 따옴표로, 자료 원문 그대로 옮긴다(말끝을 본문 말투에 맞춰 바꾸지 않는다). 나머지는 풀어 쓰고 기사 문장을 그대로 베끼지 않는다. "기사에 따르면" 같은 메타 표현, "주목할 점은 / 눈길을 끈다 / 귀추가 주목된다" 같은 상투어, 같은 사실의 반복을 쓰지 않는다.',
  '- 위 규칙을 채우려고 재료에 없는 사실·숫자·발언·체험을 만들지 않는다. 재료에 그 장치가 없으면 그 장치를 건너뛴다.',
].join('\n');

const HOMEFEED_IC4_BLOCK = [
  '[IC-4] 작성자 의견은 선택 사항이다',
  '★ 근거를 갖춘 새 해석이 있을 때만 한 문단 이내로 쓰고 사실과 구분한다. 출처를 대조하는 절차를 감상처럼 쓰지 않는다.',
  '⛔ 의견 문단 밖에서 "제 기준으로는", "제가 보기에는", "솔직히 말해" 같은 표지로 사실을 감싸지 않는다.',
  '⛔ 수사·재판 중인 사건, 피해, 사망, 질병, 미성년자 소재는 의견 문단을 쓰지 않고 확인된 사실만 쓴다.',
].join('\n');

const HOMEFEED_IC8_BLOCK = [
  '[IC-8] 마지막 장면이나 결과로 마친다',
  '★ 마지막 문단은 본문에서 이미 설명한 경위·숫자를 다시 풀어 쓰지 않는다. 실제로 선택이 갈릴 때만 질문 하나를 허용한다.',
  '★ 사망·피해 소재는 질문 없이 확인된 현재 상태 한두 문장으로 닫는다.',
].join('\n');

/** Replace the blank-line-delimited block that starts with `marker`; null when the block is not there. */
function replaceBlock(text: string, marker: string, replacement: string): string | null {
  const start = text.indexOf(marker);
  if (start < 0) return null;
  const blank = text.indexOf('\n\n', start);
  const end = blank < 0 ? text.length : blank;
  return `${text.slice(0, start)}${replacement}${text.slice(end)}`;
}

/**
 * The shared claim-discipline file bans author opinions (IC-4) and asks for a facts-only closing (IC-8) because it also
 * serves search modes. Homefeed keeps every other rule of the file and swaps those two blocks for the R16 ones.
 * A block that cannot be found is left alone (the final block above still decides) and reported through `onMiss`.
 */
export function adaptClaimDisciplineForHomefeed(text: string, onMiss?: (marker: string) => void): string {
  let adapted = text;
  for (const [marker, replacement] of [['[IC-4]', HOMEFEED_IC4_BLOCK], ['[IC-8]', HOMEFEED_IC8_BLOCK]] as const) {
    const next = replaceBlock(adapted, marker, replacement);
    if (next === null) onMiss?.(marker);
    else adapted = next;
  }
  return adapted;
}
