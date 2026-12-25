// Sections are cut where the heading has a line of its own, not where its words first appear (2026-12-26).
import { describe, expect, it, vi } from 'vitest';
import type { StructuredContent } from '../contentGenerator';
import { extractBodyForHeading } from '../automation/editorHelpers';
import { findHeadingLine, findHeadingTitle } from '../content/headingLine';
import { runDeskEdit } from '../content/deskEdit/deskEdit';
import { applySectionEdits, buildArticleModel } from '../quality/critique/sectionModel';

const ONE = '산 사람들이 제일 좋아한 점은 따로 있어요\n사려다 멈추는 이유 하나부터 볼게요\n그다음에 좋은 점으로 가면 돼요\n이 줄까지가 첫 대목이에요';
const TWO = '바지가 조금 길다는 말이 있었어요\n한 단 접으면 딱 맞아요\n키가 크면 그대로 입어도 되고요\n소매는 손목에서 딱 끝나요\n빨고 나서도 길이가 그대로라 편해요';
const headings = [{ title: '왜 하필 이 잠옷일까', content: ONE }, { title: '사려다 멈추는 이유 하나', content: TWO }];
const content = {
  selectedTitle: '커플 잠옷 고르기 전에 볼 것', introduction: '겨울 밤에 입을 잠옷을 찾고 있었어요 그것도 둘이서요', headings, conclusion: '둘이 맞춰 입기 좋은 옷이에요',
  bodyPlain: `겨울 밤에 입을 잠옷을 찾고 있었어요 그것도 둘이서요\n\n왜 하필 이 잠옷일까\n${ONE}\n\n사려다 멈추는 이유 하나\n${TWO}\n\n둘이 맞춰 입기 좋은 옷이에요`,
} as unknown as StructuredContent;

describe('findHeadingTitle', () => {
  it('prefers the line of its own and accepts marks, numbers and a colon', () => {
    const text = '앞줄에 걱정 하나 라는 말이 있어요\n## 2. **걱정 하나**\n본문';
    expect(findHeadingTitle(text, '걱정 하나')).toBe(text.lastIndexOf('걱정 하나'));
    expect(findHeadingTitle('걱정 하나: 본문이 바로 이어져요', '걱정 하나')).toBe(0);
  });
  it('falls back to the first place, and says -1 for a missing one', () => {
    expect(findHeadingTitle('줄 가운데 걱정 하나 있어요', '걱정 하나')).toBe(6);
    expect(findHeadingLine('줄 가운데 걱정 하나 있어요', '걱정 하나')).toBe(-1);
    expect(findHeadingTitle('다른 말', '걱정 하나')).toBe(-1);
  });
});

describe('a heading whose words stand in the section before', () => {
  it('is cut at its own line by the section model', () => {
    const [, first, second] = buildArticleModel(content).sections;
    expect(first?.text).toBe(ONE);
    expect(second?.text).toBe(TWO);
  });
  it('is cut at its own line by the publisher', () => {
    const self = { log: vi.fn() };
    expect(extractBodyForHeading(self, String(content.bodyPlain), headings[0].title, 0, 2, headings)).toBe(ONE);
    expect(extractBodyForHeading(self, String(content.bodyPlain), headings[1].title, 1, 2, headings)).toContain('바지가 조금 길다는');
    expect(extractBodyForHeading(self, String(content.bodyPlain), headings[1].title, 1, 2, headings)).not.toContain('그다음에 좋은 점으로');
  });
  it('gets its new title on its own line', async () => {
    const reply = '@@ 소제목\n<<<\n사려다 멈추는 이유 하나\n===\n바지 길이가 걱정이라면\n>>>\n';
    const out = await runDeskEdit({ content, mode: 'affiliate', material: '잠옷 자료가 이어진다. '.repeat(40), today: '2026년 12월 26일', titleLocked: false, env: {}, onLog: () => {}, resolveCall: async () => async () => reply });
    expect(out.changed).toBe(1);
    expect(out.content.bodyPlain).toContain('사려다 멈추는 이유 하나부터 볼게요');
    expect(out.content.bodyPlain).toContain('\n바지 길이가 걱정이라면\n');
  });
});

describe('the very same line said in the section before', () => {
  const said = '병원 이야기도 나왔는데\n첫 공개는 내년 6월이에요\n벌써 기다려지는 소식이었어요 정말로요';
  const next = '기부금은 소아 환자 치료비로 쓰여요\n가족들 짐을 덜어 주려는 거죠 그게 제일 커요';
  const twice = [{ title: '짧았던 대답', content: said }, { title: '첫 공개는 내년 6월이에요', content: next }];
  const body = `짧았던 대답\n\n${said}\n\n첫 공개는 내년 6월이에요\n\n${next}`;
  it('is told from the heading by what follows, or by the blank line before it', () => {
    expect(findHeadingLine(body, twice[1].title, 0, next)).toBe(body.lastIndexOf(twice[1].title));
    expect(findHeadingLine(body, twice[1].title)).toBe(body.lastIndexOf(twice[1].title));
  });
  it('stays in its section for the model and the publisher', () => {
    const model = buildArticleModel({ ...content, introduction: '', conclusion: '', headings: twice, bodyPlain: body } as unknown as StructuredContent);
    expect(model.sections.map((s) => s.text)).toEqual([said, next]);
    const self = { log: vi.fn() };
    expect(extractBodyForHeading(self, body, twice[0].title, 0, 2, twice)).toBe(said);
    expect(extractBodyForHeading(self, body, twice[1].title, 1, 2, twice)).toBe(next);
  });
});

describe('a change that cannot be written into the body', () => {
  it('is left out instead of splitting the headings from the body', () => {
    const torn = { ...content, bodyPlain: `왜 하필 이 잠옷일까\n${ONE}` } as StructuredContent;
    const model = buildArticleModel(torn);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const out = applySectionEdits(torn, model, { s2: '새로 쓴 대목이에요' });
    expect(out.headings?.[1]?.content).toBe(TWO);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('찾지 못해'));
    warn.mockRestore();
  });
});
