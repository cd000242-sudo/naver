// Shopping posts that sounded like a machine (2026-12-29, owner: "쇼핑커넥트는 글이 좀 ai티가 많이나고").
// Every line below is from the published boots post or from its draft: the desk had made four of them worse.
import { describe, expect, it } from 'vitest';
import { COMPACT_SHOPPING_RULES } from '../content/compactPrompt/compactVoiceRules';
import { buildCompactPromptFromSource } from '../content/compactPrompt/compactSelect';
import { findDeskHints } from '../content/deskEdit/deskHints';
import { createGuardContext, rejectReason, type DeskEdit } from '../content/deskEdit/deskPatch';
import { buildDeskPrompt } from '../content/deskEdit/deskPrompt';
import { findShopTells, shopEditProblem } from '../content/deskEdit/deskShopTells';

const STORY = `산 분 이야기 하나만 할게요
밖에서 하는 일이 많은 분인데 겨울에 일반 신발로 버티다가 고생을 한번 했어요
그러고는 이걸 신었는데, 새벽 출근길에 발끝까지 찬기가 없으니까 여분으로 한 켤레 더 사고 싶어졌대요`;
const FLAT = '밖에서 일하면서 일반 신발로 한번 고생하고 이걸 280으로 신은 분은, 새벽 출근길에 발끝까지 찬기가 없으니까 여분으로 한 켤레 더 사고 싶어 해요';
const MATERIAL = `1. 새벽출근할때 신으면 정말 따수워요. 외부업무가 주라서 일반 신발 신었다가 고생 한번하고는 여분으로 한켤레 더 구매하고 싶네요. 2. 사이즈: 280mm 다 좋은데 발바닥이 좀 딱딱한편이라네요. 한 짝을 저울에 올린 사진이 있었는데 표시창에는 255g로 보였어요. ${'후기가 이어진다. '.repeat(20)}`;
const edit = (over: Partial<DeskEdit>): DeskEdit => ({ why: '말맛', find: '발바닥이 좀 딱딱한 편으로 느껴질 수 있어요', replace: '바닥이 좀 딱딱하대요', proof: '', ...over });

describe('기계가 쓴 쇼핑 글의 티를 줄째로 짚는다', () => {
  it('모르는 사람의 몸과 마음을 사실로 적은 줄', () => {
    const hint = findShopTells(`평소 265를 신는 칼발인 분도 265가 편하고, 평발인 분도 265가 편해요\n평소 270인 분도 270이 딱 맞아요\n${FLAT}`).join('\n');
    expect(hint).toContain('남의 몸과 마음을');
    expect(hint).toContain('"평소 270인 분도');
    expect(hint).toContain('"밖에서 일하면서');
  });
  it('어디에 적혀 있는지 알리는 줄', () => {
    const hint = findShopTells("상품 설명에 적힌 무게가 약 260g이에요\n한 짝을 저울에 올린 사진에는 255g로 보여요\n상품 설명에는 '완전 방수'라고 크게 적혀 있어요\n정사이즈라고 답한 비율이 85%예요").join('\n');
    expect(hint).toContain('어디에 적혀 있는지');
    expect(hint).toContain('4개');
  });
  it('흐리는 말은 두 줄까지. 다칠 일, 세탁, 값에 붙은 것은 세지 않는다', () => {
    const vague = ['신고 벗기 편할 수 있어요', '좀 딱딱한 편으로 느껴질 수 있어요', '받쳐 주는 쪽으로 보여요', '생활방수 정도로 볼 수도 있어요'];
    expect(findShopTells(vague.join('\n')).join('\n')).toContain('흐리는 말');
    expect(findShopTells(vague.slice(0, 2).join('\n'))).toEqual([]);
    expect(findShopTells('뜨거울 수 있어요\n건조기에 돌리면 줄 수 있어요\n옵션마다 값이 다를 수 있어요\n손을 다칠 수 있어요')).toEqual([]);
  });
  it('고른 척, 점수 매기는 척하는 줄', () => {
    const hint = findShopTells('저는 이 덮개에 점수를 제일 많이 줬어요\n저는 치수가 제일 걸렸어요\n걸리는 건 바닥이에요').join('\n');
    expect(hint).toContain('고른 척');
    expect(hint).toContain('"저는 이 덮개에 점수를');
  });
  it('자료를 놓고 견주는 티가 나는 줄 (새 규칙으로 쓴 첫 글에 남아 있던 것)', () => {
    const lines = ['파는 쪽 말은 아주 세요', '근데 산 쪽 말은 생활방수부터 있어요', '바닥은 말이 갈려요', '따뜻할 것 같다고 기대만 적은 글도 섞여 있어서', '평소 265인데 280이 편하게 맞은 예도 있어요'];
    const hint = findShopTells(lines.join('\n')).join('\n');
    expect(hint).toContain('자료를 읽은 티');
    expect(hint).toContain('5개');
    expect(findShopTells(lines[0])).toEqual([]);
    expect(findShopTells('남성 방수 방한화를 찾는다면 이건 꽤 큰 점수예요\n겨울 작업화로는 합격이에요').join('\n')).toContain('고른 척');
  });
  it('물건을 주어로 말하는 줄, 읽는 사람에게 권하는 줄은 건드리지 않는다', () => {
    expect(findShopTells('칼발이든 발볼 넓은 평발이든 265면 맞아요\n바닥이 좀 딱딱하대요\n종일 앉아 있는 분은 발목 높이가 덜 부담스러워요\n발볼 넓은 분은 한 치수 올려요')).toEqual([]);
  });
  it('쇼핑 글에만 쓴다', () => {
    const line = "상품 설명에 적힌 무게가 약 260g이에요\n상품 설명에는 '완전 방수'라고 적혀 있어요";
    expect(findDeskHints(line, 'affiliate').join('\n')).toContain('어디에 적혀 있는지');
    expect(findDeskHints(line, 'homefeed').join('\n')).not.toContain('어디에 적혀 있는지');
  });
});

