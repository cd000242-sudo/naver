/** An opt-in homefeed variant. It shares one writing request, one source set and one title. */
export function homefeedSearchBrief(mode: string, enabled: unknown): string {
  if (mode !== 'homefeed' || enabled !== true) return '';
  return [
    '[홈판 + 검색]',
    '검색한 사람이 가장 먼저 해결하고 싶은 질문 하나를 정한다. 제목에 핵심 인물·대상과 지금 달라진 사실을 자연스럽게 담고 이름이나 검색어를 앞뒤에 반복하지 않는다.',
    '첫 두 문단에서 구체적인 장면으로 시작해 그 질문에 먼저 답한다. 확인된 날짜·수치·조건과 아직 정해지지 않은 부분을 구분한다. 뒤에서 답하겠다는 예고는 뺀다.',
    '소제목마다 별개의 궁금증을 풀어 준다. 누가, 언제, 어떤 선택을 했고 그전과 무엇이 달라졌는지 관련 자료가 있는 내용만 이어 간다. 관련 표현은 문맥 안에 녹이고 키워드 횟수를 맞추거나 FAQ를 덧붙이지 않는다.',
    '작성자의 직접 경험이 있다면 그때의 구체적인 선택과 결과를 가장 관련 있는 사실 옆에 놓고 그 경험으로 어느 판단이 달라졌는지 보여 준다. 없으면 제공된 자료에서 의미 있는 차이 하나를 짚는다. 경험을 지어내거나 누구에게나 같은 결과가 생긴다고 쓰지 않는다.',
  ].join('\n');
}
