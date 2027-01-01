import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { assessCustomPromptAdherence } from '../contentPromptAdherence';
import { readWorkOrder } from '../contentRequestSections';

// The guide LEWORD copies for a picked keyword, pasted whole into 추가 요청사항 (2027-01-01).
const GUIDE = readFileSync(join(__dirname, 'fixtures', 'lewordWorkOrder.txt'), 'utf8');
const article = (over: Record<string, unknown> = {}) => ({
  selectedTitle: '태백눈꽃열차예약, 2월 6일 무궁화호 표는 1월 13일에 열립니다',
  introduction: '2월 6일 태백행 표는 1월 13일 전에는 일반 예매로 살 수 없어요. 먼저 확인할 날짜가 있습니다.',
  headings: [{ title: '설 연휴와 겹친 나흘', content: '눈축제 마지막 나흘이 연휴와 겹칩니다. 코레일 안내에서 날짜를 확인하세요.' }],
  conclusion: '갈 날짜부터 달력에 적어 두세요.',
  ...over,
});

describe('리워드 지시문을 통째로 붙여 넣은 요청', () => {
  it('작업 지시서로 알아보고 찾는 말만 꺼낸다', () => {
    expect(readWorkOrder(GUIDE)).toEqual({ targets: ['태백눈꽃열차예약'] });
  });

  it('지시서의 낱말(확인 · 차례 · 첫 문단)을 금지어나 필수어로 세지 않는다', () => {
    const report = assessCustomPromptAdherence(article(), { customPrompt: GUIDE });
    expect(report.issues).toEqual([]);
    expect(report.passed).toBe(true);
    expect(report.retryInstruction).toBe('');
  });

  it('찾는 말을 띄어 쓴 글도 지킨 것으로 본다', () => {
    const spaced = article({ selectedTitle: '태백 눈꽃열차 예약, 언제 열릴까', introduction: '' });
    expect(assessCustomPromptAdherence(spaced, { customPrompt: GUIDE }).passed).toBe(true);
  });

  it('찾는 말과 다른 이야기를 쓴 글은 그대로 잡는다', () => {
    const other = { selectedTitle: '겨울 제주 여행 준비', introduction: '제주 날씨 이야기입니다.', headings: [], conclusion: '' };
    const report = assessCustomPromptAdherence(other, { customPrompt: GUIDE });
    expect(report.passed).toBe(false);
    expect(report.missingTerms).toEqual(['태백눈꽃열차예약']);
  });

  it('손으로 적은 짧은 요청은 지금처럼 대조한다', () => {
    expect(readWorkOrder('가격 비교는 빼고 사용 환경 위주로 써주세요')).toBeNull();
    expect(readWorkOrder('[중요] 표로 정리해 주세요\n[참고] 사진은 세 장')).toBeNull();
  });
});
