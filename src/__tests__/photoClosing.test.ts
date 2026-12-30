import { describe, expect, it } from 'vitest';
import { findPhotoTells, withoutLectures, withoutMeta, withoutTrailingName } from '../imageNarrative/narrativeBuilder/photoTells';
import { closingBlock, closingWords, contactWay, findWeakClosing, inviteOf, keepContact, withInvite } from '../imageNarrative/narrativeBuilder/photoClosing';
import { findMissingVoice, toldBy } from '../imageNarrative/narrativeBuilder/photoNotes';
import { normalizeImageNarrativeContext, formatImageNarrativeContext } from '../imageNarrative/context';

const LANDLINE = '업체명: 한결타일\n전화: 051-000-1234';
const MOBILE = '업체명: 온돌설비\n전화: 010-0000-1234';
const ROW = '한결타일 051-000-1234';
const GOOD = `아랫집에서 연락은 왔는데 어디서 새는지 모르겠으면, 물을 쓸 때만 새는지 하루 종일 새는지 보고 전화로 말해 주세요. 언제부터였는지만 들어도 어디부터 볼지 말씀드릴 수 있어요.\n${ROW}`;
const why = (text: string, given = LANDLINE): string => findWeakClosing([{ key: '1-1', text: '본문' }, { key: 'end', text }], given)[0]?.why ?? '';

