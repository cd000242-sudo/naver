import { describe, expect, it } from 'vitest';
import { classifyAttributions, extractAttributions } from '../content/attributionGuard';

describe('extractAttributions', () => {
  it('keeps the first syllable of a named outlet intact', () => {
    expect(extractAttributions('이데일리 보도에 따르면 행사는 내일이다.')[0].orgName).toBe('이데일리');
  });

  it.each([
    '그의 직업은 변리사로 보도됐습니다.',
    '우승자는 영수로 발표됐다.',
    '새 앨범을 발표한 뒤 무대에 올랐다.',
    '다음 주에 공식 발표할 예정이에요.',
    '그날의 보도 사진과 신곡 발표 현장을 담았다.',
    '그는 횡단보도를 건넜다.',
    '업체가 바꾼 가격표를 확인했다.',
    '영수의 직업 발표: 변리사',
    '주인공의 직업 발표에서는 긴 수험 생활이 소개됐다.',
    '차기작 발표, 팬들의 반응은?',
  ])('preserves narrative uses of source nouns and verbs: %s', (sentence) => {
    expect(extractAttributions(sentence)).toEqual([]);
  });

  it('does not take a name from the previous paragraph', () => {
    expect(extractAttributions('정숙은\n\n관계자에 따르면 영식을 골랐다.')).toEqual([
      expect.objectContaining({ phrase: '관계자에 따르면', kind: 'generic' }),
    ]);
  });

  it.each(['기아 공식 가격표 기준으로', 'KBS 보도', '연합뉴스 보도', '소속사 발표'])(
    'retains identifiable source labels before a comma: %s', (phrase) => {
      expect(extractAttributions(phrase + ', 기준은 같다.')).toEqual([
        expect.objectContaining({ phrase, kind: 'named' }),
      ]);
    },
  );

  it.each(['르피가로 보도에 따르면', 'KBS 보도에 따르면', '소속사 공식 발표에 따르면', '금융위원회 관계자에 따르면'])(
    'counts the complete attribution only once: %s', (phrase) => {
      expect(extractAttributions(phrase + ' 행사는 내일이다.')).toEqual([
        expect.objectContaining({ phrase, kind: 'named', index: 0 }),
      ]);
    },
  );

  it('detects a named attribution with 발표에 따르면 marker', () => {
    const attrs = extractAttributions('보건복지부 발표에 따르면 월 30만원을 지원한다.');
    expect(attrs.length).toBeGreaterThan(0);
    const hit = attrs.find((a) => a.orgName === '보건복지부');
    expect(hit).toBeDefined();
    expect(hit!.kind).toBe('named');
    expect(hit!.phrase).toContain('보건복지부');
  });

  it('detects a named attribution with 관계자는 marker', () => {
    const attrs = extractAttributions('금융위원회 관계자는 내년부터 시행한다고 밝혔다.');
    const hit = attrs.find((a) => a.orgName === '금융위원회');
    expect(hit).toBeDefined();
    expect(hit!.kind).toBe('named');
  });

  it('classifies source-less phrases as generic with no orgName', () => {
    const attrs = extractAttributions('기사에 따르면 내용이 바뀌었다.');
    expect(attrs.length).toBe(1);
    expect(attrs[0].kind).toBe('generic');
    expect(attrs[0].orgName).toBeNull();
  });

  it('returns an empty list for text with no attribution phrases', () => {
    expect(extractAttributions('오늘은 날씨가 맑았다.')).toEqual([]);
    expect(extractAttributions('')).toEqual([]);
  });

  // [2026-09-22 live] "겹쳐서 기준이 섞여" was read as org="겹쳐서" and stripped from a normal
  // sentence. Bare "<X> 기준/자료" is ordinary prose; only the explicit tail form is an attribution.
  it('does not treat bare "<X> 기준/자료" prose as an attribution', () => {
    const prose = '이름도 비슷하고 대상 나이도 겹쳐서 기준이 섞여 보이기 쉽다. 가입일 기준 만 19~34세, 총급여 기준 7,500만 원 이하. 소득 자료 준비. 독자 입장에서 이 수치를 볼 이유는 하나예요. 소비자 입장은 다르다.';
    expect(extractAttributions(prose)).toEqual([]);
    const tailed = extractAttributions('금융위원회 자료에 따르면 대상이 늘었다. 기아 공식 가격표 기준 3,200만 원이다. 소속사 입장에 따르면 사실무근이다.');
    expect(tailed.map((a) => a.orgName)).toEqual(['금융위원회', '기아', '소속사']);
  });
});

describe('classifyAttributions', () => {
  it('marks a named attribution as supported when the org name is in evidence.sourceNames', () => {
    const { supported, unsupported } = classifyAttributions(
      '보건복지부 발표에 따르면 월 30만원을 지원한다.',
      { sourceNames: ['보건복지부'], corpus: '' },
    );
    expect(unsupported).toEqual([]);
    expect(supported.length).toBe(1);
    expect(supported[0].orgName).toBe('보건복지부');
  });

  it('marks a named attribution as unsupported when the org is absent from evidence', () => {
    const { supported, unsupported } = classifyAttributions(
      '금융위원회 관계자는 내년부터 시행한다고 밝혔다.',
      { sourceNames: ['국토교통부'], corpus: '주택 공급 정책 관련 자료' },
    );
    expect(supported).toEqual([]);
    expect(unsupported.length).toBe(1);
    expect(unsupported[0].orgName).toBe('금융위원회');
  });

  it('marks a generic attribution as supported when evidence.corpus is non-empty', () => {
    const { supported, unsupported } = classifyAttributions(
      '기사에 따르면 내용이 바뀌었다.',
      { sourceNames: [], corpus: '실제 수집된 자료 원문 일부' },
    );
    expect(unsupported).toEqual([]);
    expect(supported.length).toBe(1);
    expect(supported[0].kind).toBe('generic');
  });

  it('marks a generic attribution as unsupported when there is no corpus at all', () => {
    const { supported, unsupported } = classifyAttributions(
      '기사에 따르면 내용이 바뀌었다.',
      { sourceNames: [], corpus: '' },
    );
    expect(supported).toEqual([]);
    expect(unsupported.length).toBe(1);
  });

  it('matches org names via a 2-4 char Hangul prefix when evidence uses a longer form', () => {
    const { supported } = classifyAttributions(
      '국민건강보험공단에 따르면 보험료가 달라진다.',
      { sourceNames: [], corpus: '이번 국민건강보험공단 발표 자료에 따르면 기준이 개정됐다.' },
    );
    expect(supported.length).toBe(1);
  });
});
