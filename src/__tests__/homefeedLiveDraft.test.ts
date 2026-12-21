import { applyKeywordPrefixToTitle as rendererTitle } from '../renderer/utils/titleUtils.js';
import { describe, expect, it } from 'vitest';
import { applyKeywordPrefixToTitle } from '../contentKeywordPrefix.js';
import { decideKeywordPrefix } from '../content/keywordTitlePrefixPolicy.js';
import { editHomefeedProse } from '../content/homefeedProse.js';
import { insertPreviewDialog } from '../automation/previousPostNative.js';

describe('live keyword draft regressions',()=>{
  it('does not prepend the same person to an airport outfit title',()=>{
    const t='짧은 퍼 재킷 아래 은빛 스커트가 길게, 장원영의 출국길 조합';
    expect(applyKeywordPrefixToTitle(t,'장원영 공항패션',{homefeed:true})).toBe(t);
    expect(rendererTitle(t,'장원영 공항패션')).toBe(t);
    expect(decideKeywordPrefix('장원영 공항패션',t).shouldPrefix).toBe(false);
    expect(decideKeywordPrefix('장원영 공항패션','장원영의 출국길 인사').shouldPrefix).toBe(true);
    expect(decideKeywordPrefix('장원영 공항패션','카리나의 출국길 재킷').shouldPrefix).toBe(true);
  });
  it('drops a vague duration lead-in only when the next sentence gives the duration for that subject',()=>{
    const intro='손흥민이 대표팀 주장을 맡아온 기간은 길어요.';
    const fact='뉴스1은 손흥민이 2018년부터 대표팀 주장을 맡아왔다고 전했습니다.';
    const input=intro+' '+fact;
    expect(editHomefeedProse({bodyPlain:input}).bodyPlain).toBe(fact);
    for(const other of [fact.replace('손흥민','이강인'),fact.replace('2018년부터 ','오래전부터 '),fact.replace('주장','감독')]){
      expect(editHomefeedProse({bodyPlain:intro+' '+other}).bodyPlain).toBe(intro+' '+other);
    }
  });
  it('does not mask the primary error if the preview dialog stays open',async()=>{
    const field={isVisible:async()=>true,evaluate:async()=>false,click:async()=>{}};
    const frame={$$:async()=>[field]};
    await expect(insertPreviewDialog(frame as never,{keyboard:{press:async()=>{}}} as never,'https://blog.naver.com/leader_248/224522924090',{delay:async(ms:number)=>{if(ms===300)throw new Error('cancelled')}})).rejects.toThrow('cancelled');
  });
});
