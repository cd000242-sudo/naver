import { afterEach, describe, expect, it, vi } from 'vitest';
import { crawlNaverBlogWithPuppeteer } from '../naverBlogCrawler';

vi.mock('playwright-extra', () => { throw new Error('unexpected browser fallback'); });
afterEach(() => { vi.unstubAllGlobals(); });

const post = 'https://blog.naver.com/fixture/123456789';
const photo = (id: number) => 'https://postfiles.pstatic.net/sample/' + id + '.jpg';
const paragraph = (text: string) =>
  '<div class="se-component se-text"><div class="se-module-text"><p class="se-text-paragraph">' + text + '</p></div></div>';
const body = ['첫 단락', '둘째 단락', '셋째 단락'].map(prefix => paragraph(prefix + ' 긴 원문을 확인합니다.'.repeat(20))).join('');
const image = (src: string, caption = '') =>
  '<div class="se-component se-image"><div class="se-section-image"><div class="se-module-image">' +
  '<img class="se-image-resource" data-src="' + src + '"></div>' +
  (caption ? '<div class="se-caption"><p class="se-text-paragraph">' + caption + '</p></div>' : '') +
  '</div></div>';

async function crawl(markup: string) {
  const html = '<meta property="og:title" content="원제 : 네이버 블로그">' +
    '<meta property="og:image" content="' + photo(0) + '">' + markup +
    '<div class="se-main-container">' + body + '</div>';
  const fetchMobile = vi.fn(async () => new Response(html));
  vi.stubGlobal('fetch', fetchMobile);
  const result = await crawlNaverBlogWithPuppeteer(post, () => {});
  expect(fetchMobile).toHaveBeenCalledTimes(1);
  expect(result.title).toBe('원제');
  expect(result.content).toContain('긴 원문을 확인합니다.');
  return result;
}

describe('Naver mobile PostView image contexts', () => {
  it('completes a wrapped caption sentence without absorbing another scene or a control', async () => {
    const split = '</p><p class="se-text-paragraph">';
    const wrapped = paragraph(['결국 상철과 영수를 알아보고', '싶다고 정숙이 말했다.', '무관한 영자의 이야기'].join(split));
    const unsafe = paragraph(['영수는', '<button>다른 내용</button>', '광고'].join(split));
    const result = await crawl('<div class="se-main-container">' + image(photo(1)) + wrapped + image(photo(2)) + unsafe + '</div>');
    expect(result.imageContexts?.[photo(1)]).toBe('인접 본문: 결국 상철과 영수를 알아보고 싶다고 정숙이 말했다.');
    expect(result.imageContexts?.[photo(2)]).toBe('인접 본문: 영수는');
  });
  it('finds the nearest nonempty paragraph on each side within the adjacent text component', async () => {
    const text = paragraph('<br></p><p class="se-text-paragraph">​&nbsp;</p><p class="se-text-paragraph">정숙에게 꽃다발을 건넸다.</p><p class="se-text-paragraph">영자와 대화했다.</p><p class="se-text-paragraph"><br>');
    const result = await crawl('<div class="se-main-container">' + image(photo(1)) + text + image(photo(2)) + '</div>');
    expect(result.imageContexts).toEqual({
      [photo(1)]: '인접 본문: 정숙에게 꽃다발을 건넸다.',
      [photo(2)]: '인접 본문: 영자와 대화했다.',
    });
  });

  it('does not search through empty components, controls or unrelated scene boundaries', async () => {
    const blocked = paragraph('<br></p><p class="se-text-paragraph"><button>광고</button></p><p class="se-text-paragraph">다른 장면 설명');
    const result = await crawl('<div class="se-main-container">' + image(photo(1)) + paragraph('<br>') +
      paragraph('다른 사진 이야기') + '<hr>' + image(photo(2)) + blocked + '</div>');
    expect(result.imageContexts).toBeUndefined();
  });
  it('uses the public article image instead of its 80px blurred placeholder and keeps the exact context key', async () => {
    const base = 'https://mblogthumb-phinf.pstatic.net/abc/frame.jpg?type=';
    const full = base + 'w800';
    const result = await crawl('<div class="se-main-container">' +
      image(full, '첫인상 선택').replace('data-src=', 'src="' + base + 'w80_blur" data-lazy-src=') + '</div>');
    expect(result.images).toEqual([photo(0), full]);
    expect(result.imageContexts?.[full]).toContain('첫인상 선택');
  });
  it('links the exact normalized URLs to each caption and one adjacent paragraph', async () => {
    const url = photo(1) + '?type=w800&quality=90';
    const result = await crawl('<div class="se-main-container">' +
      image(url.slice(6).replace('&', '&amp;'), '네 사람의   단체 사진') +
      paragraph('멤버들이 함께 촬영한 장면이다.') + paragraph('편지에는 감사 인사를 썼다.') +
      image(photo(2)) + '</div>');
    expect(result.images).toEqual([photo(0), url, photo(2)]);
    expect(result.imageContexts).toEqual({
      [url]: '사진 설명: 네 사람의 단체 사진 · 인접 본문: 멤버들이 함께 촬영한 장면이다.',
      [photo(2)]: '인접 본문: 편지에는 감사 인사를 썼다.',
    });
  });

  it('ignores comments, widgets, controls, unrelated images and neighboring captions', async () => {
    const result = await crawl(image(photo(8), '바깥 사진') + '<div class="se-main-container">' +
      '<div class="u_cbox_area">' + image(photo(3), '댓글 사진') + '</div>' +
      '<div class="se-oglink">' + image(photo(4), '링크 카드') + '</div>' +
      image(photo(5)) + image(photo(6), '본인 계정 사진') +
      paragraph('<button>다음으로</button>네이버 인플루언서') + '</div>');
    expect(result.imageContexts).toEqual({ [photo(6)]: '사진 설명: 본인 계정 사진' });
  });

  it('scopes image groups to individual figures, retaining the first caption per URL', async () => {
    const figure = (url: string, caption: string) =>
      '<figure><img src="' + url + '"><figcaption>' + caption + '</figcaption></figure>';
    const result = await crawl('<div class="se-main-container"><div class="se-component se-imageGroup">' +
      figure(photo(0), '공연 장면') + figure(photo(2), '연습실') + figure(photo(0), '다른 설명') + '</div></div>');
    expect(result.imageContexts).toEqual({ [photo(0)]: '사진 설명: 공연 장면', [photo(2)]: '사진 설명: 연습실' });
  });

  it('bounds the context count and text without truncating the images list', async () => {
    const items = Array.from({ length: 43 }, (_, id) => image(photo(id), '사진'.repeat(150)) + paragraph('본문'.repeat(150)));
    const result = await crawl('<div class="se-main-container">' + items.join('') + '</div>');
    expect(result.images).toHaveLength(43);
    const contexts = Object.values(result.imageContexts ?? {});
    expect(contexts).toHaveLength(40);
    expect(contexts.every(value => value.length <= 240 && value.includes('인접 본문:'))).toBe(true);
  });

  it('omits contexts altogether when the only image is outside the editor', async () => {
    const result = await crawl(image(photo(3), '댓글 사진'));
    expect(result.imageContexts).toBeUndefined();
  });
});
