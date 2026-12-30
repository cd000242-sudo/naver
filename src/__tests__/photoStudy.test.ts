import { describe, expect, it, vi } from 'vitest';
import { findBorrowed, findCaptions, findMissingNotes, findOpenQuestions } from '../imageNarrative/narrativeBuilder/photoNotes';
import { keepStrongest, photoStudyBlock, readQuestions, studyForPhotos } from '../imageNarrative/narrativeBuilder/photoStudy';
import { findOutsidePrices, findPhotoTells } from '../imageNarrative/narrativeBuilder/photoTells';

const FACTS = '- 상황·요청 내용: 뜯어보니 방수층이 갈라져 있었음. 총 3일 걸림\n- 사진 1 (손대기 전, 욕실 바닥): 줄눈이 까맣다';
const POST = '줄눈은 시멘트라 물을 먹는다. 겉만 닦으면 안쪽 곰팡이가 다시 올라온다. 저희 업체는 25만 원부터 시공해 드립니다. 상담은 010-1234-5678 로 주세요. '.repeat(6);
const SCREEN = { keyword: '욕실 줄눈 곰팡이', briefing: ['줄눈 곰팡이는 락스로 닦는다'], cited: [{ title: '줄눈이 까매지는 까닭', url: 'https://blog.naver.com/a/1' }], posts: [{ place: 'blog' as const, title: '다른 글', snippet: '', url: 'https://blog.naver.com/b/2' }], related: ['줄눈 셀프'] };
const ANSWER = JSON.stringify({ reader: '닦아도 다시 까매지는 사람', questions: [
  { question: '닦아도 왜 다시 까매지나요?', ours: '', common: ['겉만 닦으면 안쪽 곰팡이가 다시 올라온다.', '곰팡이는 벽 속 배관에서 온다.'] },
  { question: '며칠이나 못 쓰나요?', ours: '총 3일 걸림', common: ['저희 업체는 25만 원부터 시공해 드립니다.', '상담은 010-1234-5678 로 주세요.'] },
  { question: '우리 집도 갈아야 하나요?', ours: '무조건 갈아야 함', common: [] },
] });
const input = (ask: (prompt: string) => Promise<string>, word = '') => ({ facts: FACTS, businessInfo: { name: '한결타일', region: '부산, 울산' }, word, today: '2026년 12월 30일', ask });
const quiet = { readScreen: async () => SCREEN, readBody: async () => POST, log: () => undefined };

