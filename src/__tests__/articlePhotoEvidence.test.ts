import { describe, expect, it } from 'vitest';
import { extractArticlePhotoEvidence } from '../crawler/issueHarness/sources/articlePhotoEvidence.js';

const PAGE = 'https://news.example.com/story/123';

describe('기사 본문 사진 근거', () => {
  it('실제 헤럴드 구조: article 태그인 기자·추천 영역 대신 명시된 본문만 읽고 내부 링크카드도 제외한다', () => {
    const html = `<main class="div_layout">
      <section class="section_editor"><article class="editor"><div class="editor_info"><a class="editor_img"><img src="/svc/user/avatar.jpg" alt="기자 이름"></a></div></article></section>
      <section class="section_view"><article id="articleText" class="article-view article-body">
        <div class="article-photo-wrap size-l align-c"><figure class="article-img"><img src="/news/original.jpg" alt="[유튜브 채널 출처]"></figure></div>
        <div class="article-openlink-vertical"><a href="/article/other"><figure class="article-link-img"><img src="/news/unrelated.jpg" alt="다른 기사 제목"></figure></a></div>
        <article class="google_news"><a href="https://news.google.com/"><div class="ico_google_news"><img src="/image/ico_google_news.jpg" alt="Google News Icon"></div></a></article>
      </article><article class="by_line"><div class="by_line_warp"><div class="profile"><a><img src="/svc/user/avatar.jpg"></a></div></div></article>
      <article class="thistime_news"><div class="news_img"><a href="/article/another"><img src="/news/another.jpg" alt="다른 뉴스"></a></div></article></section>
    </main>`;
    expect(extractArticlePhotoEvidence(html, 'https://biz.heraldcorp.com/article/10958294?ref=naver'))
      .toEqual([{ image: 'https://biz.heraldcorp.com/news/original.jpg', caption: '[유튜브 채널 출처]' }]);
  });

  it('본문 내부 기자 아바타·아이콘은 제외하되 원본사진 링크와 편지 자료는 유지한다', () => {
    const html = `<article><div class="reporter-profile"><img src="/avatar.jpg" alt="기자"></div>
      <span class="icon"><img src="/service.jpg"></span>
      <figure><a href="https://cdn.example.com/full.jpg"><img src="https://cdn.example.com/full.jpg" alt="편지 원문"></a><figcaption>출처: 공식 SNS</figcaption></figure></article>`;
    const photos = extractArticlePhotoEvidence(html, PAGE);
    expect(photos).toHaveLength(1);
    expect(photos[0]).toMatchObject({ image: 'https://cdn.example.com/full.jpg', credit: '출처: 공식 SNS' });
  });

  it('대표 사진 뒤의 자필 편지도 캡션과 명시 출처를 붙여 수집한다', () => {
    const html = `<meta property="og:image" content="https://cdn.example.com/portrait.jpg">
      <article><figure><img src="/photo/portrait.jpg" alt="활동 재개 사진"></figure>
      <figure><img data-original="//cdn.example.com/letter.jpg" src="/loading.gif" alt="공개한 자필 편지">
      <figcaption>팬들에게 전한 활동 재개 편지. 출처: 공식 SNS</figcaption></figure></article>`;
    const photos = extractArticlePhotoEvidence(html, PAGE);
    expect(photos.map(p => p.image)).toEqual(['https://news.example.com/photo/portrait.jpg', 'https://cdn.example.com/letter.jpg']);
    expect(photos[1].caption).toContain('공개한 자필 편지');
    expect(photos[1].caption).toContain('팬들에게 전한 활동 재개 편지');
    expect(photos[1].credit).toBe('출처: 공식 SNS');
    expect(photos[0].credit).toBeUndefined();
  });

  it.each(['#dic_area', '.newsct_article', '#articleBodyContents', '#newsEndContents', '#article-view-content-div', '.article-body', '.article_body'])('한국 기사 본문 %s와 바로 옆 캡션을 읽는다', (selector) => {
    const attr = selector.startsWith('#') ? `id="${selector.slice(1)}"` : `class="${selector.slice(1)}"`;
    const [photo] = extractArticlePhotoEvidence(`<div ${attr}><span class="end_photo_org"><img src="../camp.jpg"><em class="img_desc">캠핑장에서 나눈 대화 [사진=제공처]</em></span></div>`, PAGE);
    expect(photo.image).toBe('https://news.example.com/camp.jpg');
    expect(photo.caption).toContain('캠핑장에서 나눈 대화');
    expect(photo.credit).toBe('[사진=제공처]');
  });

  it('본문 영역의 광고, 추천, 머리말, 꼬리말, 로고와 추적 픽셀을 제외한다', () => {
    const html = `<main><nav><img src="/nav.jpg"></nav><header><img src="/head.jpg"></header>
      <aside><img src="/aside.jpg"></aside><footer><img src="/foot.jpg"></footer>
      <div class="related-articles"><img src="/related.jpg"></div><div class="ad_area"><img src="/ad.jpg"></div>
      <img src="/logo/site.jpg"><img src="/tracking.jpg" width="1" height="1">
      <img src="/ok.jpg" width="700" height="400"></main>`;
    expect(extractArticlePhotoEvidence(html, PAGE).map(p => p.image)).toEqual(['https://news.example.com/ok.jpg']);
  });

  it('원본 lazy 속성을 우선하고 srcset 최대폭을 사용하며 동일 URL을 중복하지 않는다', () => {
    const html = `<article><img data-src="/original.jpg" src="/thumb.jpg">
      <img srcset="/small.jpg 300w, /large.jpg 1200w" src="/fallback.jpg">
      <img src="/original.jpg#view"></article>`;
    expect(extractArticlePhotoEvidence(html, PAGE).map(p => p.image)).toEqual([
      'https://news.example.com/original.jpg', 'https://news.example.com/large.jpg',
    ]);
  });

  it('비공개 주소·자격증명·비HTTP·기존 정책 차단 URL을 제외한다', () => {
    const urls = ['http://localhost/a.jpg', 'http://localhost./a.jpg', 'http://example.local./a.jpg', 'http://127.0.0.1/a.jpg', 'http://2130706433/a.jpg',
      'http://10.1.2.3/a.jpg', 'http://192.168.1.1/a.jpg', 'http://172.16.0.1/a.jpg',
      'http://169.254.169.254/a.jpg', 'http://[::1]/a.jpg', 'http://[::ffff:127.0.0.1]/a.jpg',
      'https://user:pass@news.example.com/a.jpg', 'file:///tmp/a.jpg', 'data:image/jpeg;base64,x',
      'javascript:alert(1)', 'https://example.local/a.jpg', 'https://gettyimages.com/a.jpg'];
    expect(extractArticlePhotoEvidence(`<article>${urls.map(src => `<img src="${src}">`).join('')}</article>`, PAGE)).toEqual([]);
    expect(extractArticlePhotoEvidence('<article><img src="/photo.jpg"></article>', 'http://localhost/story')).toEqual([]);
  });

  it('근거있는 본문 없으면 body 전체나 OG만을 본문 사진으로 추정하지 않는다', () => {
    expect(extractArticlePhotoEvidence('<body><img src="/photo.jpg"></body>', PAGE)).toEqual([]);
    expect(extractArticlePhotoEvidence('', PAGE)).toEqual([]);
    expect(extractArticlePhotoEvidence('<main><img src="/a.jpg"></main>', 'bad-url')).toEqual([]);
  });

  it('최대 8장과 요청 상한을 지키고 텍스트를 정리하며 객체를 변형하지 않는다', () => {
    const html = `<article>${Array.from({ length: 12 }, (_, i) => `<img src="/${i}.jpg" alt="  음악 &amp; 활동  ">`).join('')}</article>`;
    expect(extractArticlePhotoEvidence(html, PAGE)).toHaveLength(8);
    expect(extractArticlePhotoEvidence(html, PAGE, { maxImages: 2 })).toHaveLength(2);
    expect(extractArticlePhotoEvidence(html, PAGE, { maxImages: 0 })).toEqual([]);
    expect(extractArticlePhotoEvidence(html, PAGE)[0].caption).toBe('음악 & 활동');
  });

  it('본문에 있는 짧은 인접 문맥은 남기되 기사 전체를 캡션으로 삼지 않는다', () => {
    const [photo] = extractArticlePhotoEvidence('<article><p>편지를 공개했다.</p><div><img src="/letter.jpg"></div><p>팬들에게 감사한 마음을 적었다.</p></article>', PAGE);
    expect(photo.caption).toContain('팬들에게 감사한 마음');
    expect(photo).not.toHaveProperty('sourcePublishedAt');
    expect(photo).not.toHaveProperty('subjectName');
  });

  it('본문 바로 아래 사진에 다른 figure의 캡션을 빌려 붙이지 않는다', () => {
    const photos = extractArticlePhotoEvidence('<article><img src="/first.jpg"><figure><img src="/second.jpg"><figcaption>두 번째 편지 원문</figcaption></figure></article><p>기사 밖 추천 문구</p>', PAGE);
    expect(photos[0].caption).toBeUndefined();
    expect(photos[1].caption).toBe('두 번째 편지 원문');
  });
});
