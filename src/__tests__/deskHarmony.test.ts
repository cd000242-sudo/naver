// The desk may rewrite the title or the answering sentence; the session's record has to follow (2026-12-26 review).
import { describe, expect, it } from 'vitest';
import type { HarmonyPacket } from '../content/agentHarmony/harmonyPacketTypes';
import { crossCheckHarmonyArticle } from '../content/agentHarmony/harmonyReview';
import { attachAgentHarmony, readAgentHarmony, updateAgentHarmonyPacket } from '../content/agentHarmony/harmonyRuntime';
import { followDeskEdits, followSentence } from '../content/deskEdit/deskHarmony';
import type { DeskEdit } from '../content/deskEdit/deskPatch';

const RAW = '허경환은 12월 21일 인스타그램에 자필 편지로 결혼 소식을 알렸다. 부산 2호점은 3월에 문을 닫았다.';
const OLD_TITLE = '허경환 자필 편지로 전한 결혼 소식';
const NEW_TITLE = '허경환이 부산 2호점을 닫고 꺼낸 자필 편지';
const packet = {
  version: 1,
  material: { centralEvent: '결혼 발표', readerSituation: '소식을 처음 본 사람', notInSource: [] },
  strategy: { readerQuestion: '왜 지금일까', angle: '편지', exposureNote: '관측 자료 없음' },
  titles: {
    chosenId: 'A', comparison: '비교',
    candidates: [{
      id: 'A', title: OLD_TITLE, readerQuestion: '왜 지금일까', expectedBelief: '방송에서 말했겠지', surprisingFact: '손편지였다', clickReason: '궁금해서',
      sourceAnchors: ['허경환은 12월 21일 인스타그램에 자필 편지로 결혼 소식을 알렸다'], bodyAnchors: ['12월 20일 인스타그램에 자필 편지가 올라왔어요'],
    }],
  },
  payoff: { promise: '편지 이야기', answerSentence: '12월 20일 인스타그램에 자필 편지가 올라왔어요' },
} as unknown as HarmonyPacket;
const edits: DeskEdit[] = [
  { why: '사실', find: '12월 20일 인스타그램에 자필 편지가 올라왔어요\n동료들도 놀랐대요', replace: '12월 21일 인스타그램에 자필 편지가 올라왔어요\n동료들도 놀랐대요', proof: '12월 21일 인스타그램에 자필 편지로' },
  { why: '제목', find: OLD_TITLE, replace: NEW_TITLE, proof: '' },
];

describe('followSentence', () => {
  it('follows a change inside the sentence and a change around it', () => {
    expect(followSentence('편지가 12월 20일에 올라왔어요', [{ why: '사실', find: '12월 20일', replace: '12월 21일', proof: '' }])).toBe('편지가 12월 21일에 올라왔어요');
    expect(followSentence('12월 20일 인스타그램에 자필 편지가 올라왔어요', edits)).toBe('12월 21일 인스타그램에 자필 편지가 올라왔어요');
  });

  it('leaves a sentence alone when nothing touched it or nothing of it is left', () => {
    expect(followSentence('부산 2호점은 3월에 닫았어요', edits)).toBe('부산 2호점은 3월에 닫았어요');
    expect(followSentence('사라진 문장이에요', [{ why: '사실', find: '사라진 문장이에요', replace: '전혀 다른 이야기', proof: '' }])).toBe('사라진 문장이에요');
  });
});

describe('followDeskEdits', () => {
  const article = { selectedTitle: NEW_TITLE, introduction: '', headings: [], conclusion: '', bodyPlain: '12월 21일 인스타그램에 자필 편지가 올라왔어요\n동료들도 놀랐대요' };

  it('stops the needless "check the title yourself" warning', () => {
    const stale = crossCheckHarmonyArticle({ article: article as never, packet, rawText: RAW });
    expect(stale.problems).toContain('selectedTitle is not the chosen candidate');
    expect(stale.problems).toContain('answer sentence is not in the final body');
    const next = followDeskEdits(packet, OLD_TITLE, NEW_TITLE, edits);
    const fresh = crossCheckHarmonyArticle({ article: article as never, packet: next, rawText: RAW });
    expect(fresh.problems).not.toContain('selectedTitle is not the chosen candidate');
    expect(fresh.problems).not.toContain('answer sentence is not in the final body');
    expect(packet.titles.candidates[0]?.title).toBe(OLD_TITLE);
  });

  it('puts the followed record on the edited article', () => {
    const before = {};
    attachAgentHarmony(before, { active: true, packet, report: [], issues: [], verification: null } as never);
    updateAgentHarmonyPacket(before, null, (old) => followDeskEdits(old, OLD_TITLE, NEW_TITLE, edits));
    expect(readAgentHarmony(before)?.packet?.titles.candidates[0]?.title).toBe(NEW_TITLE);
  });
});
