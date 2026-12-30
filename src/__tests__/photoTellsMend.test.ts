import { describe, expect, it, vi } from 'vitest';
import { findEchoes, findMissingOffers, findPhotoTells, sayWe } from '../imageNarrative/narrativeBuilder/photoTells';
import { buildMendPrompt, mendPhotoLines, type PhotoMendInput } from '../imageNarrative/narrativeBuilder/photoMend';

const keys = (text: string, facts = '', business = false, key = '1-1'): number => findPhotoTells([{ key, text }], facts, business).length;

describe('사진 글에서 기계 티가 나는 줄 찾기', () => {
  it('보고 있는 사진을 다시 설명하는 줄을 찾는다', () => {
    for (const line of ['사진을 보면 바다가 펼쳐져 있어요.', '사진 속 고양이는 졸고 있어요.', '아이가 뛰어노는 모습이에요.', '노을이 지는 장면이 담겨 있어요.', '간판도 확인할 수 있습니다.']) expect(keys(line), line).toBe(1);
  });

  it('어느 글에나 붙는 분위기 말과, 적지 않은 맛 · 냄새를 찾는다', () => {
    for (const line of ['고즈넉한 정취를 느꼈어요.', '바다와 하늘이 어우러져 있었어요.', '다양한 메뉴가 있어요.', '소중한 추억이 됐어요.', '향긋한 커피 냄새가 났어요.', '겉은 바삭하고 속은 쫄깃했어요.', '파도 소리가 들렸어요.']) expect(keys(line), line).toBe(1);
  });

  it('글쓴이가 적어 준 말이면 그 사람 말이니 두고, 보기에 그렇다는 말도 둔다', () => {
    expect(keys('겉은 바삭하고 속은 쫄깃했어요.', '튀김이 쫄깃했음')).toBe(0);
    expect(keys('겉이 쫄깃해 보여요.')).toBe(0);
    expect(keys('소중한 추억이 됐어요.', '아이한테 소중한 추억')).toBe(0);
  });

  it('사실을 말하는 보통 줄은 건드리지 않는다', () => {
    for (const line of ['대기실까지 있더라고요. 근데 에어컨은 없고 선풍기만 있어서 조금 아쉬웠어요.', '주차장이 좁아서 두 바퀴 돌았어요.', '타일을 걷어내니 바닥이 젖어 있었어요.', '간판 글씨가 파란색으로 바뀌었어요.', '물이 새던 자리를 먼저 말렸어요.']) expect(keys(line) + keys(line, '', true), line).toBe(0);
  });

  it('업체 글은 홍보 문구를 보고, 맛 표현은 보지 않는다', () => {
    expect(keys('꼼꼼하게 최선을 다해 시공했습니다.', '', true)).toBe(1);
    expect(keys('꼼꼼하게 챙겼어요.')).toBe(0);
    expect(keys('육즙이 가득한 돈까스입니다.', '', true)).toBe(0);
  });

  it('업체 글에서 사진 이름표, 남의 전단 읽듯 하는 말, 알맹이 없는 말을 찾는다', () => {
    for (const line of ['작업을 마친 욕실 바닥이에요.', '손대기 전 주방이에요.', '줄눈까지 마무리한 뒤의 상태예요.', '가격표에는 45만 원으로 적혀 있어요.', '무료 견적을 안내하고 있어요.', '현장 상태에 따라 달라질 수 있죠.', '먼저 확인해 보는 게 좋아요.', '공간별 비용을 짚어볼게요.']) expect(keys(line, '', true), line).toBe(1);
    for (const line of ['바닥만 하면 45만 원이에요.', '작업은 하루, 말리는 데 하루 걸려요.', '작업 전에 짐만 빼 두시면 돼요.', '치료 효과는 개인마다 다를 수 있어 의료진과의 상담이 필요합니다. 본 글은 의료광고법에 따라 작성되었습니다.']) expect(keys(line, '', true), line).toBe(0);
  });

  it('전단에 있는 할인과 기간이 글에 없으면 그 사진 밑에 넣으라고 한다', () => {
    const flyer = [{ key: '1-1', printed: '새해 욕실 행사 / 1월 4일 ~ 1월 31일 / 바닥 덧방 45만 원부터 / 줄눈 함께 하면 10만 원 할인 / 방문 견적 무료 / 051-000-1234' }];
    const [tell] = findMissingOffers(flyer, '욕실 바닥은 45만 원이에요.', '2026년 12월 30일');
    expect(tell).toMatchObject({ key: '1-1', grow: true });
    for (const part of ['1월 4일 ~ 1월 31일', '10만 원 할인', '방문 견적 무료', '2026년 12월 30일']) expect(tell?.why).toContain(part);
    expect(tell?.why).not.toContain('45만 원부터');
    expect(findMissingOffers(flyer, '새해 행사는 1월 4일부터 31일까지고, 줄눈을 같이 하면 10만 원 할인이에요. 견적은 무료예요.', '')).toEqual([]);
    // An ordinary price list is not repeated line by line.
    expect(findMissingOffers([{ key: '1-1', printed: '욕실 전체 160만 원 / 현관 30만 원' }], '', '')).toEqual([]);
  });

  it('앞에서 한 말을 되풀이하거나 똑같이 끝나는 줄을 찾는다', () => {
    const echo = (...texts: readonly string[]): string[] => findEchoes(texts.map((text, k) => ({ key: `1-${k + 1}`, text })), '배수구 둘레가 젖어 있었음').map(({ key }) => key);
    expect(echo('이 길이 오래 기억에 남아요.', '바위가 커요. 하늘빛도 기억에 남아요.')).toEqual(['1-2']);
    expect(echo('아랫집 천장에 물이 샌다고 했어요.', '아랫집 천장에 물이 새서 바닥을 뜯었어요.')).toEqual(['1-2']);
    expect(echo('주차장이 좁았어요.', '계단이 많았어요.', '바닥이 넓었어요.')).toEqual([]);
    expect(echo('바닥 둘레가 젖어 있었음', '벽도 젖어 있었음')).toEqual([]);
  });

  it('업체 본인 글에서 업체 이름을 남 말하듯 쓰면 저희로 바꾼다', () => {
    const said = (text: string): string => sayWe(text, '한결타일(주)');
    expect(said('한결타일(주)은 바닥을 뜯었어요.')).toBe('저희는 바닥을 뜯었어요.');
    expect(said('연락을 받고 저희 한결타일(주)이 다녀왔어요.')).toBe('연락을 받고 저희가 다녀왔어요.');
    expect(said('저희 한결타일(주)입니다.')).toBe('저희 한결타일(주)입니다.');
    expect(sayWe('집은 넓어요.', '')).toBe('집은 넓어요.');
  });

  it('권하는 말로 닫는 마무리와, 되풀이되는 놀란 척을 찾는다', () => {
    expect(keys('한번 방문해 보세요.', '', false, 'end')).toBe(1);
    expect(keys('한번 방문해 보세요.', '', false, '1-1')).toBe(0);
    const acting = findPhotoTells([{ key: '1-1', text: '와, 넓더라고요.' }, { key: '1-2', text: '그냥 걸었어요.' }, { key: '2-1', text: '대박! 줄이 없었어요.' }], '', false);
    expect(acting.map(({ key }) => key)).toEqual(['2-1']);
  });
});

