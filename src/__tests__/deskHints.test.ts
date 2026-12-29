// The desk is told what to look for first, and is handed the lines code counted (2026-12-26).
import { describe, expect, it } from 'vitest';
import { findDeskHints } from '../content/deskEdit/deskHints';
import { applyDeskEdits, createGuardContext, readFindings, rejectReason, type DeskEdit } from '../content/deskEdit/deskPatch';
import { buildDeskPrompt } from '../content/deskEdit/deskPrompt';

const MATERIAL = `1. 블랙은 마감이 깔끔해요. 다시 산다면 세 벌 중에 시어 여성용을 살 거예요. 2. 얇아서 한파에는 못 입어요. ${'후기가 이어진다. '.repeat(30)}`;
const ARTICLE = '골라 드릴 색은 블랙이에요\n어디에 걸쳐도 무난하거든요\n가볍고 바람도 막아 줘요';
const complaint = (over: Partial<DeskEdit> = {}): DeskEdit => ({
  why: '알맹이', find: '어디에 걸쳐도 무난하거든요', replace: '어디에 걸쳐도 무난하거든요\n세 벌을 다 산 분 중엔 다시 산다면 여성용이라는 분도 있었어요',
  proof: '다시 산다면 세 벌 중에 시어 여성용을 살 거예요', ...over,
});

describe('센 불만은 한 사람의 말로 넣을 수 있다', () => {
  const ctx = createGuardContext('affiliate', MATERIAL, ARTICLE);
  it('자료에서 옮긴 불만이면 받는다 (전에는 "옮기는 줄"이라며 버렸다)', () => {
    expect(rejectReason(complaint(), ctx)).toBe('');
  });
  it('근거가 없거나 말맛으로 늘리는 줄은 그대로 버린다', () => {
    expect(rejectReason(complaint({ proof: '다시 산다면 바지를 살 거예요' }), ctx)).toMatch(/근거/);
    expect(rejectReason(complaint({ why: '말맛', proof: '' }), ctx)).toMatch(/옮기는/);
  });
  it('옮기는 줄이 글 전체에 여섯을 넘게 늘리지는 않는다', () => {
    const text = ['좋다는 분이 있었어요', '편하다는 분도 있었어요', '가볍다는 말도 있었어요', '예쁘다는 말도 있었어요', '크다는 분도 있었어요', ARTICLE].join('\n');
    const out = applyDeskEdits({ title: '제목', sections: [{ id: 's', title: '소제목', text, editable: true }], titleLocked: false }, [
      complaint(),
      complaint({ find: '가볍고 바람도 막아 줘요', replace: '가볍고 바람도 막아 줘요\n한파에는 못 입는다는 분도 있었어요', proof: '얇아서 한파에는 못 입어요' }),
    ], createGuardContext('affiliate', MATERIAL, text));
    expect(out.used.length).toBeLessThan(2);
    expect(out.skipped.join()).toContain('옮기는 줄');
    expect(out.skipped.join()).toMatch(/— \S/);
  });
});

