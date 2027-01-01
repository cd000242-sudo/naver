import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { insertBusinessCard } from '../automation/businessCardTail';
import { resolveNaverRunOptions } from '../automation/runOptionsPolicy';
import { businessCardOf, phoneWithDashes } from '../image/businessCard';
import { businessCardHtml } from '../image/businessCardHtml';
import { snapshotScheduledPublication } from '../main/services/previousPostBoundary';

/**
 * [2026-06-12 → 2026-12-30 → 2027-01-01] The shop's contact card, halfway through its article and at the end.
 * Its look and its pictures: businessCardPictures0101.test.ts.
 * The first version of this file only looked for words in the sources and stayed green while two hand-over steps dropped the shop form,
 * so no published article ever had the table.
 */
const SHOP = {
  name: '한결타일', phone: '01012345678', kakao: 'hankyeol_tile', address: '부산 해운대구 좌동순환로 123', hours: '08:00 ~ 20:00',
  region: '부산, 울산', serviceArea: 'regional', industry: '타일 시공', researchUrl: 'https://www.hankyeoltile.co.kr/',
};
const read = (...parts: string[]): string => fs.readFileSync(path.join(process.cwd(), 'src', ...parts), 'utf8').replace(/\r\n/g, '\n');

describe('the card', () => {
  it('shows what the owner typed, the phone number first and largest', () => {
    const card = businessCardOf(SHOP)!;
    expect(card.name).toBe('한결타일');
    expect(card.lines).toEqual(['타일 시공', '부산, 울산']);
    expect(card.rows.map(({ label, value }) => `${label} ${value}`)).toEqual([
      '전화 010-1234-5678', '카카오톡 hankyeol_tile', '운영시간 08:00 ~ 20:00', '주소 부산 해운대구 좌동순환로 123', '홈페이지 hankyeoltile.co.kr',
    ]);
    expect(card.rows.filter((row) => row.main).map((row) => row.label)).toEqual(['전화']);
  });

  it('leaves out every empty field and never fills one in', () => {
    const card = businessCardOf({ name: '새봄누수', phone: '051-000-1234', address: ' ', hours: undefined, serviceArea: 'nationwide', region: '서울' })!;
    expect(card.rows).toHaveLength(1);
    expect(card.lines).toEqual([]);
    expect(card.manager).toBeNull();
  });

  it('is not made without a way to reach the shop', () => {
    for (const info of [undefined, null, 'x', {}, { name: '한결타일', address: '부산' }]) expect(businessCardOf(info)).toBeNull();
  });

  it('puts KakaoTalk in large letters only when there is no phone and it fits on one line', () => {
    const mainOf = (info: object): string[] => businessCardOf(info)!.rows.filter((row) => row.main).map((row) => row.label);
    expect(mainOf({ name: 'A', kakao: 'shop_id' })).toEqual(['카카오톡']);
    expect(mainOf({ name: 'A', kakao: 'https://open.kakao.com/o/sAbCdEfG' })).toEqual([]);
    expect(businessCardOf({ name: 'A', kakao: 'https://open.kakao.com/o/sAbCdEfG' })!.rows[0].value).toBe('open.kakao.com/o/sAbCdEfG');
  });

  it.each([
    ['01012345678', '010-1234-5678'], ['0212345678', '02-1234-5678'], ['021234567', '02-123-4567'], ['0510001234', '051-000-1234'],
    ['15881234', '1588-1234'], ['050712345678', '0507-1234-5678'], ['010 1234 5678', '010 1234 5678'], ['12345', '12345'],
  ])('writes the phone number %s as %s', (typed, shown) => expect(phoneWithDashes(typed)).toBe(shown));

  it('asks the reader to get in touch, only by the ways the shop gave', () => {
    const askOf = (info: object): string => businessCardOf(info)!.ask;
    expect(askOf({ name: 'A', phone: '051-000-1234' })).toBe('궁금한 점은 전화로 편하게 연락 주세요');
    expect(askOf({ name: 'A', kakao: 'shop_id' })).toBe('궁금한 점은 카카오톡으로 편하게 연락 주세요');
  });

  it('says how far the shop comes, when it is a shop that comes to the customer', () => {
    const callOf = (info: object): string => businessCardOf({ phone: '051-000-1234', ...info })!.call;
    expect(callOf(SHOP)).toBe('부산 · 울산 어디든 달려갑니다');
    expect(callOf({ name: '새봄누수', serviceArea: 'nationwide', region: '서울' })).toBe('전국 어디든 달려갑니다');
    expect(callOf({ name: '온돌설비' })).toBe('계신 곳으로 달려갑니다');
    for (const industry of ['치과', '카페', '자동차 정비']) expect(callOf({ industry, region: '부산' })).toBe('');
    expect(callOf({ industry: '미용실', extra: '출장 가능' })).toBe('계신 곳으로 달려갑니다');
    const html = businessCardHtml(businessCardOf(SHOP)!);
    expect(html).toContain('부산 · 울산 어디든 달려갑니다</div>전화나 카카오톡으로 편하게 문의 주세요');
  });

  it('does not let typed text become markup', () => {
    const html = businessCardHtml(businessCardOf({ name: '<b>타일</b>', phone: '01012345678', address: '"3층" & 옥상' })!);
    expect(html).toContain('&lt;b&gt;타일&lt;/b&gt;');
    expect(html).toContain('&quot;3층&quot; &amp; 옥상');
    expect(html).not.toContain('<b>');
    expect(html).not.toContain('SPECIFICATION');
  });
});

