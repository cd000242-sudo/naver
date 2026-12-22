import {describe,it,expect} from 'vitest';
import {editHomefeedProse} from '../content/homefeedProse.js';

const fact='12곡 가사를 혼자 쓴 아이유가 정규 6집 트랙리스트를 공개했어요.';
const detail="타이틀곡 'Good girl recipe'는 해외 작곡진과 함께 작곡했는데요.";
const bridge='가사와 작곡에 참여한 방식은 앨범 안에서 어떻게 달라질까요?';
const title='타이틀곡은 해외 작곡진과 함께 만들었어요';
const content="타이틀곡 'Good girl recipe'는 두 번째 트랙이에요. 아이유가 직접 가사를 쓰고 해외 작곡진과 함께 곡을 만들었습니다.";
const intro=[fact,detail,bridge].join(' ');
const fixture={introduction:intro,headings:[{title,content}],bodyPlain:[fact,detail,bridge,title,content].join('\n\n'),bodyHtml:[fact,detail,bridge,title,content].map(x=>'<p>'+x+'</p>').join('')};
describe('homefeed opening edits',()=>{
  it('leaves the name and the more precise explanation in the section',()=>{
    const out=editHomefeedProse(fixture);
    expect(out.introduction).toBe(fact);
    expect(out.headings).toEqual(fixture.headings);
    expect(out.bodyPlain).toBe([fact,title,content].join('\n\n'));
    expect(out.bodyHtml).toBe([fact,title,content].map(x=>'<p>'+x+'</p>').join(''));
    expect(editHomefeedProse(out)).toEqual(out);
    expect(fixture.introduction).toBe(intro);
  });
  it('drops the direct heading echo and leaves the following dated event',()=>{
    const heading='첫 공연은 서울에서 시작했어요';
    const phrase='첫 공연은 서울에서 시작했습니다.';
    const extra='공연은 2027년 1월 3일에 열렸어요.';
    const text=phrase+' '+extra;
    const result=editHomefeedProse({headings:[{title:heading,content:text,body:text}],bodyPlain:heading+'\n\n'+text,bodyHtml:'<h2>'+heading+'</h2><p>'+text+'</p>'});
    expect(result.headings).toEqual([{title:heading,content:extra,body:extra}]);
    expect(result.bodyPlain).toBe(heading+'\n\n'+extra);
    expect(result.bodyHtml).toBe('<h2>'+heading+'</h2><p>'+extra+'</p>');
  });
  it('does not lose an unconfirmed name, assertion, quantity, direct quote or unique detail',()=>{
    for (const s of [detail.replace('해외','국내'),detail.replace('함께','함께 4월에'),detail.replace('recipe','solo'),detail.replace('작곡했는데요','작곡하지 않았어요'),'“'+detail+'”','뉴스1에 따르면 '+detail]) {
      const introduction=fact+' '+s;
      expect(editHomefeedProse({introduction,headings:fixture.headings}).introduction).toBe(introduction);
    }
    const h={title:'연기한 앨범이 공개됐어요',content:'연기한 앨범이 공개됐어요.'};
    expect(editHomefeedProse({headings:[h]}).headings).toEqual([h]);
    expect(editHomefeedProse(fixture,'원본을 유지해 주세요')).toBe(fixture);
  });
});

it('matches the actual keyword draft with the question on a separate line',()=>{
  const actual = {...fixture, introduction:fact+' '+detail+'\n\n'+bridge,
    bodyPlain:fact+' '+detail+'\n\n'+bridge+'\n\n'+title+'\n\n'+content,
    bodyHtml:'<p>'+fact+' '+detail+'</p><p>'+bridge+'</p><h2>'+title+'</h2><p>'+content+'</p>'};
  const result=editHomefeedProse(actual);
  expect(result.introduction).toBe(fact);
  expect(result.bodyPlain).toBe([fact,title,content].join('\n\n'));
  expect(result.bodyHtml).toBe('<p>'+fact+'</p><h2>'+title+'</h2><p>'+content+'</p>');
});

describe('preserve new facts in a partially repeated opening',()=>{
 const ordinal="타이틀곡 '굿 걸 레시피'(Good girl recipe)는 두 번째 트랙이에요.";
 const role='타이틀곡은 두 번째 트랙에 놓였어요';
 const backing='이번 앨범에서는 별도의 피처링 없이 아이유가 전곡을 소화할 예정이에요.';
 const act='목소리는 피처링 없이 담을 예정이에요';
 const check=(title:string,content:string)=>editHomefeedProse({headings:[{title,content}],bodyPlain:title+'\n\n'+content,bodyHtml:'<h2>'+title+'</h2><p>'+content+'</p>'});
 it('keeps both names and removes only the redundant position',()=>{
   const out=check(role,ordinal);
   const shorter="타이틀곡은 '굿 걸 레시피'(Good girl recipe)입니다.";
   expect(out.headings[0]).toEqual({title:role,content:shorter});
   expect(out.bodyPlain).toBe(role+'\n\n'+shorter);
   expect(out.bodyHtml).toBe('<h2>'+role+'</h2><p>'+shorter+'</p>');
 });
 it('keeps a new action and a confirmed actor beneath the same modifier',()=>{
   expect(check(act,backing).headings[0].content).toBe('이번 앨범에서는 아이유가 전곡을 소화할 예정이에요.');
 });
 it('keeps separate artists and comparisons distinct',()=>{
   const other='이번 앨범에서는 피처링 없이 태연이 노래했습니다.';
   expect(check('피처링 없이 노래한 아이유',other).headings[0].content).toBe(other);
   expect(check('타이틀곡은 두 번째 트랙과 달라요',ordinal).headings[0].content).toBe(ordinal);
 });
 it('keeps differing ordinal, opposite meaning, quotes or marked-up material intact',()=>{
   expect(check(role.replace('두','세'),ordinal).headings[0].content).toBe(ordinal);
   for(const s of ['“'+ordinal+'”',ordinal.replace('두 번째','열두 번째'),ordinal.replace('이에요.','이 아니에요.')]){
     expect(check(role,s).headings[0].content).toBe(s);
   }
   expect(check('피처링 없이 담지 않았어요',backing).headings[0].content).toBe(backing);
   expect(check(act,backing.replace('피처링','반주')).headings[0].content).toContain('반주 없이');
   const rich={headings:[{title:role,content:ordinal}],bodyHtml:'<p><strong>'+ordinal+'</strong></p>'};
   expect(editHomefeedProse(rich).headings).toEqual(rich.headings);
 });
});