describe('산 분 이야기 한 토막은 편집장이 뭉개지 못한다', () => {
  const ctx = createGuardContext('affiliate', MATERIAL, `${STORY}\n발바닥이 좀 딱딱한 편으로 느껴질 수 있어요`);
  it('이야기를 남의 속마음을 아는 사실로 바꾸면 버린다', () => {
    expect(rejectReason(edit({ find: STORY, replace: FLAT }), ctx)).toMatch(/산 사람 이야기/);
    expect(rejectReason(edit({ why: '사실', find: STORY, replace: FLAT, proof: '여분으로 한켤레 더 구매하고 싶네요' }), ctx)).toMatch(/산 사람 이야기/);
  });
  it('이야기 안의 틀린 말만 고치는 것은 받는다', () => {
    expect(rejectReason(edit({ why: '사실', find: STORY, replace: STORY.replace('밖에서 하는 일이 많은 분인데', '바깥일이 많은 분인데'), proof: '외부업무가 주라서 일반 신발 신었다가' }), ctx)).toBe('');
  });
  it('어디에 적혀 있는지 알리는 줄을 새로 넣으면 버린다', () => {
    expect(rejectReason(edit({ why: '알맹이', find: '발바닥이 좀 딱딱한 편으로 느껴질 수 있어요', replace: '한 짝을 저울에 올린 사진에는 255g로 보이고, 발바닥은 좀 딱딱해요', proof: '표시창에는 255g로 보였어요' }), ctx)).toMatch(/적혀 있는지/);
  });
  it('후기를 놓고 견주는 말을 새로 넣으면 버린다 (편집장이 실제로 넣었던 줄)', () => {
    expect(rejectReason(edit({ find: '발바닥이 좀 딱딱한 편으로 느껴질 수 있어요', replace: '발바닥은 딱딱하다고 한 예도 있어요' }), ctx)).toMatch(/자료를 읽은 티/);
  });
  it('흐리는 말을 "~대요"로 바꾸는 것은 옮기는 줄이 늘어도 받는다', () => {
    expect(rejectReason(edit({}), ctx)).toBe('');
    expect(rejectReason(edit({ find: '발바닥이 좀 딱딱한 편으로 느껴질 수 있어요', replace: '발바닥이 좀 딱딱한 편으로 느껴질 수 있대요' }), ctx)).toMatch(/옮기는/);
  });
  it('이야기 토막은 옮기는 줄로 세지 않는다', () => {
    const text = `${STORY}\n\n바닥이 좀 딱딱하대요\n방수는 눈길까지래요\n가볍대요`;
    expect(findDeskHints(text, 'affiliate').join('\n')).not.toContain('남의 말을 옮기는 줄이');
  });
});

describe('쓰는 사람과 편집장이 같은 말을 듣는다', () => {
  const desk = buildDeskPrompt({ mode: 'affiliate', article: '글', material: '자료', today: '2026년 12월 29일' });
  it('한 사람 말은 "~대요"로 짧게, 흐리는 말은 쓰지 않는다', () => {
    for (const text of [COMPACT_SHOPPING_RULES, desk]) {
      expect(text).toContain('바닥이 좀 딱딱하대요');
      expect(text).not.toContain('물건을 주어로 낮춰 말한다');
      expect(text).toContain('남의 몸과 마음');
      expect(text).toContain('어디에 적혀 있는지');
    }
  });
  it('아직 안 써 본 사람이 많다는 것은 알리지 않고, 그 성능을 세게 말하지 않는다', () => {
    expect(COMPACT_SHOPPING_RULES).toContain('그 성능을 세게 말하지 않는다');
    expect(COMPACT_SHOPPING_RULES).not.toContain('("사용 전이긴 하지만") 그것도 말한다');
    expect(desk).toContain('글에는 옮기지 않고');
  });
  it('편집장은 산 분 이야기를 그대로 둔다', () => {
    expect(desk).toContain('말끝까지 그대로 둔다');
    expect(desk).not.toContain('"~할 수 있어요", "~하기도 해요"처럼 낮춰 적는다');
  });
});