describe('앱이 세어 주는 것', () => {
  it('되풀이된 말끝과 옮기는 줄을 줄째로 짚는다', () => {
    const lines = ['좋거든요', '가볍거든요 ㅎㅎ', '편하거든요', '따뜻하거든요', '부드럽대요', '안 조인다는 분이 있었어요', '세탁도 된다고 해요', '가볍대요'];
    const hints = findDeskHints(`# 제목\n\n## 소제목이거든요\n${lines.join('\n')}`, 'affiliate').join('\n');
    expect(hints).toContain('"~거든요"로 끝나는 줄이 4개다');
    expect(hints).toContain('남의 말을 옮기는 줄이 4개다');
    expect(hints).not.toContain('소제목이거든요');
  });
  it('같은 이름을 줄마다 부르면 짚고, 고른 글에는 아무 말도 하지 않는다', () => {
    const named = Array.from({ length: 5 }, (_, i) => `그린 스트라이프${'는를가이에'[i]} 보기 좋아요`).join('\n');
    expect(findDeskHints(named, 'affiliate').join()).toContain('"그린 스트라이프"이 5번');
    expect(findDeskHints('좋아요\n가볍거든요\n편하네요', 'affiliate')).toEqual([]);
  });

  it('의견을 예고하는 줄, 어디서 읽었는지 말하는 줄, 파는 글마다 나오는 말을 짚는다 (같은 말이 8편 가운데 6편에 나왔다, 1226)', () => {
    const home = findDeskHints('그래서 제 생각은 이렇습니다\n당장은 기다릴 차가 아니에요\n한 블로그가 정리한 걸 보니\n무패 선두예요\n4,155만 원으로 적은 글도 있어요', 'homefeed').join('\n');
    expect(home).toContain('"그래서 제 생각은 이렇습니다"');
    expect(home).toContain('"한 블로그가 정리한 걸 보니"');
    expect(home).toContain('"4,155만 원으로 적은 글도 있어요"');
    const shop = findDeskHints('하나 더 솔직하게 말하면\n소리는 있는 편이에요\n그런 분에게 딱 맞는 물건입니다', 'affiliate').join('\n');
    expect(shop).toContain('"하나 더 솔직하게 말하면"');
    expect(shop).toContain('"그런 분에게 딱 맞는 물건입니다"');
  });
  it('뜻이 있는 말은 건드리지 않는다', () => {
    expect(findDeskHints('450으로 달았더니 사이즈가 딱 맞았습니다\n평소 치수에 딱 맞는 편이에요', 'affiliate')).toEqual([]);
    expect(findDeskHints('제 생각에는 이게 먼저예요\n그 블로그에 직접 올린 글이에요\n기사 제목이 바뀌었습니다', 'homefeed')).toEqual([]);
  });
});

describe('고치기 전에 먼저 찾아 적게 한다', () => {
  const base = { article: ARTICLE, material: MATERIAL, today: '2026년 12월 26일' };
  it('쇼핑은 불만·반대·돈·안전을, 홈판은 빠진 사실·반대·임자·장면을 찾는다', () => {
    const shop = buildDeskPrompt({ ...base, mode: 'affiliate' });
    const home = buildDeskPrompt({ ...base, mode: 'homefeed' });
    for (const name of ['불만:', '대신 권한 것:', '안 겪은 것:', '반대:', '돈:', '안전:', '쓰는 법:']) expect(shop).toContain(`\n${name}`);
    for (const name of ['빠진 것 1:', '반대:', '임자:', '장면:', '미정:', '앞선 일:']) expect(home).toContain(`\n${name}`);
    expect(shop.indexOf('[찾은 것]')).toBeGreaterThan(shop.indexOf('[글 끝]'));
    expect(shop).not.toContain('[앱이 세어 본 것');
    expect(shop).toContain('글 전체에 6개를 넘으면 앱이 그 고침을 버린다');
    expect(home).not.toContain('옮기는 줄이 글 전체에');
    expect(home).toContain('두 배보다 훨씬 길면 앱이 버린다');
    expect(buildDeskPrompt({ ...base, mode: 'affiliate', article: '좋거든요\n싸거든요\n편하거든요\n가볍거든요' })).toContain('[앱이 세어 본 것');
  });
  it('찾아 적은 줄은 기록에만 쓰고 고침으로 읽지 않는다', () => {
    const reply = '[찾은 것]\n불만: "한파에는 못 입어요" 없음\n반대: 해당 없음\n\n@@ 알맹이\n<<<\n가\n===\n나: 다\n>>>';
    expect(readFindings(reply)).toEqual(['불만: "한파에는 못 입어요" 없음', '반대: 해당 없음']);
    expect(readFindings('고칠 곳 없음')).toEqual([]);
  });
});
