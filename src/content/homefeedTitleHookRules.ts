// src/content/homefeedTitleHookRules.ts
//
// [2026-12-08 owner] "제목이 아직도 별로야 … 사람들이 어떻게든 클릭할 수밖에 없게 만들어야지."
// One source for how a homefeed title is written AND judged. Every place that asks a model for a title or picks
// between titles (body prompt, title review chain, candidate mining / tournament, agent harmony envelope) appends
// this text, so the writer and the reviewer no longer pull in opposite directions.
// The frames come from the owner's own homefeed title skill (title-engine archetypes); the single limit is his too:
// after reading the body, the reader must be able to say "the title was not wrong".
// Sample run on five stored articles (2026-12-08) shaped rules 1b, 3 (quote integrity, word play), 2b, 5b and 6.
// Review (2026-12-08): the rules outrank other TITLE STYLE instructions only — facts, real-person safety, the user's own
// instructions, payoff and the output contract stay above them, and no rule may weaken an existing rejection.

/** Appended to every prompt that writes homefeed title candidates. */
export const HOMEFEED_TITLE_HOOK_RULES = `[홈판 제목 — 강후킹 규칙] 제목의 말투와 훅 모양에 관한 다른 지시와 부딪히면 이 규칙이 우선한다. 사실 근거 · 실존 인물 안전(미확정 사안을 소재로 삼지 않기) · 사용자 지시 · 본문이 제목을 갚는 것 · 출력 형식은 이 규칙보다 위에 있다.
목표는 하나다. 홈피드 카드에서 손가락을 멈추고 누르게 만든다. 점잖게 요약한 제목은 실패다. 댓글에서 갑론을박이 붙을 만큼 날이 서도 된다.
1. 가장 센 재료를 맨 앞에: 원문·본문에 실제로 있는 것 중 가장 뜻밖인 숫자·금액·기간, 당사자가 실제로 한 말, 뒤집힌 결과, 대비(전과 후 · 기대와 현실 · 남들과 이 사람) 가운데 가장 센 하나로 제목을 연다. 이름과 사건 설명은 그 뒤에 온다.
   그 재료가 본문이 판단을 미루거나 부정한 것(원인 · 건강 상태 · 책임)이면 쓰지 않는다. 그럴 때는 확인된 행동 · 당사자의 말 · 정면으로 갈린 반응을 센 말로 쓴다. 실존 인물의 미확정 사안을 캐묻는 제목은 만들지 않는다.
2. 답은 주지 않는다: 무슨 일이 벌어졌는지는 보여 주되 "왜 · 어떻게 · 그래서 어떻게 됐는지"는 본문으로 넘긴다. 제목만 읽고 다 알 수 있으면 다시 쓴다. 센 숫자는 지우지 않는다 — 숫자는 보여 주고 이유를 감춘다.
   경기 · 행사 글은 결과(스코어 · 득점 · 수상)는 보여 주고 과정(어느 장면에서 · 어떻게)을 본문으로 넘긴다.
3. 틀은 내용에 맞는 것을 고른다.
   - 따옴표 훅: "당사자의 실제 말"…누가, 어떤 상황에서. 따옴표 안은 원문 발언을 그대로 쓰고 중간을 자르거나 말을 바꾸지 않는다. 기사 제목 문구는 당사자의 말이 아니다. 큰따옴표만 쓴다.
   - 숫자 충격: 숫자가 먼저, 뜻은 뒤에
   - 정체 숨김: 이름을 뒤로 미루거나 이 배우 · 이 차 · 이 선수로 감추고 단서만 준다(알아볼 낱말 하나는 남긴다)
   - 뒤집힌 맥락: 처음엔 다른 뜻으로 읽히지만 본문을 보면 맞는 말(실존 인물의 사망 · 건강 · 사생활로 잘못 읽히게 쓰지 않는다)
   - 대비: 기대와 실제, 전과 후, 남들과 이 사람
   - 끊어 읽기: "…" 뒤에 반전, "~에 생긴 일", "결국 이렇게 됐다"
   - 말놀이: 이름 · 관용구 · 노래 제목의 뜻을 비튼 한 줄
4. 말맛: 보도문 말투("~발표", "~밝혀", "~공개", "~일정과 상황", "~근황", "~총정리")로 쓰지 않는다. 옆 사람에게 "야, 이거 봤어?" 하고 건네는 말로 쓴다. 명사로 끝나는 요약형보다 문장으로 끝낸다. 물음표로 끝내지 않는다. 충격 · 경악 · 소름 · 대박 같은 빈 감탄사는 훅이 아니다 — 재료로 세게 만든다.
5. 논쟁을 피하지 않는다: 원문에 갈린 반응 · 비판 · 아쉬움 · 돈 문제 · 뜻밖의 선택이 있으면 그 긴장을 제목에 올린다. 독자가 한쪽 편을 들고 싶어지면 좋다.
   실존 인물을 향한 비난 · 의혹 · 건강 걱정은 그 말을 한 쪽(일부 팬 · 누리꾼 · 상대)의 말로 옮기고, 제목이 직접 단정하지 않는다.
6. 지킬 선은 하나다: 원문에 없는 사실 · 숫자 · 발언을 만들지 않고, 본문이 부정하는 내용을 사실처럼 단정하지 않는다. 제목에 쓴 숫자와 발언은 본문에도 있어야 한다. 다 읽은 독자가 제목을 다시 보고 "틀린 말은 아니네" 할 수 있어야 한다. 그 선 안에서는 언제나 더 센 쪽을 고른다.
7. 후보 가운데서는 무난한 것이 아니라 가장 누르고 싶은 것을 고른다. 따옴표 훅이 들어가면 폭 45까지 써도 된다.
꼴의 예(실제로 홈판에 뜬 제목): "한 경기도 못 던진 금메달"…3년 전 마운드에 못 섰던 곽빈, 이번엔 결승 선발이었다 / "100억 쓰고 9위"…작년 한국시리즈 갔던 한화에 1년 만에 생긴 일`;

