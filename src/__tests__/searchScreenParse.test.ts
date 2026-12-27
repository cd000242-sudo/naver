import { describe, expect, it } from 'vitest';
import { briefingLines, isEmptyScreen, parseSearchScreen } from '../crawler/searchScreen/parseSearchScreen.js';
import type { RawScreenBlock } from '../crawler/searchScreen/screenTypes.js';

const block = (text: string, links: RawScreenBlock['links'] = []): RawScreenBlock => ({ text, links });

const BRIEFING = [
  'AI 브리핑', '제습기 물통, 매일 비워도 냄새 나는 이유', 'Live Daily Care', '제습기 필터 청소, 물통만 비우면 쉰내가 쌓이는 이유', '가전수첩', '네이버 블로그',
  '제습기 물통에서 냄새가 나는 주된 이유는 물통 벽면에 남는 물때와 습기 때문입니다.', 'Live Daily Care', '+1',
  '물통은 하루 한 번 이상 비우고 가볍게 헹구는 습관이 중요합니다.', 'BJ Pick', '+1',
  '출처 7건 전체보기', 'Live Daily Care', '제습기 물통, 매일 비워도 냄새 나는 이유', '가전수첩', '네이버 블로그', '제습기 필터 청소, 물통만 비우면 쉰내가 쌓이는 이유', '답변 복사',
].join('\n');

const BLOG = 'https://blog.naver.com/dynamic4516/224508197174';

describe('parseSearchScreen', () => {
  it('keeps the sentences of the AI answer and drops the names and titles of its sources', () => {
    expect(briefingLines(BRIEFING)).toEqual([
      '제습기 물통에서 냄새가 나는 주된 이유는 물통 벽면에 남는 물때와 습기 때문입니다.',
      '물통은 하루 한 번 이상 비우고 가볍게 헹구는 습관이 중요합니다.',
    ]);
  });

  it('takes the title and the snippet of an article, not the site name, the date or the save button', () => {
    const screen = parseSearchScreen('제습기 냄새', [block('포맨gene 3주 전', [
      ['https://blog.naver.com/dynamic4516', '포맨gene 새 창 열림'],
      [BLOG, '3주 전'],
      ['https://keep.naver.com/x', 'Keep에 바로가기'],
      [BLOG, '제습기 물통 비린내, 매일 비워도 생기는 이유 4가지 새 창 열림'],
      [BLOG, '제습기는 공기 중 물기를 냉각판에 맺혀 물통으로 보냅니다. 맺히는 물에는 먼지와 미세한 유기물이 같이 들어 있습니다. 새 창 열림'],
    ])]);
    expect(screen.posts).toEqual([{
      place: 'blog', url: BLOG, title: '제습기 물통 비린내, 매일 비워도 생기는 이유 4가지',
      snippet: '제습기는 공기 중 물기를 냉각판에 맺혀 물통으로 보냅니다. 맺히는 물에는 먼지와 미세한 유기물이 같이 들어 있습니다.',
    }]);
  });

  it('marks what stands under the news heading as news and leaves ads, clips and search buttons out', () => {
    const screen = parseSearchScreen('백지영 행사', [
      block('뉴스\n스포츠서울', [['https://www.sportsseoul.com/news/read/1', '백지영, 행사장에서 직접 밝힌 이야기'], ['https://media.naver.com/press/468', '스포츠서울']]),
      block('백지영 행사 관련 광고\n쿠팡', [['https://link.coupang.com/a/1', '백지영 행사 최대 할인 구매하기']]),
      block('인기글', [['https://clip.naver.com/@someone', '누군가의 짧은 영상 1주 전 조회 42'], ['https://search.naver.com/search.naver?query=1', '직접입력옵션펼치기접기']]),
    ]);
    expect(screen.posts.map((post) => [post.place, post.title])).toEqual([['news', '백지영, 행사장에서 직접 밝힌 이야기']]);
  });

  it('reads what people type next, without the keyword itself', () => {
    const screen = parseSearchScreen('김치냉장고 성에', [block('관련 검색어\n도움말', [
      ['https://search.naver.com/1', '김치냉장고 성에 원인'], ['https://search.naver.com/2', '김치냉장고성에'], ['https://help.naver.com/3', '도움말'],
    ])]);
    expect(screen.related).toEqual(['김치냉장고 성에 원인']);
  });

  it('says so when there was nothing to read', () => {
    expect(isEmptyScreen(parseSearchScreen('x', []))).toBe(true);
    expect(isEmptyScreen(parseSearchScreen('x', [block(BRIEFING)]))).toBe(false);
  });
});