describe('시공 사진 글: 손님이 찾는 것', () => {
  it('말을 안 적으면 사진을 보고 정하고, 올라와 있는 글에서 물음과 답을 가져온다', async () => {
    const asked: string[] = [];
    const ask = async (prompt: string): Promise<string> => { asked.push(prompt); return prompt.includes('{"jobs": [""') ? '{"jobs": ["욕실 줄눈 곰팡이", "욕실 줄눈 시공"], "symptoms": ["줄눈 까매질 때"]}' : ANSWER; };
    const readBody = vi.fn(async () => POST);
    const readScreen = vi.fn(async () => SCREEN);
    const found = await studyForPhotos(input(ask), { ...quiet, readScreen, readBody });
    expect(readScreen.mock.calls).toEqual([['욕실 줄눈 곰팡이'], ['줄눈 까매질 때']]);
    expect(found?.word).toBe('욕실 줄눈 곰팡이');
    expect(readBody).toHaveBeenCalledWith('https://blog.naver.com/a/1');
    expect(readBody).not.toHaveBeenCalledWith('https://blog.naver.com/b/2');
    expect(asked[0]).toContain('줄눈이 까맣다');
    expect(asked[1]).toContain('방수층이 갈라져 있었음');
    expect(asked[1]).toContain('겉만 닦으면 안쪽 곰팡이가 다시 올라온다');
    const block = photoStudyBlock(found);
    expect(block).toContain('찾아본 답: 겉만 닦으면 안쪽 곰팡이가 다시 올라온다.');
    expect(block).toContain('우리 이야기: 총 3일 걸림');
    expect(block).toContain('우리가 한 일이 아니다');
    expect(block).toContain('이렇게 친다: "줄눈 까매질 때"');
    expect(photoStudyBlock(null)).toBe('');
  });

  it('올라와 있지 않은 답, 다른 업체의 값과 전화, 우리가 적지 않은 말은 넘기지 않는다', () => {
    const { questions } = readQuestions(ANSWER, POST, FACTS);
    expect(questions).toEqual([
      { question: '닦아도 왜 다시 까매지나요?', ours: '', common: ['겉만 닦으면 안쪽 곰팡이가 다시 올라온다.'] },
      { question: '며칠이나 못 쓰나요?', ours: '총 3일 걸림', common: [] },
    ]);
  });

  it('적어 준 말이 있으면 묻지 않고 쓰고, 검색 화면은 지역 이름을 빼고 읽는다', async () => {
    const readScreen = vi.fn(async () => ({ ...SCREEN, cited: undefined }));
    const readBody = vi.fn(async () => POST);
    const ask = vi.fn(async () => ANSWER);
    const found = await studyForPhotos(input(ask, ' 부산  욕실 줄눈 시공 '), { ...quiet, readScreen, readBody });
    expect(found?.word).toBe('부산 욕실 줄눈 시공');
    expect(readScreen).toHaveBeenCalledWith('욕실 줄눈 시공');
    expect(readBody.mock.calls).toEqual([['https://blog.naver.com/b/2']]);
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('찾아본 답은 셋까지만, 손님이 전화할 곳을 정하는 물음부터 남긴다', () => {
    const asked = (kind: string, ours: string, ...common: string[]) => ({ ...(kind ? { kind } : {}), question: `${kind}?`, ours, common });
    const kept = keepStrongest([
      asked('', '', '겨울이면 하루쯤 더 걸린다.'), asked('', '총 3일 걸림', '보통 이틀에서 나흘이다.'),
      asked('check', '', '계량기를 본다.', '수도를 잠갔는데 계량기가 돌면 배관이다.'), asked('quote', '', '어디까지 뜯는 값인지 묻는다.'), asked('less', '옆 타일이 들떠 있었음', '옆 타일이 단단하면 둘레만 뜯는다.'),
    ]);
    expect(kept.map(({ kind, common }) => [kind ?? '', common])).toEqual([
      ['', []], ['check', ['수도를 잠갔는데 계량기가 돌면 배관이다.']], ['quote', ['어디까지 뜯는 값인지 묻는다.']], ['less', ['옆 타일이 단단하면 둘레만 뜯는다.']],
    ]);
    const block = photoStudyBlock({ word: '욕실 방수공사', reader: '', questions: kept, related: [], material: '' });
    expect(block).toMatch(/\[부르기 전에 볼 것\][\s\S]*\[견적에서 볼 것\][\s\S]*\[덜 해도 되는 경우\]/u);
  });

  it('찾아보다 막히면 사진과 메모로만 쓴다', async () => {
    expect(await studyForPhotos(input(async () => { throw new Error('한도'); }), quiet)).toBeNull();
    expect(await studyForPhotos(input(async () => '모르겠어요'), quiet)).toBeNull();
    expect(await studyForPhotos(input(async () => ANSWER, '욕실 줄눈'), { ...quiet, readScreen: async () => null })).toBeNull();
  });

  it('우리가 적어 주지 않은 값은 찾아내고, 적어 준 값과 기관이 정한 값은 둔다', () => {
    const own = '- 상황: 거실 도배 400,000원\n[글자] 욕실 줄눈 35 / 단위 만 원';
    const line = (text: string) => findOutsidePrices([{ key: '1-1', text }], own).length;
    expect(line('보통 20만 원에서 60만 원쯤 들어요')).toBe(1);
    expect(line('거실은 40만 원이에요')).toBe(0);
    expect(line('욕실 줄눈은 35만원이에요')).toBe(0);
    expect(line('4만 5천 원을 더 받아요')).toBe(1);
    expect(line('국토교통부가 최대 120만 원까지 이자를 지원해요')).toBe(0);
    expect(line('원래 이런 색이에요')).toBe(0);
  });

  it('적어 준 경험이 글에 빠지면 그 일을 말하는 줄에 넣으라고 한다', () => {
    const notes = '뜯어보니 배수구 둘레 방수층이 갈라져있었음. 방수 두번 칠하고 하루 말림. 총 3일 걸림. 전화번호 크게 넣어 주세요';
    const lines = [{ key: 'intro', text: '아랫집에서 연락이 왔어요.' }, { key: '1-1', text: '바닥을 뜯어보니 배수구 둘레 방수층이 갈라져 있었어요.' }, { key: '1-2', text: '회색으로 칠한 것이 방수예요. 공사는 3일 걸렸어요.' }];
    expect(findMissingNotes(notes, lines)).toMatchObject([{ key: '1-2', grow: true, why: expect.stringContaining('방수 두번 칠하고 하루 말림') }]);
    expect(findMissingNotes(notes, [...lines, { key: '2-1', text: '방수는 두 번 칠하고 하루 말렸어요.' }])).toEqual([]);
    expect(findMissingNotes('', lines)).toEqual([]);
    // Written in letters it is still the same number.
    expect(findMissingNotes('총 2시간 걸림', [{ key: '1-1', text: '전체 작업에는 두 시간이 걸렸어요.' }])).toEqual([]);
    expect(findMissingNotes('총 3일 걸림', [{ key: '1-1', text: '사흘 걸렸어요.' }])).toEqual([]);
    expect(findMissingNotes('총 3일 걸림', [{ key: '1-1', text: '타일을 붙였어요.' }])).toHaveLength(1);
  });

  it('답이 있는데 답하지 않은 물음과, 사진 설명을 옮긴 줄을 찾는다', () => {
    const lines = [{ key: '1-1', text: '바닥 타일이 제거된 자리에는 파편이 흩어져 있었어요.' }, { key: '1-2', text: '방수는 두 번 칠했어요. 겉만 칠하면 물이 또 새거든요.' }];
    const question = { question: '배관이 문제인지 어떻게 아나요?', ours: '', common: ['집 안 수도를 모두 잠갔는데도 계량기가 돌면 배관에서 새는 것입니다'] };
    expect(findOpenQuestions([question], lines)).toMatchObject([{ grow: true, why: expect.stringContaining('계량기가 돌면') }]);
    expect(findOpenQuestions([question], [...lines, { key: '2-1', text: '수도를 다 잠갔는데 계량기가 돌면 배관이 새는 거예요.' }])).toEqual([]);
    const copied = { question: '며칠 걸리나요?', ours: '', common: ['겨울철에는 방수가 더디 말라 하루 정도 늘어날 수 있습니다.'] };
    expect(findBorrowed([copied], [{ key: '1-1', text: '저희는 하루 말렸어요. 겨울철에는 방수가 더디게 말라 하루 정도 늘어날 수도 있어요.' }, { key: '1-2', text: '겨울이면 하루쯤 더 잡으시면 돼요.' }]).map(({ key }) => key)).toEqual(['1-1']);
    const seen = new Map([['1-1', '바닥 타일이 제거된 자리에 파편이 흩어져 있고 왼쪽 위에 양동이가 놓여 있습니다.'], ['1-2', '바닥에 회색 도막이 칠해져 있습니다.']]);
    expect(findCaptions(lines, seen, '방수 두번 칠함').map(({ key }) => key)).toEqual(['1-1']);
  });

  it('손님도 보고 있는 것을 읽어 주는 줄을 찾는다', () => {
    const tells = (text: string) => findPhotoTells([{ key: '1-1', text }], '', true).length;
    expect(tells('작업을 마친 바닥에는 회색 타일과 흰색 줄눈이 보여요.')).toBe(1);
    expect(tells('사진에는 바닥과 벽 아랫부분에 칠한 회색 도막이 보입니다.')).toBe(1);
    expect(tells('물이 새던 자리를 먼저 말렸어요.')).toBe(0);
  });
});
