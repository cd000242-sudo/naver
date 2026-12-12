import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, it, vi } from 'vitest';
import { prepareLdbDrafts } from '../renderer/modules/ldbDraftImport';
import { resolveSemiAutoPublishStructure } from '../renderer/utils/semiAutoHeadingExtractor';
import { buildBodyProbes, assertSingleArticleBody, collectPrePublishStats } from '../automation/prePublishAssertion';

const source = readFileSync('src/automation/editorHelpers.ts', 'utf8');
const article = [
  '이른 아침 눈을 뜨니 마당에 하얀 눈이 소복이 쌓여 있었습니다. 발자국 하나 없이 고요한 풍경이었어요.',
  '창가에 앉아 따뜻한 차를 한 잔 마시며 오늘 걸어 볼 산책로를 천천히 지도에서 골랐습니다.',
  '동네 도서관을 지나 작은 개울을 건너면 오래된 나무가 서 있는 공원이 보입니다. 산새들이 찾아왔네요.',
  '오후에는 햇빛이 강해져 나뭇가지에 걸린 눈이 사라졌습니다. 돌아오는 길에는 사진 몇 장을 남겼습니다.',
].join('\n\n');

// Run the two actual writer branches without opening or publishing to a live blog.
function sectionBody(skipImages: boolean, headings: any[], i: number, bodyText: string, locked = true) {
  const variable = skipImages ? 'cBody' : 'cleanBody';
  const start = source.indexOf('let ' + variable + " = '';");
  const end = source.indexOf(skipImages ? 'let appliedHeadingBody' : '// 1-2.', start);
  expect(start).toBeGreaterThan(0);
  expect(end).toBeGreaterThan(start);
  const code = ts.transpileModule(source.slice(start, end), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const self = { log: vi.fn(), extractBodyForHeading: vi.fn(() => bodyText) };
  const run = new Function('structured','heading','headings','bodyText','i','self','sliceBalancedUnits',
    'stripBoundaryHeading','lockedManualSections','bodyTextHasHeadingMarkers', code + '\nreturn ' + variable);
  return run({ _bodyManuallyEdited: true, _manualSectionOrderLocked: locked }, headings[i], headings,
    bodyText, i, self, (units: string[]) => units, (s: string) => s, locked, true);
}

describe.each([false, true])('semi-auto writer, skipImages=%s', skipImages => {
  it('preserves the article exactly once before a final photo-only section', () => {
    const title = '사진 모음';
    const { drafts: [draft] } = prepareLdbDrafts([{
      id: 'ldb_test', publishMode: 'draft', title: '산책', content: article + '\n\n## ' + title,
      headings: [{ title, content: '' }], images: [{ heading: title, filePath: 'data:image/png;base64,AA==' }],
    }]);
    const doc = resolveSemiAutoPublishStructure(draft.content, draft.structuredContent.headings,
      { bodyIsAuthoritative: true, preferKnownHeadings: true });
    expect(doc.orderLocked).toBe(true);
    expect(doc.introduction).toBe(article);
    expect(doc.headings).toHaveLength(1);
    expect(draft.images[0].heading).toBe(title);
    expect(sectionBody(skipImages, doc.headings, 0, draft.content, doc.orderLocked)).toBe('');
  });

  it('does not redistribute a multi-section article over a blank tail', () => {
    const headings = [{ title: '산책', content: article }, { title: '사진', content: '   ' }];
    expect(sectionBody(skipImages, headings, 0, article)).toBe(article);
    expect(sectionBody(skipImages, headings, 1, article)).toBe('');
  });

  it('keeps legacy recovery for documents without an authoritative split', () => {
    const original = article.replace(/\n\n/g, '\n');
    expect(sectionBody(skipImages, [{ title: '산책', content: '' }], 0, original, false)).toBe(original);
  });
});

describe('duplicate article guard', () => {
  it('recognizes a manuscript that was already doubled on arrival', () => {
    const doubled = article + '\n\n' + article;
    expect(() => assertSingleArticleBody(doubled, buildBodyProbes(doubled))).toThrow(/PRE_PUBLISH_BLOCKED/);
  });
  it('blocks a second complete copy despite heading markup, captions and spacing changes', () => {
    const probes = buildBodyProbes(article);
    expect(() => assertSingleArticleBody(article + '\n사진 설명\n' + article.replace(/ /g, '\n'), probes))
      .toThrow(/PRE_PUBLISH_BLOCKED/);
  });
  it('allows a repeated excerpt, a repeated source phrase and short posts', () => {
    const probes = buildBodyProbes(article);
    expect(() => assertSingleArticleBody(article + article.split('\n')[0], probes)).not.toThrow();
    expect(() => assertSingleArticleBody(article, probes)).not.toThrow();
    expect(buildBodyProbes('같은 문장입니다.'.repeat(60))).toEqual([]);
    expect(buildBodyProbes('짧은 문구')).toEqual([]);
  });
  it('uses a single editor root, never aggregated parent and child texts', async () => {
    const frame = (rootText: string) => ({ evaluate: async () => ({
      rootText, componentText: article.repeat(2), fallbackText: article.repeat(2),
      imageCount: 1, linkCardCount: 0, dividerCount: 0, tableCount: 0,
    }) }) as any;
    const probes = buildBodyProbes(article);
    await expect(collectPrePublishStats(frame(article), undefined, probes)).resolves.toBeDefined();
    await expect(collectPrePublishStats(frame(article.repeat(2)), undefined, probes)).rejects.toThrow('PRE_PUBLISH_BLOCKED');
  });
});
