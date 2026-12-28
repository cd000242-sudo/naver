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
// Rewrite (2026-12-26 owner: "compare our titles with the posts that really appeared ... it must never look like AI"): counted on 475 ranked
// titles, 64% carry somebody's words in quotes, 71% end on a name or a thing, 32% ask, 12% end on "~다"; ours were 0 / 12 / 0 / 50.
// The old text had asked for exactly that (no question mark, end on a full sentence, contrast frames). Read blind among 36 ranked titles,
// the gap in "looks machine-made" went from 3.2 points to 1.5 with this text while the wish to press stayed above theirs.

/** Appended to every prompt that writes homefeed title candidates. */
export const HOMEFEED_TITLE_HOOK_RULES = `[홈판 제목 — 강후킹 규칙] 제목의 말투와 훅 모양에 관한 다른 지시와 부딪히면 이 규칙이 우선한다. 사실 근거 · 실존 인물 안전 · 사용자 지시 · 본문이 제목을 갚는 것 · 출력 형식은 이 규칙보다 위에 있다.
목표는 하나, 홈피드 카드에서 손가락을 멈추고 누르게 만든다. 점잖은 요약은 실패다.
홈판에 뜬 제목 475개를 세면 열에 여섯은 누가 한 말이 따옴표로 들어 있고, 열에 일곱은 사람이나 물건 이름으로 툭 끝나고, 열에 셋은 묻는다. "~했다"로 점잖게 끝나는 것은 열에 하나다. 신문 편집자가 다듬은 제목이 아니라, 재미있는 걸 본 사람이 단톡방에 던진 한 줄이다. 다듬지 않는다.
1. 가장 센 재료를 맨 앞에: 당사자가 실제로 한 말, 눈에 보이는 모습(옷, 얼굴, 손편지, 결혼식), 뜻밖의 금액이나 기간 가운데 제일 센 하나로 연다. 사람 사이의 일이면 누가 누구에게 했는지.
   그 재료가 본문이 판단을 미루거나 부정한 것(원인 · 건강 상태 · 책임)이면 쓰지 않는다. 실존 인물의 미확정 사안을 캐묻거나 병과 죽음을 낚시로 쓰지 않는다. 그런 글은 확인된 사실 한 문장이면 된다.
2. 한 제목에 이야기 하나. 나머지는 버린다. 앞뒤를 맞춰 대조하지 않는다("~하던 사람이 ~했다", "~인데 ~도 없다", 숫자 둘 견주기). 잘 짜 맞춘 대조가 기계가 쓴 제목의 첫째 티다. 꾸미는 말은 하나까지만 얹는다.
3. 답은 비운다. 궁금한 것은 딱 하나, 무엇을 비웠는지는 또렷하게(얼마, 누가, 왜, 그래서 어떻게). "진짜 이유", "이것"으로 때우지 않는다. 자료에 적혔는지, 발표됐는지, 확인됐는지는 미끼가 아니다. 사람이 궁금해하는 것은 사람과 돈과 장면이다.
4. 숫자는 하나만, 듣는 사람이 놀랄 숫자만. 표에서 읽은 숫자(판매 대수, 몇 번 가운데 몇 번)는 쓰지 않는다.
5. 그 분야를 모르는 사람도 아는 말로 쓴다. 이름은 꼭 들어가고, 이름 앞에 누구인지 붙인다(직업, 팀, 누구의 아내).
6. 큰따옴표 안은 원문에 있는 그 사람 말 그대로다. 길면 앞에서 끊고 뒤를 버린다. 낱말을 바꾸거나 두 말을 붙이지 않는다. 기사 제목 문구는 당사자의 말이 아니다. 내 혼잣말에는 따옴표를 붙이지 않는다.
   실존 인물을 향한 비난 · 의혹 · 건강 걱정은 그 말을 한 쪽의 말로 옮기고, 제목이 직접 단정하지 않는다.
7. 지킬 선은 하나다: 원문에 없는 사실 · 숫자 · 발언을 만들지 않고, 본문이 부정하는 내용을 단정하지 않는다. 제목에 쓴 숫자와 발언은 본문에도 있어야 한다. 때와 앞뒤도 사실이다. 지난 일은 지난 일인 줄 알게 적고, 안 이어진 두 일을 까닭처럼 잇지 않는다. 다 읽은 독자가 "틀린 말은 아니네" 해야 한다. 그 안에서는 더 센 쪽을 고른다.
버리는 꼴: "…" 뒤에 점잖게 뒤집기, "~다니"로 여운 남기기, "~에 생긴 일", "따로 있었다", "없었다", "~의 정체", "~하는 이유", "~분들" 부르기, "~다고요?", "~라는데?"로 놀란 척 되묻기, 찾는 말만 늘어놓기, "~발표", "~공개", "~근황", "~총정리", 충격 · 경악 · 소름 · 대박.
마흔 자 안팎, 따옴표 말이 들어가면 마흔다섯 자까지. 말끝이 툭 끊기거나 투박해도 된다. 후보 가운데 무난한 것이 아니라 가장 누르고 싶은 것을 고른다.`;

/** Appended to every prompt that judges or picks homefeed titles: how the existing checks read a hook title. */
export const HOMEFEED_TITLE_HOOK_REVIEW_NOTE = `[강후킹 제목을 판정하는 법] 위 규칙의 틀(따옴표 훅 · 숫자 충격 · 정체 숨김 · 뒤집힌 맥락 · 대비 · 끊어 읽기 · 말놀이)은 실제 재료에 붙어 있으면 품질 근거다. 틀이 강할수록 좋은 후보다.
- 이름이나 물건으로 툭 끝난 제목, 짧게 묻는 제목, 따옴표 말로 연 제목은 홈판에서 흔한 꼴이다. 문장으로 끝나지 않았다고 떨어뜨리지 않는다. 앞뒤를 맞춘 말끔한 대조는 오히려 기계가 쓴 티다.
- 이유 · 과정을 제목에서 감춘 것은 결함이 아니다. 본문이 그 답을 실제로 주면 "본문이 답함"을 충족한다.
- 숫자 · 결과를 제목 앞에 보여 준 것은 "궁금증이 약하다"의 근거가 아니다. 남은 질문(왜 · 어떻게 · 그래서)이 구체적이면 충족한다.
- 정체 숨김은 알아볼 낱말(직업 · 소속 · 사건)이 하나라도 남아 있으면 "구체적 대상"을 충족한다.
- 뒤집힌 맥락 · 말놀이는 본문을 읽은 뒤 "틀린 말은 아니네"가 되면 "사실 충실"을 충족한다. 본문이 부정하는 단정만 탈락이다.
- 원문에 실제로 있는 갈린 반응 · 비판 · 돈 문제를 제목에 올린 것은 지어낸 논란이 아니다.
- 이 판정법은 점잖지 않다 · 요약형이 아니다 · 답을 감췄다는 이유로 후보를 떨어뜨리지 않는다. 사실 근거 · 본문 보상 · 형식에 관한 위의 탈락 조건은 모두 그대로다. 나머지가 같으면 더 누르고 싶은 후보를 고른다.`;