describe('putting it in', () => {
  function editor() {
    const steps: string[] = [];
    return {
      steps,
      self: { log: (line: string) => { steps.push(line); }, delay: async () => undefined, insertBase64ImageAtCursor: vi.fn(async (file: string) => { steps.push(`그림 ${file}`); }) },
      page: { keyboard: { press: vi.fn(async () => undefined) } },
    };
  }

  it('draws the card and puts it at the cursor', async () => {
    const { self, page } = editor();
    const draw = vi.fn(async () => 'card.png');
    expect(await insertBusinessCard(self, page, { businessInfo: SHOP }, {}, 'middle', draw)).toBe(true);
    expect(draw).toHaveBeenCalledWith(expect.objectContaining({ name: '한결타일' }), 'middle');
    expect(self.insertBase64ImageAtCursor).toHaveBeenCalledWith('card.png');
  });

  it('touches no other article and no strict text-only one', async () => {
    const { self, page } = editor();
    const draw = vi.fn(async () => 'card.png');
    expect(await insertBusinessCard(self, page, {}, {}, 'end', draw)).toBe(false);
    expect(await insertBusinessCard(self, page, { businessInfo: SHOP }, { _contentQualityV3Required: true }, 'end', draw)).toBe(false);
    expect(await insertBusinessCard(self, page, { businessInfo: { name: '이름만' } }, {}, 'end', draw)).toBe(false);
    expect(draw).not.toHaveBeenCalled();
    expect(page.keyboard.press).not.toHaveBeenCalled();
  });

  it('never stops the article when the card cannot be drawn', async () => {
    const { self, page, steps } = editor();
    expect(await insertBusinessCard(self, page, { businessInfo: SHOP }, {}, 'end', async () => { throw new Error('브라우저 없음'); })).toBe(false);
    expect(steps.join('\n')).toContain('발행은 계속');
    expect(page.keyboard.press).not.toHaveBeenCalled();
  });

  it('stands under the closing words, before links and hashtags', () => {
    const source = read('automation', 'editorHelpers.ts');
    const at = source.indexOf("structured as any, 'end')");
    expect(at).toBeGreaterThan(source.indexOf("kind: 'conclusion'"));
    expect(at).toBeLessThan(source.indexOf('const tailPlan = planEditorTail('));
  });

  it('stands halfway as well, after a whole section and before the next one starts', () => {
    const source = read('automation', 'editorHelpers.ts');
    const at = source.indexOf('if (i === middleCardAfter(headings.length,');
    expect(at).toBeGreaterThan(source.indexOf('for (let i = 0; i < headings.length; i++)'));
    expect(at).toBeLessThan(source.indexOf('// e) 다음 섹션 준비'));
    expect(source.slice(at, at + 260)).toContain("structured as any, 'middle')");
  });
});

describe('the shop form on its way to the editor', () => {
  it('survives the last option step', () => {
    const resolved = resolveNaverRunOptions({
      runOptions: { title: '제목', content: '본문입니다.', contentMode: 'business', businessInfo: SHOP } as never, defaults: {}, log: vi.fn(),
    });
    expect(resolved.businessInfo).toEqual(SHOP);
  });

  it('is kept with a post that waits in the app for its time', () => {
    expect(snapshotScheduledPublication({ blogId: 'a', businessInfo: SHOP }).businessInfo).toEqual(SHOP);
    expect(snapshotScheduledPublication({ blogId: 'a' })).toEqual({ blogId: 'a' });
    expect(read('main.ts')).toContain('businessInfo: postData.businessInfo ?? post.businessInfo');
  });

  it('is handed over by the screens that publish (the steps after them: businessCardHandoff1230.test.ts)', () => {
    expect(read('renderer', 'modules', 'fullAutoFlow.ts')).toContain('businessInfo: isBusinessPost ? (window._businessInfo || undefined) : undefined,');
    expect(read('renderer', 'modules', 'multiAccountManager.ts')).toMatch(/businessInfo: queueItem\.contentMode === 'business' \? \(queueItem\.businessInfo/);
  });
});
