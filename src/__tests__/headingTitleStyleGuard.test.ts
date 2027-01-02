import { describe, expect, it } from 'vitest';
import { isSentenceStyleHeadingTitle } from '../contentBodyTransforms';
import { buildContentJsonOutputFormat } from '../contentJsonPromptFormat';

/**
 * [v2.11.140] 문장형 소제목 생성측 가드.
 *
 * 실측 사고(7/22): AI가 소제목 4개를 전부 "...보도됐습니다" 문장형으로 생성 →
 * 발행 구조 해석이 0개 추출 → 소제목/이미지 전멸 발행. 발행측은 위치 재분할로
 * 방어했고(34fa6be9), 여기는 생성측 계약: 프롬프트에 스타일 규칙을 명시하고
 * 위반을 감지기로 관측한다.
 */
describe('heading title style guard (v2.11.140)', () => {
  it('detects the exact incident titles as sentence-style', () => {
    expect(isSentenceStyleHeadingTitle('올다르크 잠실 개표소 출입을 막았다는 사건으로 보도됐습니다')).toBe(true);
    expect(isSentenceStyleHeadingTitle('법원은 증거인멸과 도주 우려가 없다고 판단했습니다')).toBe(true);
    expect(isSentenceStyleHeadingTitle('이번 결정이 알려지자 반응이 갈렸어요.')).toBe(true); // [2026-09-03] 목록이 아니라 종결 모양으로 본다
    expect(isSentenceStyleHeadingTitle('구속영장이 기각됐다')).toBe(true);
  });

  // [2026-09-03 self-run 07:55] 목록 밖 종결("~갈려요/~아니에요/~보세요")이 3/4를 통과시켰다.
  it('detects polite/plain sentence endings by shape, not by a word list', () => {
    expect(isSentenceStyleHeadingTitle('9월 꽃구경, 일정은 이렇게 갈려요')).toBe(true);
    expect(isSentenceStyleHeadingTitle('평창 메밀꽃은 꽃만 보는 축제가 아니에요')).toBe(true);
    expect(isSentenceStyleHeadingTitle('자라섬은 비용과 날짜를 같이 보세요')).toBe(true);
    expect(isSentenceStyleHeadingTitle('야간 운영은 가을에도 그대로일까요?')).toBe(true);
    expect(isSentenceStyleHeadingTitle('출발 전에 확인해야 하죠')).toBe(true);
    expect(isSentenceStyleHeadingTitle('이 조건에서 갈린다')).toBe(true);
    expect(isSentenceStyleHeadingTitle('야간 이동은 체력 부담이 크다')).toBe(true);
  });

  it('keeps nouns that merely end in 요/다 out of the detector', () => {
    expect(isSentenceStyleHeadingTitle('한탄강 야간과 감악산 꽃별의 차이')).toBe(false);
    expect(isSentenceStyleHeadingTitle('메밀꽃가요제와 백일장 일정')).toBe(false);
    expect(isSentenceStyleHeadingTitle('출발 전 준비물 필요')).toBe(false);
    expect(isSentenceStyleHeadingTitle('가을 꽃축제 수요')).toBe(false);
    expect(isSentenceStyleHeadingTitle('속 시원한 사이다')).toBe(false);
    expect(isSentenceStyleHeadingTitle('가평 가는 길의 바다')).toBe(false);
  });

  it('keeps noun/phrase-style titles (정상 소제목) out of the detector', () => {
    expect(isSentenceStyleHeadingTitle('출입·진입·봉쇄라는 표현이 함께 보인 이유')).toBe(false);
    expect(isSentenceStyleHeadingTitle('결국 남는 질문')).toBe(false);
    expect(isSentenceStyleHeadingTitle('아이폰16 디자인 변경점 정리')).toBe(false);
    expect(isSentenceStyleHeadingTitle('')).toBe(false);
  });

  it('prompt contract: 모든 모드 공통 소제목 스타일 규칙이 출력 형식에 포함된다', () => {
    for (const mode of ['seo', 'homefeed', 'mate'] as const) {
      const prompt = buildContentJsonOutputFormat({
        contentMode: mode === 'seo' ? 'seo' : mode,
        mode,
        source: { rawText: '원본', title: '제목', metadata: {} } as any,
        title: '제목',
        rawText: '원본',
        primaryKeyword: '키워드',
        subKeywords: '',
      });
      // [2026-12-09 R16] 홈판 소제목은 15~35자의 문장 한 줄(반전·새 사실)이라 홈판만 자기 블록을 쓴다.
      if (mode === 'homefeed') {
        expect(prompt).toContain('[소제목 스타일 — 홈판]');
        expect(prompt).toMatch(/15~35자의 문장 한 줄/u);
        expect(prompt).not.toContain('[소제목 스타일 — 모든 모드 공통]');
        continue;
      }
      expect(prompt).toContain('[소제목 스타일 — 모든 모드 공통]');
      /*
       * [2026-09-01] "완결 문장으로 끝나는 소제목 금지" 문구를 박제하고 있었다.
       *
       * 그 금지가 headings-homefeed.prompt:17 의 모범 예시("이 조건에서 갈립니다")와
       * headings-seo.prompt:40 의 "최소 하나는 서술형으로 끝낸다" 를 정면으로 막았다.
       * JSON 출력 형식은 조립 맨 뒤라 앞선 프롬프트를 이긴다 —
       * 우리 규칙이 우리 정답을 금지하고 있었고, 그 결과가 실측의 "소제목 6개 동일 종결" 이다.
       *
       * 이 테스트의 본래 목적(문장형 소제목이 발행 구조 파싱을 깨뜨리던 사고 방지)은
       * 길이 상한과 감지기로 지킨다. 발행측은 이미 위치 재분할로 방어한다
       * (contentBodyTransforms: "Publish-side now survives via position-slicing").
       * 문구가 아니라 그 뜻 — "한 종결형으로 통일하지 마라" — 을 본다.
       */
      expect(prompt).toMatch(/같은 종결형으로 통일하지 않는다/u);
      expect(prompt).toMatch(/30자/u);
    }
  });
});