describe('시공 사진 글: 연락하고 싶어지는 마무리', () => {
  it('사진을 받을 수 있는 번호인지 가려서 부탁을 정한다', () => {
    expect([contactWay(MOBILE), contactWay(LANDLINE), contactWay('카카오톡: hangyeol'), contactWay('업체명: 한결타일')]).toEqual(['photo', 'call', 'photo', 'none']);
    expect(closingBlock(LANDLINE)).toContain('사진을 보내 달라고 하지 않는다');
    expect(closingBlock('')).toContain('연락하라는 말을 하지 않고');
    expect(closingBlock(MOBILE)).toContain('받는 길: 문자.');
    expect(closingBlock('카카오톡: hangyeol')).toContain('받는 길: 카카오톡.');
  });

  it('번호만 있는 끝과 "문의 주세요"만 있는 끝을 찾고, 까닭이 있는 끝은 둔다', () => {
    expect(why(ROW)).toContain('연락할 까닭이 없다');
    expect(why(`욕실 방수는 편하게 문의 주세요.\n${ROW}`)).toContain('연락할 까닭이 없다');
    expect(why(GOOD)).toBe('');
    expect(closingWords(GOOD)).not.toContain('051');
    expect(findWeakClosing([{ key: 'end', text: '물 쓸 때만 새는지부터 보세요.' }], '업체명: 한결타일')).toEqual([]);
  });

  it('이런 문제가 있으면 달려간다고 부르고 아래로 문의 달라고 한다. 어디까지인지는 적어 준 대로만', () => {
    const shop = { name: '한결타일', industry: '욕실 타일', region: '부산, 김해' };
    expect(inviteOf(shop, LANDLINE, true)).toEqual({ comes: true, line: '이런 문제로 고민이시면 저희가 부산 · 김해 어디든 달려갑니다. 아래로 편하게 문의 주세요.', places: ['부산', '김해'] });
    expect(inviteOf({ ...shop, serviceArea: 'nationwide' }, LANDLINE, true)?.line).toContain('전국 어디든 달려갑니다');
    expect(inviteOf({ name: '한결' }, LANDLINE, true)?.line).toContain('저희가 직접 달려갑니다');
    expect(inviteOf({ ...shop, blogOwner: 'agency' }, LANDLINE, true)?.line).not.toContain('저희');
    // People go to a clinic, a cafe and a car shop; and nobody is asked to call where no number was given.
    for (const industry of ['치과', '카페', '자동차 정비', '태권도장', '전기구이 통닭']) expect(inviteOf({ industry, region: '부산' }, LANDLINE, true)).toEqual({ comes: false, line: '비슷한 일로 고민이시면 아래로 편하게 문의 주세요.' });
    expect(inviteOf(shop, '업체명: 한결타일', true)).toBeNull();
  });

  it('부르는 말이 빠지면 다시 쓰라고 하고, 그래도 없으면 연락처 앞에 그대로 넣는다', () => {
    const invite = inviteOf({ name: '한결타일', industry: '욕실 타일', region: '부산' }, LANDLINE, true);
    const weak = (text: string): string => findWeakClosing([{ key: 'end', text }], LANDLINE, invite)[0]?.why ?? '';
    expect(weak(GOOD)).toContain('손님을 부르는 말이 없다');
    const called = withInvite(GOOD, invite);
    expect(called.split('\n').at(-2)).toBe('이런 문제로 고민이시면 저희가 부산 어디든 달려갑니다. 아래로 편하게 문의 주세요.');
    expect(called.split('\n').at(-1)).toBe(ROW);
    expect(weak(called)).toBe('');
    expect(withInvite(called, invite)).toBe(called);
    const own = `아랫집 연락 받고 막막하시면 부산 어디든 저희가 달려갈게요. 아래 번호로 전화 주세요.\n${ROW}`;
    expect(withInvite(own, invite)).toBe(own);
    expect(withInvite(GOOD, null)).toBe(GOOD);
    // Asked already, but not said that we come: the same line is mended, never a second one under it.
    const half = `언제부터 샜는지 전화로 말해 주세요.\n아랫집에 물이 새서 고민이시라면 부산 타일 시공은 아래로 편하게 문의해 주세요.\n${ROW}`;
    expect(withInvite(half, invite)).toBe(`언제부터 샜는지 전화로 말해 주세요.\n아랫집에 물이 새서 고민이시라면 저희가 부산 어디든 달려갑니다. 아래로 편하게 문의 주세요.\n${ROW}`);
    expect(withInvite(`아래로 문의 주세요.\n${ROW}`, invite)).toBe(`${invite?.line}\n${ROW}`);
    expect(withInvite(`언제부터 샜는지 말해 주세요. 아랫집에 물이 새서 고민이시면 한결타일로 편하게 문의해 주세요.\n${ROW}`, invite)).toBe(`언제부터 샜는지 말해 주세요. 아랫집에 물이 새서 고민이시면 저희가 부산 어디든 달려갑니다. 아래로 편하게 문의 주세요.\n${ROW}`);
    expect(closingBlock(LANDLINE, invite)).toContain('부산 어디든 달려갑니다');
  });

  it('업체가 적은 지역만 부른다: 울산 업체 글에 부산이 오면 울산으로, 지역이 빠지면 넣는다', () => {
    const of = (info: object): ReturnType<typeof inviteOf> => inviteOf({ name: '한결타일', industry: '욕실 타일', ...info }, LANDLINE, true);
    const wrong = `아랫집 연락 받고 막막하시면 부산 어디든 저희가 달려갑니다. 아래로 편하게 문의 주세요.\n${ROW}`;
    const mended = (place: string): string => `아랫집 연락 받고 막막하시면 저희가 ${place} 어디든 달려갑니다. 아래로 편하게 문의 주세요.\n${ROW}`;
    expect(withInvite(wrong, of({ region: '울산' }))).toBe(mended('울산'));
    expect(withInvite(wrong, of({ region: '서울' }))).toBe(mended('서울'));
    expect(withInvite(wrong, of({ region: '부산', serviceArea: 'nationwide' }))).toBe(mended('전국'));
    expect(withInvite(wrong.replace('부산 어디든 ', ''), of({ region: '울산, 양산' }))).toBe(mended('울산 · 양산'));
    const right = wrong.replace('부산', '울산이나 양산');
    expect(withInvite(right, of({ region: '울산, 양산' }))).toBe(right);
  });

  it('무엇을 말해 줄지 뭉뚱그린 끝을 찾고, 제목 끝에 덜렁 붙은 업체 이름은 뗀다', () => {
    expect(why(`언제부터 샜는지 전화로 말해 주세요. 말씀해 주신 증상을 바탕으로 안내해 드릴게요.\n${ROW}`)).toContain('뭉뚱그렸다');
    expect(why(`언제부터 샜는지 전화로 말해 주세요. 아직 안 뜯어도 되는지 안내해 드릴게요.\n${ROW}`)).toBe('');
    expect(withoutTrailingName('부산 욕실 방수공사, 바닥을 다 걷은 까닭 한결타일', '한결타일')).toBe('부산 욕실 방수공사, 바닥을 다 걷은 까닭');
    expect(withoutTrailingName('부산 타일은 한결타일', '한결타일')).toBe('부산 타일은 한결타일');
    expect(withoutTrailingName('부산 욕실 방수공사, 바닥을 다 걷은 까닭', undefined)).toBe('부산 욕실 방수공사, 바닥을 다 걷은 까닭');
  });

  it('유선 번호에 사진을 보내라는 말과, 적어 주지 않은 약속을 찾는다', () => {
    const photo = `갈라진 자리 사진을 찍어 보내 주세요. 어디부터 볼지 말씀드릴게요.\n${ROW}`;
    expect(why(photo)).toContain('사진을 받을 번호가 없다');
    expect(why(photo, MOBILE)).toBe('');
    expect(why(`어느 방이 차가운지 전화로 말해 주세요. 살펴볼 부분을 말씀드릴게요.\n${ROW}`)).toContain('뭉뚱그렸다');
    const free = `언제부터 샜는지 전화로 말해 주시면 무료로 봐 드려요.\n${ROW}`;
    expect(why(free)).toContain('"무료"');
    expect(why(free, `${LANDLINE}\n특징과 경력: 누수 점검 무료`)).toBe('');
  });

  it('두 번 고치고도 남은 안내 문장은 빼되, 그 말뿐이면 그대로 두고 덜 해도 된다는 말은 지킨다', () => {
    const lecture = '물을 채워 새는지 보는 방법이 있어요.';
    expect(withoutLectures(`하루는 말리기만 했어요. ${lecture}`, '')).toBe('하루는 말리기만 했어요.');
    expect(withoutLectures(lecture, '')).toBe(lecture);
    const less = '옆 타일까지 들떠 있었어요. 물이 샌다고 매번 바닥을 다 뜯는 건 아니에요.';
    expect(withoutLectures(less, '')).toBe(less);
  });

  it('글을 부탁할 때 쓴 말이 글에 섞이면 그 문장만 빠진다', () => {
    const leak = '안방 온도가 얼마나 달라졌는지는 재료에 나온 범위에서 말씀드릴 수 있어요.';
    expect(withoutMeta(`물이 맑아졌어요. ${leak}`)).toBe('물이 맑아졌어요.');
    expect(findPhotoTells([{ key: '1-1', text: leak }], '', false)[0]?.why).toContain('부탁할 때 쓴 말');
    expect(withoutMeta('재료비는 따로 안 받았어요.')).toBe('재료비는 따로 안 받았어요.');
  });

  it('엔진이 빠뜨린 전화와 카카오톡은 적어 준 그대로 붙이고, 있으면 다시 붙이지 않는다', () => {
    const info = { name: '한결타일', phone: '051-000-1234', kakao: 'hangyeol' };
    expect(keepContact('언제부터 샜는지 말해 주세요.', info)).toBe('언제부터 샜는지 말해 주세요.\n한결타일 051-000-1234\n카카오톡 hangyeol');
    expect(keepContact('전화 051 000 1234\n카톡 hangyeol', info)).toBe('전화 051 000 1234\n카톡 hangyeol');
    expect(keepContact('', undefined)).toBe('');
    // A bare number does not say whose it is; a closing that names the shop is left alone.
    expect(keepContact('아래로 편하게 문의 주세요.\n051-000-1234', { name: '한결타일', phone: '051-000-1234' })).toBe('아래로 편하게 문의 주세요.\n한결타일 051-000-1234');
    expect(keepContact('한결타일입니다.\n051-000-1234', { name: '한결타일', phone: '051-000-1234' })).toBe('한결타일입니다.\n051-000-1234');
  });

  it('손님이 한 말은 글까지 간다: 칸에서 자료로, 빠지면 다시 넣으라고 한다', () => {
    const context = normalizeImageNarrativeContext({ customerSaid: '아랫집에서 또 올라왔어요', hardPart: '옆 타일까지 들떠 있었음', customerAfter: '아랫집 볼 낯이 생겼다', notes: '총 3일 걸림', lessNeeded: '옆 타일이 멀쩡하면 둘레만', paid: '180만 원' });
    expect(formatImageNarrativeContext(context)).toMatch(/손님이 처음 한 말: 아랫집에서 또 올라왔어요[\s\S]*애먹은 것과 그렇게 한 까닭: 옆 타일까지[\s\S]*끝나고 손님이 한 말: 아랫집 볼 낯이[\s\S]*안 해도 되는 경우: 옆 타일이[\s\S]*든 돈\(공개해도 되는 값\): 180만 원/u);
    expect(toldBy(context).split('\n')).toHaveLength(6);
    const lines = [{ key: 'intro', text: '욕실 바닥을 뜯었어요.' }, { key: '1-1', text: '배수구 둘레부터 봤어요.' }, { key: '2-1', text: '타일을 다시 붙였어요.' }, { key: 'end', text: ROW }];
    expect(findMissingVoice(context, lines)).toMatchObject([{ key: 'intro', grow: true }, { key: '2-1', grow: true }]);
    const told = [{ key: 'intro', text: '"아랫집에서 또 올라왔어요." 전화 너머 첫마디였어요.' }, { key: '1-1', text: '"아랫집 볼 낯이 생겼다"고 하시더라고요.' }];
    expect(findMissingVoice(context, told)).toEqual([]);
    expect(findMissingVoice(undefined, lines)).toEqual([]);
  });
});