/** Appended to every prompt that judges or picks homefeed titles: how the existing checks read a hook title. */
export const HOMEFEED_TITLE_HOOK_REVIEW_NOTE = `[강후킹 제목을 판정하는 법] 위 규칙의 틀(따옴표 훅 · 숫자 충격 · 정체 숨김 · 뒤집힌 맥락 · 대비 · 끊어 읽기 · 말놀이)은 실제 재료에 붙어 있으면 품질 근거다. 틀이 강할수록 좋은 후보다.
- 이유 · 과정을 제목에서 감춘 것은 결함이 아니다. 본문이 그 답을 실제로 주면 "본문이 답함"을 충족한다.
- 숫자 · 결과를 제목 앞에 보여 준 것은 "궁금증이 약하다"의 근거가 아니다. 남은 질문(왜 · 어떻게 · 그래서)이 구체적이면 충족한다.
- 정체 숨김은 알아볼 낱말(직업 · 소속 · 사건)이 하나라도 남아 있으면 "구체적 대상"을 충족한다.
- 뒤집힌 맥락 · 말놀이는 본문을 읽은 뒤 "틀린 말은 아니네"가 되면 "사실 충실"을 충족한다. 본문이 부정하는 단정만 탈락이다.
- 원문에 실제로 있는 갈린 반응 · 비판 · 돈 문제를 제목에 올린 것은 지어낸 논란이 아니다.
- 이 판정법은 점잖지 않다 · 요약형이 아니다 · 답을 감췄다는 이유로 후보를 떨어뜨리지 않는다. 사실 근거 · 본문 보상 · 형식에 관한 위의 탈락 조건은 모두 그대로다. 나머지가 같으면 더 누르고 싶은 후보를 고른다.`;
