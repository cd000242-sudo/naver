import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateIssueCollectPayload } from '../main/ipc/validators';
import { buildIssueCollectSources } from '../main/services/issueCollectSources';
import { COLLECT_PHOTOS_SCOPE, COLLECT_PHOTOS_SOURCES } from '../main/services/collectPhotosEngine';
import { issueCollectSaveSlotImages } from '../renderer/modules/issueCollectPlacement';

const read = (rel: string) => readFileSync(resolve(__dirname, '..', rel), 'utf8');
const payload = { title: '제목', headings: [{ title: '소제목' }] };

// [2026-12-01] 사장님 "체크박스로 나눠서 넓게 좁게 하지 말고 통일시켜 줘" — the "넓게 찾기" switch is gone. One way: the narrow
// scope first, then only the headings still empty are searched again with every source (issueCollectWiden.test.ts).
describe('이미지 탭 AI 자동 수집 범위 — 하나로 통일', () => {
  it('payload 에 breadth 가 더 이상 없다 — 옛 화면이 wide 를 보내도 읽지 않는다', () => {
    const wide = validateIssueCollectPayload({ ...payload, breadth: 'wide' });
    expect(wide.ok).toBe(true);
    expect(wide.ok && 'breadth' in wide.value).toBe(false);
  });

  it('먼저 찾는 범위는 관련 사진 찾기와 같은 상수(네이버·다음·뉴스 og, 공식·뉴스·통신사·방송사만)다', () => {
    expect(COLLECT_PHOTOS_SCOPE.allowedSources).toBe(COLLECT_PHOTOS_SOURCES);
    expect([...COLLECT_PHOTOS_SOURCES].sort()).toEqual(['daum', 'instagram', 'naver', 'naver-date', 'news-og', 'youtube-scene']);
    expect(typeof COLLECT_PHOTOS_SCOPE.candidateFilter).toBe('function');
    const handler = read('main/ipc/issueCollectHandlers.ts');
    expect(handler).toContain('collectComplete(v.value'); // [2026-12-25] the bounded job around collectWithAutoWiden
    expect(handler).toContain('scope: COLLECT_PHOTOS_SCOPE');
    expect(handler).not.toMatch(/breadth|const wide\b/);
  });

  it('렌더러: 체크 칸·저장값을 읽지 않고 breadth 도 보내지 않으며, 넓힌 줄은 로그에 옮기고 출처 줄은 그대로 쓴다', () => {
    const mode = read('renderer/modules/issueCollectMode.ts');
    expect(mode).not.toMatch(/issue-collect-wide-checkbox|issueCollectWide|breadth/);
    expect(mode).toContain('result.widen.lines');
    expect(mode).toContain('sources: result.sources');
    expect(read('renderer/modules/issueCollectConsent.ts')).toContain('imageCollectConsent: { version: ISSUE_CONSENT_CONFIG_MIN_VERSION');
  });

  it('화면: 넓게 찾기 칸이 없고 다른 칸(실시간 정보)은 그대로이며, 설정 동기화 코드도 그 칸을 더 다루지 않는다', () => {
    const html = readFileSync(resolve(__dirname, '../../public/index.html'), 'utf8');
    expect(html).not.toContain('issue-collect-wide-checkbox');
    expect(html).not.toContain('넓게 찾기');
    expect(html).toContain('id="image-realtime-crawl"');
    expect(html).toContain('AI 자동 수집 및 저장하기');
    const sync = read('renderer/modules/imageSettingsSyncUi.ts');
    expect(sync).not.toMatch(/issue-collect-wide-checkbox|issueCollectWide|WideCollect/);
  });

  it('preload 타입: breadth 는 빠지고 넓힌 결과(widen)가 생겼다', () => {
    const pre = read('preload.ts');
    const line = pre.split('\n').find((l) => l.includes('collectIssueImages: (payload')) ?? '';
    expect(line).not.toContain('breadth');
    expect(line).toContain('widen?: { emptyCount: number; filledCount: number; lines: string[] }');
  });
});

describe('수집 사진 출처 캡션', () => {
  it('저장·배치 helper는 main이 전달한 출처를 보존한다', async () => {
    const url = 'https://img.example/source.jpg';
    const source = { sourceUrl: 'https://publisher.example/article', caption: '사진 제공: 공식 채널' };
    const result = await issueCollectSaveSlotImages({ selectedUrls: [url], candidates: [{ url }],
      sources: { [url]: source }, reserveCap: 1,
      download: async () => ({ success: true, filePath: 'C:/saved/source.jpg' }) });
    expect(result.images).toEqual([expect.objectContaining(source)]);
  });
  const images = { 소제목: ['https://img.example/a.jpg', 'https://img.example/b.jpg', 'https://img.example/c.jpg'] };
  const candidates = {
    소제목: [
      { url: 'https://img.example/a.jpg', pageUrl: 'https://www.yna.co.kr/view/1' },
      { url: 'https://img.example/b.jpg', pageUrl: 'https://news.example.com/x' },
      { url: 'https://img.example/c.jpg' },
    ],
  };

  it('og:site_name 이 있으면 언론사 이름, 없으면 도메인, 기사 페이지가 없으면 항목 없음', async () => {
    const sources = await buildIssueCollectSources(images, candidates, async (page) => (page?.includes('yna') ? '연합뉴스' : undefined));
    expect(sources['https://img.example/a.jpg']).toEqual({ sourceUrl: 'https://www.yna.co.kr/view/1', caption: '출처: 연합뉴스' });
    expect(sources['https://img.example/b.jpg']).toEqual({ sourceUrl: 'https://news.example.com/x', caption: '출처: news.example.com' });
    expect(sources['https://img.example/c.jpg']).toBeUndefined();
  });
});
