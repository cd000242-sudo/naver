// @vitest-environment happy-dom
/**
 * [2026-12-16 사장님] The progress window's "가져온 사진" row: a few small thumbnails that pile up while the
 * collection runs, and one short line under them that says where the picture came from.
 * Only what the main process may send is drawn: a small data-URL thumbnail and plain text.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  ISSUE_COLLECT_GALLERY_MAX, issueCollectGalleryAccept, issueCollectGalleryNext, issueCollectGalleryReset, issueCollectGalleryShow,
} from '../renderer/modules/issueCollectGallery';

const thumb = 'data:image/jpeg;base64,AAAA';
const scene = (n: number, extra: Record<string, unknown> = {}) => ({
  id: `file:///C:/tmp/yt-${n}.jpg`, kind: 'scene', thumb, label: `방송 장면 · KBS News 「날씨」 ${n}초`,
  sourceUrl: `https://www.youtube.com/watch?v=good0000001&t=${n}s`, ...extra,
});
const strip = () => document.getElementById('ai-progress-photos');
const thumbs = () => [...document.querySelectorAll<HTMLElement>('#ai-progress-photos [data-photo-id]')];
const caption = () => document.querySelector('#ai-progress-photos [data-role="caption"]')?.textContent || '';
const count = () => document.querySelector('#ai-progress-photos [data-role="count"]')?.textContent || '';

beforeEach(() => {
  issueCollectGalleryReset();
  document.body.innerHTML = '<div id="ai-progress-modal"><div class="nv-meta"></div><div id="ai-progress-log"></div></div>';
});

describe('issueCollectGalleryAccept', () => {
  it('takes an id and a label, and only a small data-URL picture', () => {
    expect(issueCollectGalleryAccept(scene(40))).toMatchObject({ id: 'file:///C:/tmp/yt-40.jpg', thumb, label: '방송 장면 · KBS News 「날씨」 40초' });
    expect(issueCollectGalleryAccept({ id: 'a', label: '기사 사진 · 연합뉴스', thumb: 'https://evil.example.com/x.jpg' })).toEqual({ id: 'a', label: '기사 사진 · 연합뉴스' });
    expect(issueCollectGalleryAccept({ id: 'a', label: 'x', thumb: 'javascript:alert(1)' })).toEqual({ id: 'a', label: 'x' });
    expect(issueCollectGalleryAccept({ id: 'a', label: 'x', sourceUrl: 'file:///C:/secret.txt' })).toEqual({ id: 'a', label: 'x' });
  });
  it('refuses anything without an id or a label', () => {
    expect(issueCollectGalleryAccept(null)).toBeNull();
    expect(issueCollectGalleryAccept({ id: '', label: 'x' })).toBeNull();
    expect(issueCollectGalleryAccept({ id: 'a' })).toBeNull();
    expect(issueCollectGalleryAccept('text')).toBeNull();
  });
});

describe('issueCollectGalleryNext', () => {
  const item = (id: string, extra: Record<string, unknown> = {}) => ({ id, label: id, ...extra });
  it('adds new pictures at the end without changing the list it was given', () => {
    const before = [item('a')];
    const after = issueCollectGalleryNext(before, item('b'));
    expect(after.map(entry => entry.id)).toEqual(['a', 'b']);
    expect(before).toHaveLength(1);
  });
  it('updates a picture already shown in its place and keeps its thumbnail', () => {
    const after = issueCollectGalleryNext([item('a', { thumb }), item('b')], item('a', { placed: true, label: '배치됨' }));
    expect(after).toEqual([{ id: 'a', thumb, placed: true, label: '배치됨' }, { id: 'b', label: 'b' }]);
  });
  it('keeps only the most recent few', () => {
    let items: ReturnType<typeof issueCollectGalleryNext> = [];
    for (let n = 1; n <= ISSUE_COLLECT_GALLERY_MAX + 3; n++) items = issueCollectGalleryNext(items, item(String(n)));
    expect(items).toHaveLength(ISSUE_COLLECT_GALLERY_MAX);
    expect(items.at(-1)!.id).toBe(String(ISSUE_COLLECT_GALLERY_MAX + 3));
    expect(items[0].id).toBe('4');
  });
});

describe('the row in the progress window', () => {
  it('appears above the log with the first picture and says where it came from', () => {
    expect(strip()).toBeNull();
    expect(issueCollectGalleryShow(scene(40))).toBe(true);
    expect(strip()!.nextElementSibling?.id).toBe('ai-progress-log');
    expect(thumbs()).toHaveLength(1);
    expect(thumbs()[0].querySelector('img')!.getAttribute('src')).toBe(thumb);
    expect(caption()).toBe('방송 장면 · KBS News 「날씨」 40초');
    expect(count()).toBe('가져온 사진 1장');
  });

  it('piles pictures up, shows the newest line, and keeps a few thumbnails while counting all', () => {
    for (let n = 1; n <= ISSUE_COLLECT_GALLERY_MAX + 2; n++) issueCollectGalleryShow(scene(n));
    expect(thumbs()).toHaveLength(ISSUE_COLLECT_GALLERY_MAX);
    expect(caption()).toBe(`방송 장면 · KBS News 「날씨」 ${ISSUE_COLLECT_GALLERY_MAX + 2}초`);
    expect(count()).toBe(`가져온 사진 ${ISSUE_COLLECT_GALLERY_MAX + 2}장`);
  });

  it('does not show the same picture twice when it is later placed under a heading', () => {
    issueCollectGalleryShow(scene(40));
    issueCollectGalleryShow(scene(41));
    issueCollectGalleryShow({ id: scene(40).id, kind: 'scene', placed: true, heading: '골절', label: '방송 장면 · KBS News 「날씨」 40초' });
    expect(thumbs()).toHaveLength(2);
    expect(count()).toBe('가져온 사진 2장');
    expect(thumbs()[0].getAttribute('data-placed')).toBe('true');
    expect(thumbs()[0].querySelector('img')!.getAttribute('src')).toBe(thumb);
  });

  it('shows the line of the thumbnail the owner clicks', () => {
    issueCollectGalleryShow(scene(40));
    issueCollectGalleryShow(scene(41));
    thumbs()[0].click();
    expect(caption()).toBe('방송 장면 · KBS News 「날씨」 40초');
  });

  it('draws text as text and never loads a picture from an address', () => {
    issueCollectGalleryShow({ id: 'x', label: '<img src=x onerror=alert(1)>', thumb: 'https://evil.example.com/a.jpg' });
    expect(caption()).toBe('<img src=x onerror=alert(1)>');
    expect(strip()!.querySelectorAll('img')).toHaveLength(0);
    expect(thumbs()).toHaveLength(1);
  });

  it('ignores a broken preview and a window that is not open', () => {
    expect(issueCollectGalleryShow({ nope: true })).toBe(false);
    document.body.innerHTML = '';
    expect(issueCollectGalleryShow(scene(40))).toBe(false);
  });

  it('is cleared for the next collection', () => {
    issueCollectGalleryShow(scene(40));
    issueCollectGalleryReset();
    expect(strip()).toBeNull();
    issueCollectGalleryShow(scene(41));
    expect(count()).toBe('가져온 사진 1장');
  });
});
