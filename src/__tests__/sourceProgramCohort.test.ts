import { describe, expect, it } from 'vitest';
import { precheckCollectedArticle } from '../content/sourceRelevancePrecheck';
import { prepareSourceMaterial } from '../content/sourcePipeline';

const keyword = '나솔 35기 직업';

describe('방송 기사 표기와 기수 일치', () => {
  it.each(['나는솔로', '나는 솔로', '나는 SOLO', '나는 솔로(SOLO)', '나솔'])(
    'accepts %s only for the same cohort and retains the source verbatim', (name) => {
      const title = `‘${name}’ 35기 출연자 소개`;
      const body = '‘나는 SOLO’ 35기 영수의 직업은 변리사다. 첫인상 선택에서 영수는 정숙을 택했다.';
      const doc = { id: name, title, body, sourceTier: 'NEWS', sourceType: 'news', sourceName: '언론사', url: '' };
      expect(precheckCollectedArticle(keyword, title, body).ok).toBe(true);
      const data = prepareSourceMaterial({ metadata: { sourceDocuments: [doc] }, rawText: body }, keyword);
      expect(data.metrics.acceptedSources).toBe(1);
      expect(data.documents[0]).toMatchObject({ title, body });
      expect(data.rawText).toContain('나는 SOLO');
    },
  );

  it.each(['나솔사계 35기', '나솔 사계 35기', '나는 솔로, 그 후 사랑은 계속된다 35기',
    '나솔 18기', '나는 SOLO 135기', '나는 솔로 18기와 35기', '나는 SOLO', '나는 솔로 35기준'])(
    'does not credit an ambiguous or unrelated article: %s', (topic) => {
      expect(precheckCollectedArticle(keyword, topic, topic + ' 직업과 출연진').ok).toBe(false);
    },
  );
  it('supports the reverse alias and leaves unrelated keywords alone', () => {
    expect(precheckCollectedArticle('나는 솔로 35기 직업', '나솔 35기', '나솔 35기 영수의 직업').ok).toBe(true);
    expect(precheckCollectedArticle('나솔 35기와 18기', '나는 SOLO 35기', '나는 SOLO 18기와 35기').ok).toBe(false);
    expect(precheckCollectedArticle('나솔사계 35기', '나는 SOLO 35기', '나는 SOLO 35기 출연자').ok).toBe(false);
    expect(precheckCollectedArticle('나는 솔로 35기', '나는 오늘 35기', '나는 오늘 35기를 보았다.').ok).toBe(false);
  });
});
