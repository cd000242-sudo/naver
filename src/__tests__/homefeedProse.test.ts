import { describe, expect, it } from 'vitest';
import { editHomefeedProse, HOMEFEED_VOICE } from '../content/homefeedProse.js';

const general = '모레노 감독은 선수들을 더 파악한 뒤 아시안컵 대표팀을 꾸릴 계획도 밝혔습니다.';
const detail = '모레노 감독은 평가전에서 더 많은 선수를 파악하고, 가을까지 아시안컵에 나설 대표팀을 확정하겠다는 계획을 밝혔어요.';
const lead = 'YTN은 손흥민이 A매치 12경기에 출전해 팀 내 최다인 5골을 기록했다고 전했어요.';
const print = (a:string,b:string) => editHomefeedProse({ bodyPlain:a+'\n\n'+b }).bodyPlain;
describe('homefeed editorial pass',()=>{
  it('keeps the precise plan and other facts in the same paragraph across representations',()=>{
    const extra = '다음 경기는 3월에 열립니다.';
    const text = general+' '+extra+'\n\n'+detail;
    const draft = {bodyPlain:lead+'\n\n'+text, bodyHtml:'<p>'+general+' '+extra+'</p><p>'+detail+'</p>',headings:[{title:'계획',content:text}]};
    const result = editHomefeedProse(draft);
    expect(result.bodyPlain).toEqual(lead+'\n\n'+extra+'\n\n'+detail);
    expect(result.headings[0].content).toEqual(extra+'\n\n'+detail);
    expect(result.bodyHtml).toEqual('<p>'+extra+'</p><p>'+detail+'</p>');
    expect(draft.headings[0].content).toBe(text);
    expect(editHomefeedProse(result)).toEqual(result);
  });
  it('keeps one instance even when only the ending changes',()=>{
    expect(print(lead,lead.replace('했어요','했습니다'))).toBe(lead);
    expect(print(lead,lead)).toEqual(lead);
    expect(print(lead+' '+lead, detail)).toBe(lead+'\n\n'+detail);
    expect(print(detail,general)).toBe(detail);
    expect(print(general,detail)).toBe(detail);
  });
  it.each([lead.replace('12','13'),lead.replace('최다','최소'),lead.replace('전했어요','전하지 않았어요'),'"'+lead+'"', '출처 '+lead, lead.replace('손흥민','김민재')])('preserves differing evidence %s',other=>{
    expect(print(lead,other)).toBe(lead+'\n\n'+other);
  });
  it.each(['계획이 없다고 밝혔어요.', '계획을 철회했다고 밝혔어요.', '계획을 검토했다고 밝혔어요.'])('retains qualifications %s',end=>{
    const other=detail.replace('계획을 밝혔어요.',end);
    expect(print(general,other)).toBe(general+'\n\n'+other);
  });
  it('preserves sections, quoted testimony, formatted text and explicit requests',()=>{
    for(const t of ['“'+lead+'”','**'+lead+'**', '- '+lead,'https://example.org/abc '+lead]){
      expect(print(t,t)).toBe(t+'\n\n'+t);
    }
    const text=lead+'\n\n소제목\n\n'+lead;
    expect(editHomefeedProse({bodyPlain:text}).bodyPlain).toBe(text);
    const requested={bodyPlain:lead+'\n\n'+lead};
    expect(editHomefeedProse(requested,'그대로 반복해 주세요')).toBe(requested);
    expect(editHomefeedProse({bodyHtml:'<p>'+lead+'</p><p>'+lead+'</p>'}).bodyHtml).toBe('<p>'+lead+'</p>');
    expect(editHomefeedProse({})).toEqual({});
  });
  it('instructs default drafts to avoid commentary and stale conclusions',()=>{
    expect(HOMEFEED_VOICE).toContain('주어');
    expect(HOMEFEED_VOICE).toContain('마지막 두 문단');
  });
});