describe('찾은 줄만 다시 쓰기', () => {
  const lines = [{ key: 'intro', text: '거제에 갔어요.' }, { key: '1-1', text: '바다가 펼쳐진 모습이에요.' }, { key: '1-2', text: '주차는 3천원이었어요.' }];
  const input = (answer: unknown, extra: Partial<PhotoMendInput> = {}): PhotoMendInput => ({
    lines, facts: '주차 3천원. 바람이 많이 불었음', ending: '해요체', business: false,
    tells: findPhotoTells(lines, '', false), ask: vi.fn(async () => (typeof answer === 'string' ? answer : JSON.stringify(answer))), ...extra,
  });

  it('표시된 줄만 바꾸고, 표시하지 않은 줄에 온 답은 버린다', async () => {
    const mended = await mendPhotoLines(input({ lines: [{ id: '1-1', text: '바람이 많이 불어서 오래 못 서 있었어요.' }, { id: '1-2', text: '주차비가 비쌌어요.' }] }));
    expect([...mended]).toEqual([['1-1', '바람이 많이 불어서 오래 못 서 있었어요.']]);
  });

  it('아무도 말하지 않은 숫자, 갑자기 길어진 글, 같은 버릇이 남은 글은 받지 않는다', async () => {
    for (const text of ['20분 동안 서 있었어요.', `바람이 불었어요. ${'그래서 한참을 걸었어요. '.repeat(20)}`, '파도가 치는 장면이에요.', '네']) {
      expect((await mendPhotoLines(input({ lines: [{ id: '1-1', text }] }))).size, text.slice(0, 20)).toBe(0);
    }
  });

  it('빠진 것을 넣는 줄은 길어져도 받는다', async () => {
    const long = '주차는 3천원이고 '.repeat(30).trim();
    const answer = { lines: [{ id: '1-1', text: long }] };
    expect((await mendPhotoLines(input(answer))).size).toBe(0);
    expect((await mendPhotoLines(input(answer, { tells: [{ key: '1-1', why: '빠졌다', grow: true }] }))).get('1-1')).toBe(long);
  });

  it('적어 준 숫자는 쓸 수 있고, 빈 줄은 없앤다', async () => {
    const mended = await mendPhotoLines(input({ lines: [{ id: '<1-1>', text: '주차 3천원 내고\n\n바로 걸었어요.' }] }));
    expect(mended.get('1-1')).toBe('주차 3천원 내고\n바로 걸었어요.');
  });

  it('다른 줄에 이미 있는 이야기로 바꿔 오면 받지 않는다', async () => {
    const mended = await mendPhotoLines(input({ lines: [{ id: '1-1', text: '그날 주차는 3천원이었어요.' }] }, { lines: [...lines, { key: '2-1', text: '그날 주차는 3천원이었는데 자리가 없었어요.' }] }));
    expect(mended.size).toBe(0);
  });

  it('고칠 줄이 없으면 부르지 않는다', async () => {
    const none = input('', { tells: [] });
    expect((await mendPhotoLines(none)).size).toBe(0);
    expect(none.ask).not.toHaveBeenCalled();
  });

  it('부탁하는 글에는 전체 글과 표시, 까닭, 쓸 수 있는 사실이 다 들어간다', () => {
    const prompt = buildMendPrompt(input(''));
    expect(prompt).toContain('<1-1> ★고칠 줄');
    expect(prompt).toContain('<1-2>\n주차는 3천원이었어요.');
    expect(prompt).toContain('바람이 많이 불었음');
    expect(prompt).toContain('해요체');
  });
});
