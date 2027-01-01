import { describe, expect, it } from 'vitest';
import { mentionsTopicWord, spellKeywordLike } from '../content/joinedKeyword';
import { precheckCollectedArticle } from '../content/sourceRelevancePrecheck';
import { isOnTopicForKeyword, isPrimaryTopicMaterial, scoreTopicMatch } from '../content/supplementTopicGuard';

// Real search results of 2027-01-01 (title + snippet, shortened).
const TRAIN = '코레일관광개발, 태백산 눈축제 연계 기차여행 상품 출시. 태백산 눈꽃열차는 누리집에서 예약할 수 있다';
const TICKET = '태백산 눈축제 기차 당일치기, 표 매진이면? 청량리에서 가는 열차 예약은 두 달 전부터';

describe('붙여 쓴 검색어 (태백눈꽃열차예약)', () => {
  it('띄어 쓴 글을 같은 주제로 본다', () => {
    for (const text of [TRAIN, TICKET]) {
      expect(text.includes('태백눈꽃열차예약')).toBe(false);
      expect(isOnTopicForKeyword(text, '태백눈꽃열차예약')).toBe(true);
      expect(isPrimaryTopicMaterial(scoreTopicMatch(text, '태백눈꽃열차예약'))).toBe(true);
    }
  });

  it('맨 앞 말이 없으면 나머지가 맞아도 다른 이야기다', () => {
    expect(isOnTopicForKeyword('대관령 눈꽃축제 눈썰매 예약과 입장료, 열차로 가는 길', '태백눈꽃열차예약')).toBe(false);
    expect(isOnTopicForKeyword('임해 자연휴양림 예약 방법과 요금', '온빛자연휴양림예약')).toBe(false);
  });

  it('낱말 하나만 겹치거나 아무것도 안 겹치면 버린다', () => {
    expect(isOnTopicForKeyword('태백시 신년사, 새해 시정 방향 발표', '태백눈꽃열차예약')).toBe(false);
    expect(isOnTopicForKeyword('블로그 체험단 레드등급 가입 후기', '강릉당일치기코스')).toBe(false);
  });

  it('어느 글에나 붙는 끝말(기본정보 · 신청 · 코스)만 겹친 글은 버린다', () => {
    expect(isOnTopicForKeyword('한부모공제 금액 100만원, 재혼하면 못 받는다. 기본 공제 정보', '재혼황후기본정보')).toBe(false);
    expect(isOnTopicForKeyword('재혼 황후 신민아, 그 무게를 견디고 얻은 것들', '재혼황후기본정보')).toBe(true);
    expect(isOnTopicForKeyword('햇살론 유스, 청년 대출 지원 신청 자격', '청년월세지원신청')).toBe(false);
    expect(isOnTopicForKeyword('청년 월세 지원, 언제까지 신청하나', '청년월세지원신청')).toBe(true);
    expect(isOnTopicForKeyword('강릉 산책 코스 정보', '강릉당일치기코스')).toBe(false);
  });

  it('낱말 가운데에 걸린 글자는 조각으로 치지 않는다', () => {
    expect(mentionsTopicWord('불태백 안개꽃열 기차예매', '태백꽃열차예')).toBe(false);
  });

  it('붙여 쓴 말과 띄어 쓴 말이 섞인 검색어도 읽는다', () => {
    expect(isOnTopicForKeyword('논산 온빛 자연휴양림 가는 길과 예약 여부', '온빛자연휴양림 예약')).toBe(true);
  });

  it('짧은 낱말은 지금처럼 통째로만 본다', () => {
    expect(mentionsTopicWord('냉방 창고 정리', '냉장고')).toBe(false);
    expect(mentionsTopicWord('냉장고 정리', '냉장고')).toBe(true);
    expect(mentionsTopicWord('글', '')).toBe(false);
  });
});

describe('본문까지 읽은 글의 점수 (같은 검색어)', () => {
  const body = `태백산 눈축제로 가는 태백 눈꽃열차 예약은 코레일 여행 상품에서 합니다. ${'태백역에서 내려 셔틀버스를 탑니다. 눈꽃열차 상품은 날짜마다 값이 다릅니다. '.repeat(14)}`;

  it('글이 띄어 쓴 대로 검색어를 나눈다', () => {
    expect(spellKeywordLike(body, '태백눈꽃열차예약')).toBe('태백 눈꽃열차 예약');
    expect(spellKeywordLike(body, '태백눈꽃열차예약 가격')).toBe('태백 눈꽃열차 예약 가격');
    expect(spellKeywordLike('태백눈꽃열차예약 방법', '태백눈꽃열차예약')).toBe('태백눈꽃열차예약');
    expect(spellKeywordLike('청약통장 금리', '태백눈꽃열차예약')).toBe('태백눈꽃열차예약');
  });

  it('제목과 본문이 그 이야기인 글을 받는다', () => {
    expect(precheckCollectedArticle('태백눈꽃열차예약', '태백 눈꽃열차 예약 방법 찾아봤더니 종류가 여러 가지였어요', body).ok).toBe(true);
  });

  it('다른 이야기에 한 번 스친 글은 그대로 버린다', () => {
    const other = `${'롯데백화점 겨울 행사 소식입니다. 상품권을 나눠 줍니다. '.repeat(40)} 관련 기사: 태백 눈꽃열차 예약`;
    expect(precheckCollectedArticle('태백눈꽃열차예약', '롯데백화점 신세계백화점 소식', other).ok).toBe(false);
    expect(precheckCollectedArticle('태백눈꽃열차예약', '삿포로 말고 스위스 베르니나', '스위스 기차 여행 이야기 '.repeat(60)).ok).toBe(false);
  });
});
