/** Which part of a public page is captured for which heading, and which screen each heading gets (no browser, no network). */
import { describe, expect, it, vi } from 'vitest';
import { CLIP_WIDTH, clipSpan, clipTerms, pageRefusal, planClips, type PageLayout } from '../crawler/pageCapture/clipPlan';
import { matchByText, matchCaptures, parseMatches, seatShots, type CaptureShot } from '../crawler/pageCapture/matchCaptures';
import { parseOfficialPages, parseOfficialQueries, officialPageFields, publicPageUrl } from '../crawler/issueHarness/officialPages';
import { isPageCaptureUrl, pageCaptureDir } from '../crawler/issueHarness/pageCaptureFiles';
import { isIssueBlockedUrl } from '../crawler/issueHarness/urlPolicy';
import { pathToFileURL } from 'node:url';
import * as path from 'node:path';
import sharp from 'sharp';

const layout = (lines: PageLayout['lines'], over: Partial<PageLayout> = {}): PageLayout => ({ title: '요금 안내', height: 4000, anchors: lines.map(l => l.y), lines, ...over });
const shot = (url: string, text: string): CaptureShot => ({ candidate: { url, sourceName: 'page-capture', query: '', pageUrl: 'https://a.com/x', photoCaption: `화면 글자: ${text}` }, buffer: Buffer.alloc(0) });

describe('planClips', () => {
  it('요금 문단에는 이름만 되풀이하는 안내글이 아니라 금액이 보이는 부분을 고른다', () => {
    const page = layout([
      { y: 100, text: 'Free Pro Max Ultra $0 $22 $110 $220 매월' },
      { y: 2600, text: 'Free 요금제와 Pro 요금제, Max 요금제, Ultra 요금제는 얼마나 다를까요 자주 묻는 질문' },
    ]);
    const [best] = planClips(page, [{ heading: 'Free부터 Ultra까지, 얼마가 다를까', need: '요금표' }], 1);
    expect(best.y).toBeLessThan(200);
  });

  it('읽을 글자가 없는 구간은 내놓지 않는다', () => {
    expect(planClips(layout([{ y: 100, text: '메뉴' }]), [{ heading: '메뉴 이야기' }])).toEqual([]);
  });

  it('조사를 떼고 숫자를 남긴다', () => {
    expect(clipTerms('무안군에서 20만원을')).toEqual(expect.arrayContaining(['무안군', '20만원', '20']));
  });
});

describe('clipSpan', () => {
  it('옆이 빈 도움말은 글이 있는 폭만 자른다', () => {
    expect(clipSpan([{ y: 10, text: 'a', x: 330, right: 990 }], 0, 750)).toEqual({ x: 302, width: 698 });
  });
  it('좁은 글은 최소 폭을 지키고, 폭을 모르면 전체를 쓴다', () => {
    const narrow = clipSpan([{ y: 10, text: 'a', x: 900, right: 990 }], 0, 750);
    expect(narrow.width).toBeGreaterThanOrEqual(560);
    expect(narrow.x + narrow.width).toBeLessThanOrEqual(CLIP_WIDTH);
    expect(clipSpan([{ y: 10, text: 'a' }], 0, 750)).toEqual({ x: 0, width: CLIP_WIDTH });
  });
});

describe('pageRefusal', () => {
  it('오류 · 로그인 · 빈 화면은 쓰지 않는다', () => {
    const long = [{ y: 1, text: '가'.repeat(200) }];
    expect(pageRefusal(404, layout(long))).toBe('HTTP 404');
    expect(pageRefusal(200, layout(long, { title: '로그인' }))).toContain('로그인');
    expect(pageRefusal(200, layout([{ y: 1, text: '짧음' }]))).toBeTruthy();
    expect(pageRefusal(200, layout(long))).toBeUndefined();
  });
});