describe('다른 주제로 저장한 블로그 설정이 쇼핑 글의 독자를 정하지 않는다', () => {
  const profile = ['[블로그 설정]', '이 글은 아래 블로그의 독자에게 쓴다. 방향: 홈판.', '- 독자 · 상황 · 질문에 맞는 각도와 예시를 고른다. 제외 주제는 다루지 않는다.', 'BLOG_PROFILE_DATA',
    JSON.stringify({ profileVersion: 8, intent: 'homefeed', topics: ['방송 화제'], exclusions: ['열애 추측'], reader: '방송을 보고 사연이 궁금한 시청자', situations: ['어제 방송을 봤다'], questions: ['왜 화제가 됐나'], purpose: '궁금증에 답한다', voiceExamples: ['근데 이건 좀 웃겼다'], voicePreferences: ['짧게'] }),
    'END_BLOG_PROFILE_DATA'].join('\n');
  const make = (mode: 'affiliate' | 'homefeed'): string => buildCompactPromptFromSource({ rawText: '상품명: 방한화\n따뜻해요', contentPolicyPrompt: profile } as never, mode, { keyword: '방한화' });
  it('말투와 제외 주제만 남긴다', () => {
    const shop = make('affiliate');
    expect(shop).not.toContain('방송을 보고');
    expect(shop).not.toContain('왜 화제가 됐나');
    expect(shop).not.toContain('아래 블로그의 독자에게 쓴다');
    expect(shop).toContain('살까 말까 하는 사람이다');
    expect(shop).toContain('- 제외 주제는 다루지 않는다');
    expect(shop).toContain('근데 이건 좀 웃겼다');
    expect(shop).toContain('열애 추측');
  });
  it('홈판 글에는 그대로 싣는다', () => { expect(make('homefeed')).toContain('방송을 보고 사연이 궁금한 시청자'); });
});

describe('값을 흐리는 줄과 흠을 감싸는 줄 (2026-12-31)', () => {
  const told = (line: string): string => findShopTells(`## 값\n${line}\n발목까지 털이 있어요`).join('\n');
  it('두 개 값을 흐리는 줄을 짚는다', () => {
    for (const line of ['51,900원이 두 켤레 값은 아닐 수 있고요', '둘이 입을 두 세트를 합친 값은 아닐 수 있어요']) expect(told(line)).toContain('값을 흐리는 줄');
    for (const line of ['두 켤레면 103,800원이에요', '이 값이 아깝지 않아요', '값은 옵션에 따라 달라질 수 있어요']) expect(told(line)).toBe('');
  });
  it('흠을 대신 변명하는 줄을 짚는다', () => {
    for (const line of ['이 값에 이 정도 가위질은 좀 봐줘요', '실밥 정도는 애교예요']) expect(told(line)).toContain('흠을 대신 변명해 주는 줄');
    for (const line of ['가운데 솔기를 봐 주세요', '실밥은 받은 날 가위로 잘라요']) expect(told(line)).not.toContain('흠을 대신 변명해 주는 줄');
  });
  it('자료를 어떻게 다뤘는지 말하는 줄을 짚는다', () => {
    for (const line of ['치수 안내로 옮기기 어려워요', '무늬가 다르면 말을 섞기 어려워요', '이건 소프킨에 붙일 말은 아니지만', '다만 그건 소프킨 이야기예요', '이 기록만으로 15mm 크게', '소프킨 길이로 옮길 수는 없어요', '원단을 한데 묶으면 안 되겠어요', '그린 스트라이프의 성질로 옮겨 말할 수는 없는 얘기예요']) expect(told(line)).toContain('자료를 어떻게 다뤘는지');
    for (const line of ['산 분 이야기 하나만 할게요', '소프킨은 잘 늘어나요', '물과 섞어 써요']) expect(told(line)).not.toContain('자료를 어떻게 다뤘는지');
  });
  it('가게에 적힌 이름을 그대로 옮긴 줄을 짚는다', () => {
    for (const line of ['[씬라이트] 스파오 후드 재킷', 'SPJPG4TC24 : SPAO는']) expect(told(line)).toContain('가게에 적힌 꼴');
    for (const line of ['스파오 씬라이트 후드 재킷은', 'HFAC 남자 방한화는 51,900원이에요', '아테즈 AERO 테크 후드', '검정 L(100)이 맞았어요', '450mm 단품이에요']) expect(told(line)).not.toContain('가게에 적힌 꼴');
  });
  it('편집장이 가게 이름이나 자료 다룬 말을 새로 넣으면 버린다 (잠옷 글에 실제로 넣었던 줄)', () => {
    const line = '하나만 고르라면\n실크핏 그린 스트라이프예요';
    expect(shopEditProblem(line, `${line}\n[엔믹스 PICK] 도씨 26FW 긴팔 카라 커플 겨울 잠옷 세트예요`)).toMatch(/가게에 적힌 이름/);
    expect(shopEditProblem(line, `${line}\n소프킨 길이로 옮길 수는 없어요`)).toMatch(/자료를 읽은 티/);
    expect(shopEditProblem(line, '도씨 잠옷에서 하나만 고르라면\n실크핏 그린 스트라이프예요')).toBe('');
  });
});
