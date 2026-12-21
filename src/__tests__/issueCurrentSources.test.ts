import { describe, expect, it } from 'vitest';
import { computeSourceRanking } from '../content/sourceRelevanceRanking';
import type { SourceDocument } from '../content/sourceDocument';

const now = new Date('2026-12-20T04:00:00Z');
function news(id:string, title:string, when:string, body:string) {
  return { id, title, url:'https://sports.example/'+id, body, sourceType:'news', sourceTier:'NEWS',
    dateStatus:'KNOWN', pubDate:when.slice(0,10), publishedAt:when } as SourceDocument;
}
const rank=(...docs:SourceDocument[])=>computeSourceRanking(docs,'손흥민',{forceTopicType:'NEWS_ISSUE',now}).ranked;
describe('news ranking',()=>{
  it('prefers the latest dispatch when the same story is syndicated, even on the same date',()=>{
    const body='손흥민이 훈련을 마친 뒤 기자회견에서 다음 경기 출전에 관한 계획과 각오를 직접 밝혔다. '.repeat(10);
    const a=news('old','손흥민 대표팀 복귀','2026-12-20T01:00:00Z',body);
    const b=news('new',a.title,'2026-12-20T03:59:00Z',body);
    const docs=rank(a,b);
    expect(docs[0].id).toBe('new');
    expect(docs[1].relevance?.reason).toBe('REJECT_DUPLICATE');
  });
  it('orders similarly relevant stories by freshness, keeping the original event for context',()=>{
    const a=news('old','손흥민 이적 협상','2026-12-08T01:00:00Z','손흥민의 소속 팀이 이적료를 협상했다. '.repeat(22));
    const b=news('new','손흥민 주말 복귀전','2026-12-20T03:59:00Z','손흥민이 훈련장에 나와 팬들에게 사인하고 복귀를 준비했다. '.repeat(16));
    expect(rank(a,b).map(x=>x.id)).toEqual(['new','old']);
  });
  it.each(['손흥민 아니다…신인 선수에 쏟아진 찬사','16세 신예, “손흥민, 당신의 후계자 여기 있다”'])('keeps comparisons behind direct reports (%s)',title=>{
    const a=news('comparison',title,'2026-12-20T03:59:00Z','손흥민과 비교된 선수의 수비력과 활약을 소개했다. '.repeat(20));
    const b=news('main','손흥민 다음 경기 준비','2026-12-20T02:00:00Z','손흥민은 오늘 오전 훈련 후 회복에 집중했다. '.repeat(18));
    expect(rank(a,b)[0].id).toBe('main');
  });
});