describe('공식 페이지 주소', () => {
  it('누구나 볼 수 있는 주소만 받는다', () => {
    expect(publicPageUrl('https://claude.com/pricing#x')).toBe('https://claude.com/pricing');
    for (const bad of ['http://127.0.0.1/a', 'https://a.local/x', 'file:///c:/a', 'https://a.com/settings/billing', 'https://a.com/login', 'https://a.com/x.pdf', 'https://u:p@a.com/', 'https://a.com:8443/', 3])
      expect(publicPageUrl(bad)).toBeUndefined();
  });
  it('개수를 제한하고 사람 글에는 아무것도 싣지 않는다', () => {
    expect(parseOfficialPages(['1', '2', '3', '4', '5'].map(n => `https://a${n}.com/`))).toHaveLength(4);
    expect(parseOfficialQueries(['가', '클로드 요금 안내', '클로드 요금 안내', '도움말', '셋째 말'])).toEqual(['클로드 요금 안내', '도움말']);
    expect(officialPageFields({ officialPages: ['https://a.com/'] }, false)).toEqual({});
  });
});

describe('캡처 파일 주소', () => {
  it('우리 캡처 폴더의 파일만 수집 주소로 통과한다', () => {
    const mine = pathToFileURL(path.join(pageCaptureDir(), 'pg-0123456789ab-0-1.jpg')).href;
    expect(isPageCaptureUrl(mine)).toBe(true);
    expect(isIssueBlockedUrl(mine)).toBe(false);
    expect(isIssueBlockedUrl(pathToFileURL(path.join(pageCaptureDir(), 'other.jpg')).href)).toBe(true);
    expect(isIssueBlockedUrl('file:///C:/Windows/pg-0123456789ab-0-1.jpg')).toBe(true);
  });
});

describe('matchCaptures', () => {
  const sections = [{ heading: '요금 비교' }, { heading: '해지 방법' }];
  it('판정이 없거나 못 쓰는 화면은 null, 읽히지만 맞는 칸이 없으면 0번', () => {
    expect(parseMatches('[{"index":1,"heading":2,"fit":90,"ok":true},{"index":2,"heading":1,"fit":50,"ok":true},{"index":3,"heading":1,"fit":95,"ok":false}]', 4, 2))
      .toEqual([{ heading: 2, fit: 90 }, { heading: 0, fit: 0 }, null, null]);
    expect(parseMatches('설명만', 1, 2)).toEqual([null]);
  });
  it('한 화면은 한 칸에만, 남은 읽히는 화면은 여분으로 돌려준다', async () => {
    const buffer = await sharp({ create: { width: 20, height: 20, channels: 3, background: '#fff' } }).jpeg().toBuffer();
    const shots = ['a', 'b', 'c'].map(n => ({ ...shot(n, '요금 비교 해지 방법'), buffer }));
    const judge = vi.fn(async () => '[{"index":1,"heading":1,"fit":90,"ok":true},{"index":2,"heading":1,"fit":80,"ok":true},{"index":3,"heading":2,"fit":70,"ok":false}]');
    const { placed, spare } = await matchCaptures('클로드', shots, sections, { vendor: 'agent-claude' } as never, judge as never);
    expect(judge).toHaveBeenCalledTimes(1);
    expect(placed.map(m => [m.heading, m.shot.candidate.url])).toEqual([['요금 비교', 'a']]);
    expect(spare.map(s => s.candidate.url)).toEqual(['b']);
  });
  it('사진 검사 엔진이 없으면 화면 글자로 고른다', () => {
    expect(matchByText([shot('a', '해지 방법 안내'), shot('b', '회사 소개')], sections).map(m => m.heading)).toEqual(['해지 방법']);
  });
  it('소제목마다 돌아가며 자리를 받는다', () => {
    const many = [...Array.from({ length: 12 }, (_, i) => shot(`p${i}`, '요금 비교')), shot('q', '해지 방법')];
    expect(seatShots(many, sections, 4).map(s => s.candidate.url)).toContain('q');
  });
});
