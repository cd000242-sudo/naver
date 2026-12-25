// A number is compared together with what it counts (2026-12-26 review: "1억" → "3억" passed because the material said "3일").
import { describe, expect, it } from 'vitest';
import { applyDeskEdits, createGuardContext, rejectReason, type DeskEdit } from '../content/deskEdit/deskPatch';
import { countedKeys, numberProblem } from '../content/deskEdit/deskNumbers';
import { passTimeoutMs, screenLimitMs } from '../content/deskEdit/passTime';

const MATERIAL = '배우가 병원에 1억 원을 기부했다. 행사는 3일 동안 열렸고 12월 21일 끝났다. 잠옷 값은 23,900원이고 화면은 7인치다. 두 번째 기부는 5천만 원이었다.';
const ARTICLE = '병원에 1억 원을 냈어요\n행사는 12월 20일 끝났고요\n잠옷은 23,900원이에요';
const ctx = createGuardContext('homefeed', MATERIAL, ARTICLE);
const edit = (over: Partial<DeskEdit>): DeskEdit => ({ why: '말맛', find: '병원에 1억 원을 냈어요', replace: '병원에 1억 원을 건넸어요', proof: '', ...over });

describe('numbers in a change', () => {
  it('does not accept an amount only because its digit stands somewhere else', () => {
    expect(rejectReason(edit({ replace: '병원에 3억 원을 냈어요' }), ctx)).toMatch(/없는 숫자 3억/);
    expect(rejectReason(edit({ why: '사실', replace: '병원에 3억 원을 냈어요', proof: '1억 원을 기부했다' }), ctx)).toMatch(/없는 숫자 3억/);
  });
  it('replaces one date by another only with the words of the material', () => {
    const date = { find: '행사는 12월 20일 끝났고요', replace: '행사는 12월 21일 끝났고요' };
    expect(rejectReason(edit(date), ctx)).toMatch(/근거 없이 숫자를 바꿈 21일/);
    expect(rejectReason(edit({ ...date, why: '사실', proof: '12월 21일 끝났다' }), ctx)).toBe('');
  });
  it('lets a heading follow a corrected body', () => {
    const article = { title: '병원에 1억 원을 건넨 배우 이야기 한 편', titleLocked: false, sections: [{ id: 's1', title: '12월 20일에 끝난 행사', editable: true, text: `행사는 12월 20일 끝났고요\n${'그날 이야기가 이어졌어요\n'.repeat(4)}` }] };
    const out = applyDeskEdits(article, [
      edit({ why: '사실', find: '행사는 12월 20일 끝났고요', replace: '행사는 12월 21일 끝났고요', proof: '12월 21일 끝났다' }),
      edit({ why: '소제목', find: '12월 20일에 끝난 행사', replace: '12월 21일에 끝난 행사' }),
    ], ctx);
    expect(out.skipped).toEqual([]);
    expect(out.headings.s1).toBe('12월 21일에 끝난 행사');
  });
  it('keeps rounding, commas and spans counted from sourced dates', () => {
    const known = countedKeys(MATERIAL);
    expect(numberProblem('잠옷은 23,900원이에요', '2만 원대로 생각하면 돼요', known, new Set())).toBe('');
    expect(numberProblem('값이 있어요', '값은 23900원이에요', known, new Set())).toBe('');
    expect(numberProblem('오래 걸렸어요', '5개월 만에 끝났어요', known, countedKeys('12월 21일'))).toBe('');
    expect(numberProblem('오래 걸렸어요', '5개월 만에 끝났어요', known, new Set())).toMatch(/5개월/);
  });
});

describe('lines the desk may not touch', () => {
  it.each([
    '이 포스팅은 쿠팡 파트너스 활동의 일환으로 수수료를 제공받습니다',
    '업체로부터 제품을 제공받아 썼어요',
    '자세한 건 https://example.com 에 있어요',
  ])('%s', (find) => { expect(rejectReason(edit({ why: '사실', find, replace: '', proof: '' }), ctx)).toMatch(/고지나 주소/); });
  it('still edits an ordinary line about receiving something', () => {
    expect(rejectReason(edit({ find: '상을 받은 날이었어요 정말로', replace: '상을 받은 날이었죠' }), ctx)).toBe('');
  });
});

describe('time left for the passes after the article', () => {
  const started = 1_000_000;
  it('gives an API engine only what is left of six minutes, and nothing when that is too short', () => {
    expect(passTimeoutMs({ provider: 'claude', startedAt: started, wantedMs: 240_000, now: started + 60_000 })).toBe(240_000);
    expect(passTimeoutMs({ provider: 'claude', startedAt: started, wantedMs: 240_000, now: started + 200_000 })).toBe(115_000);
    expect(passTimeoutMs({ provider: 'claude', startedAt: started, wantedMs: 240_000, now: started + 300_000 })).toBeNull();
    expect(passTimeoutMs({ provider: 'agent-claude', startedAt: started, wantedMs: 240_000, now: started + 600_000 })).toBe(240_000);
  });
  it('knows the limits the screen really uses', async () => {
    const { readFileSync } = await import('node:fs');
    const screen = readFileSync('src/renderer/modules/contentGeneration.ts', 'utf8');
    expect(screen).toContain(`const CONTENT_GENERATION_TIMEOUT_MS = ${screenLimitMs('claude')};`);
    expect(screen).toContain(`const AGENT_CONTENT_GENERATION_TIMEOUT_MS = ${screenLimitMs('agent-claude')};`);
  });
});
