// @vitest-environment happy-dom
/**
 * [2026-12-16 사장님] Reference covers of other blogs are shown as "looked at, not taken": they never count as a
 * collected photo. Also the wiring: only the image tab's handler runs the cover step, the unattended daily collection
 * does not, and the collector core (harness / funnel) has no path from a reference cover to a candidate photo.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { issueCollectGalleryAccept, issueCollectGalleryReset, issueCollectGalleryShow } from '../renderer/modules/issueCollectGallery';

const thumb = 'data:image/jpeg;base64,AAAA';
const cover = (n: number) => ({ id: `https://blogthumb.pstatic.net/b${n}/c.jpg`, kind: 'reference', thumb, label: `참고 표지 · 블로그 ${n}`, sourceUrl: `https://blog.naver.com/b${n}/100${n}` });
const photo = (n: number) => ({ id: `https://img.yna.co.kr/${n}.jpg`, kind: 'photo', thumb, label: '기사 사진 · 연합뉴스', placed: true });
const text = (role: string) => document.querySelector(`#ai-progress-photos [data-role="${role}"]`)?.textContent || '';
const photoButtons = () => [...document.querySelectorAll('#ai-progress-photos [data-photo-id]')];
const coverThumbs = () => [...document.querySelectorAll('#ai-progress-photos [data-reference-id]')];

beforeEach(() => {
  issueCollectGalleryReset();
  document.body.innerHTML = '<div id="ai-progress-modal"><div id="ai-progress-log"></div></div>';
});

describe('참고한 표지 줄', () => {
  it('marks a reference preview and nothing else', () => {
    expect(issueCollectGalleryAccept(cover(1))).toMatchObject({ id: cover(1).id, reference: true });
    expect(issueCollectGalleryAccept(photo(1))).not.toHaveProperty('reference');
    expect(issueCollectGalleryAccept({ id: 'a', label: 'x', kind: 'scene' })).toEqual({ id: 'a', label: 'x' });
  });

  it('draws reference covers on their own line, not among the collected photos', () => {
    expect(issueCollectGalleryShow(cover(1))).toBe(true);
    expect(issueCollectGalleryShow(cover(2))).toBe(true);
    expect(text('reference-count')).toBe('참고한 표지 2개 (가져오지 않음)');
    expect(coverThumbs()).toHaveLength(2);
    expect(photoButtons()).toHaveLength(0);
    expect(text('count')).not.toMatch(/가져온 사진 [1-9]/);
    expect(document.querySelectorAll('#ai-progress-photos')).toHaveLength(1);
  });

  it('keeps the collected-photo count free of reference covers', () => {
    issueCollectGalleryShow(cover(1));
    issueCollectGalleryShow(photo(1));
    issueCollectGalleryShow(cover(2));
    expect(text('count')).toBe('가져온 사진 1장');
    expect(photoButtons()).toHaveLength(1);
    expect(text('reference-count')).toBe('참고한 표지 2개 (가져오지 않음)');
    expect(text('caption')).toBe('기사 사진 · 연합뉴스');
  });

  it('counts the same cover once and starts empty after a reset', () => {
    issueCollectGalleryShow(cover(1));
    issueCollectGalleryShow(cover(1));
    expect(text('reference-count')).toBe('참고한 표지 1개 (가져오지 않음)');
    issueCollectGalleryReset();
    document.body.innerHTML = '<div id="ai-progress-modal"><div id="ai-progress-log"></div></div>';
    issueCollectGalleryShow(photo(1));
    expect(text('reference-count')).toBe('');
    expect(coverThumbs()).toHaveLength(0);
  });

  it('draws only a data-URL thumbnail and plain text for a reference', () => {
    issueCollectGalleryShow({ ...cover(1), thumb: 'https://blogthumb.pstatic.net/b1/c.jpg', label: '<img src=x onerror=1>' });
    expect(document.querySelectorAll('#ai-progress-photos img')).toHaveLength(0);
    expect(text('reference-count')).toBe('참고한 표지 1개 (가져오지 않음)');
  });
});

describe('배선', () => {
  const read = (rel: string): string => readFileSync(join(process.cwd(), 'src', rel), 'utf8');
  const NEW_FILES = ['crawler/issueHarness/coverReference.ts', 'crawler/issueHarness/coverBrief.ts', 'main/services/issueCoverStage.ts'];

  it('runs the cover step from the image tab handler, and in unattended runs shows references only where a progress window listens', () => {
    const handler = read('main/ipc/issueCollectHandlers.ts');
    expect(handler).toContain("from '../services/issueCoverStage.js'");
    expect(handler).toMatch(/plan:\s*createCoverBriefPlan\(runPlanStage,\s*\{\s*onReference:\s*live\.onReference,\s*ownBlogId\s*\}\)/);
    // The owner's own posts are not a reference: the saved login ID is the default blog address (best effort, compared locally only).
    expect(handler).toMatch(/ownBlogId = String\(config\.savedNaverId \|\| ''\)\.trim\(\) \|\| undefined;/);
    expect(handler).not.toMatch(/plan:\s*runPlanStage\b/);
    const daily = read('main/services/dailyImageCollect.ts');
    // [2026-12-28 owner "this has to work by itself"] Full auto collects like the button; a one-slot request keeps the quick search.
    expect(daily).toMatch(/plan: whole \? \(await import\('\.\/issueCoverStage\.js'\)\)\.createCoverBriefPlan\(runPlanStage, \{ ownBlogId, \.\.\.\(live \? \{ onReference: live\.onReference \} : \{\}\) \}\) : runPlanStage/);
    // [2026-12-28 owner "it is the same thing as the button"] The gallery exists only for a whole article with a listening window.
    expect(read('main/services/collectPhotosEngine.ts')).toMatch(/const live = wholeArticle && runtime\.preview \? createIssueCollectLive\(/);
  });

  it('keeps the collector core unaware of reference covers', () => {
    for (const rel of ['crawler/issueHarness/harness.ts', 'crawler/issueHarness/funnel.ts']) {
      expect(read(rel), rel).not.toMatch(/coverReference|coverBrief|CoverReference/);
    }
  });

  it('gives a reference cover no way to become a candidate photo', () => {
    for (const rel of NEW_FILES) expect(read(rel), rel).not.toContain('IssueCandidateImage');
    expect(read('main/services/issueCollectLive.ts')).toMatch(/kind: 'scene' \| 'photo' \| 'reference'/);
  });

  it('keeps every touched file under 300 lines', () => {
    const touched = [...NEW_FILES, 'main/ipc/issueCollectHandlers.ts', 'main/services/issueCollectLive.ts', 'renderer/modules/issueCollectGallery.ts',
      '__tests__/coverReference.test.ts', '__tests__/coverBrief.test.ts', '__tests__/issueCoverStage.test.ts', '__tests__/coverReferenceGallery.test.ts'];
    for (const rel of touched) expect(read(rel).split('\n').length, rel).toBeLessThan(300);
  });
});
