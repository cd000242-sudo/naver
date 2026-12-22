import { describe, it, expect } from 'vitest';
import { editHomefeedProse } from '../content/homefeedProse.js';

describe('compress only empty signposts in a comparison', () => {
  const lead = '처음 지원을 받은 사람은 마을 주민들이었어요. 두 번째 지원은 학교가 맡았어요.';
  const bridge = '두 지원이 이뤄진 방식에도 차이가 있습니다.';
  const title = '처음으로 지원을 받은 사람들';
  const context = '방식에 대한 의견이 갈렸어요. 한 주민은 이렇게 말했습니다.';
  const quote = '"2년 전에도 같은 일이 있었다"';
  const comment = '저라면 두 사례를 비교할 때 누가 준비했는지부터 보겠습니다. 지원 방식과 기간에 따라 다를 수 있습니다.';
  const introduction = lead+' '+bridge;
  const content = context+'\n\n'+quote;
  const draft = {
    introduction,
    headings:[{title,content},{title:'두 지원의 방식이 다른 이유',content:comment}],
    bodyPlain:[lead,bridge,title,context,quote,comment].join('\n\n'),
    bodyHtml:[lead,bridge,title,context,quote,comment].map(x=>'<p>'+x+'</p>').join(''),
  };
  it('retains speaker, quote and personal analysis across all forms',()=>{
    const out = editHomefeedProse(draft);
    expect(out.introduction).toBe(lead);
    expect(out.headings[0].content).toBe('방식에 대한 의견이 갈렸어요. 한 주민은 '+quote+'라고 말했습니다.');
    expect(out.headings[1].content).toBe(comment);
    expect(out.bodyPlain).toBe([lead,title,out.headings[0].content,comment].join('\n\n'));
    expect(out.bodyHtml).toBe(out.bodyPlain.split('\n\n').map(x=>'<p>'+x+'</p>').join(''));
    expect(editHomefeedProse(out)).toEqual(out);
  });
  it('leaves conditions, numbers, uncorroborated comparisons and formatted quotes alone',()=>{
    const absent={...draft,headings:[{title,content:'확인되지 않았습니다.'}]};
    expect(editHomefeedProse(absent)).toEqual(absent);
    for(const extra of ['두 지원이 이뤄진 방식에 차이가 없습니다.', '두 지원에 2년 차이가 있습니다.', '두 지원에 차이가 있을 수 있습니다.']){
      expect(editHomefeedProse({introduction:lead+' '+extra,headings:draft.headings}).introduction).toBe(lead+' '+extra);
    }
    const marked={...draft,bodyHtml:draft.bodyHtml.replace(quote,'<strong>'+quote+'</strong>')};
    expect(editHomefeedProse(marked)).toEqual(marked);
  });

  it('keeps a real transition if the later comparison is denied or unrelated',()=>{
    for(const details of [
      ['두 사례를 비교하기 어렵습니다. 지원 방식은 알려지지 않았어요.'],
      ['두 사례를 비교할 때는 기간이 중요합니다.', '예매 방식이 바뀌었어요.', '지원은 다음 주에 끝나요.']
    ]){
      const headings=[{title,content:'다음은 두 가지 사례예요.'},...details.map(content=>({title:'소개',content}))];
      expect(editHomefeedProse({introduction,headings}).introduction).toBe(introduction);
    }
  });
});
