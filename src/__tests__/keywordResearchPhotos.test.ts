import { describe, it, expect } from 'vitest';
import { collectResearchPhotos, rememberResearchPhotos, readResearchPhotos, orderResearchScenes } from '../crawler/issueHarness/researchPhotos';

describe('기사 수집에서 이미지 검수까지 공개 자료 연결', () => {
  const news = { title: '35기 영수의 선택', link: 'https://m.entertain.naver.com/article/109/1234', publishedAt: '2026-12-16T16:00:00.000Z' };
  const photo = 'https://imgnews.pstatic.net/image/109/001.jpg';
  it('본문과 관계없는 사진과 흐린 미리보기를 제외한 다음 20장까지 보존한다', () => {
    const link = 'https://blog.naver.com/fixture/123';
    const images = Array.from({ length: 48 }, (_, index) => 'https://postfiles.pstatic.net/' + index + '.jpg');
    const blur = images[0] + '?type=w80_blur';
    const imageContexts = Object.fromEntries([blur, ...images.slice(23)].map(url => [url, '인접 본문: 첫인상 선택']));
    const found = collectResearchPhotos({ ...news, link, images: [blur, ...images], imageContexts });
    expect(found.map(p => p.url)).toEqual(images.slice(23, 43));
  });
  it('검색어나 기사 제목을 사진 근거로 재사용하지 않고 장면에 맞는 인접 설명부터 검사한다', () => {
    const frames = collectResearchPhotos({ ...news, images: [photo, photo + '2', photo + '3'],
      imageContexts: { [photo]: '인접 본문: 영수가 영자와 차에서 대화했다', [photo + '2']: '사진 설명: 정숙에게 꽃다발을 건넨 영수' } });
    expect(frames[2].photoCaption).toBeUndefined();
    expect(orderResearchScenes(frames, '영수가 정숙에게 꽃다발을 건네는 장면')[0].url).toBe(photo + '2');
    expect(orderResearchScenes(frames, '영수와 영자가 차에서 대화하는 장면')[0].url).toBe(photo);
    expect(orderResearchScenes(frames, '')).toEqual(frames);
  });
  it('공개 네이버 사진만 보존하고 본문에서 주입한 주소, 중복, 자격 증명을 제외한다', () => {
    const images = [photo, photo, 'http://127.0.0.1/a', 'https://imgnews.pstatic.net.invalid/a', 'data:test', 'https://user@imgnews.pstatic.net/a'];
    const items = collectResearchPhotos({ ...news, images });
    expect(items).toMatchObject([{ url: photo, pageUrl: news.link, sourcePublishedAt: news.publishedAt, caption: news.title }]);
    expect(collectResearchPhotos({ ...news, images, link: 'https://example.org/abc' })).toEqual([]);
    expect(collectResearchPhotos({ ...news, images: [] })).toEqual([]);
  });
  it('정확한 키워드의 이번 검색만 짧게 유지하고 최신 기사와 블로그 출처를 구분한다', () => {
    const page = 'https://blog.naver.com/blog/123';
    const frame = 'https://postfiles.pstatic.net/a.jpg';
    const blog = collectResearchPhotos({ ...news, link: page, images: ['https://postfiles.pstatic.net/comment.jpg', frame],
      imageContexts: { [frame]: '인접 본문: 선택' } });
    expect(blog.map(c => c.url)).toEqual([frame]);
    expect(collectResearchPhotos({ ...news, link: page, images: [frame] })).toEqual([]);
    const articles = collectResearchPhotos({ ...news, images: [photo] });
    rememberResearchPhotos('35기 영수', [...blog, ...articles], 1000);
    expect(readResearchPhotos('35기 영수', 2000).map(x => x.sourceName)).toEqual(['news-og','naver']);
    expect(readResearchPhotos('35기 영숙', 2000)).toEqual([]);
    expect(readResearchPhotos('35기 영수', 3601000)).toEqual([]);
    rememberResearchPhotos('35기 영수', [], 2000);
    expect(readResearchPhotos('35기 영수', 2001)).toEqual([]);
  });
});
