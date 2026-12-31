import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildPhotoPrompt, loadPhotoRules } from '../imageNarrative/narrativeBuilder/photoPrompt';
import type { ImageInferenceResult, InferenceMode, NarrativePlan } from '../imageNarrative/types';

const plan = (mode: InferenceMode, photos: ReadonlyArray<Partial<ImageInferenceResult>>): NarrativePlan => ({
  mode, needsUserReview: false, warnings: [],
  sections: [{ heading: '작업 사진', imageRefs: photos.map((_, k) => `p${k + 1}`), beats: photos.map(() => '비트') }],
  orderedResults: photos.map((extra, k) => ({
    imageId: `p${k + 1}`, provider: 'gemini' as const, latencyMs: 1,
    result: { scene_type: mode, location_hint: '', food_items: [], mood_keywords: ['고즈넉한'], description_ko: `설명 ${k + 1}`, confidence: 0.9, ...extra },
  })),
});
const SHOP = { name: '한결타일', phone: '010-1234-5678', region: '부산', serviceArea: 'regional' as const, extra: '욕실 타일' };
const JOB = plan('work', [{ work_stage: 'before', work_part: '욕실 바닥' }, { work_stage: 'during', work_part: '욕실 바닥' }, { work_stage: 'after', work_part: '욕실 바닥' }]);

describe('사진 글 부탁문', () => {
  it('개인 글: 묶음과 번호를 보여 주고, 사진 분위기 낱말은 넘기지 않는다', () => {
    const text = buildPhotoPrompt(plan('travel', [{}, {}, {}]), { context: { notes: '2번은 땅굴 입구' }, now: new Date(2026, 11, 30), random: () => 0 });
    expect(text).toContain('## 곳을 모르는 사진들');
    expect(text).toContain('사진 1, 2, 3번은 어디서 찍었는지 모른다');
    const known = buildPhotoPrompt(plan('travel', [{ location_hint: '매미성' }, {}, {}]));
    expect(known).toContain('## 묶음 1 (작업 사진)');
    expect(known).not.toContain('[소제목 나누기]');
    expect(text).toContain('- 사진 2: 설명 2');
    expect(text).toContain('2번은 땅굴 입구');
    expect(text).toContain('오늘: 2026년 12월 30일');
    expect(text).not.toContain('고즈넉한');
    expect(text).not.toContain('한결타일');
  });

  it('적어 준 재료가 없으면, 겪은 일을 짓지 말라고 한 번 더 말한다', () => {
    expect(buildPhotoPrompt(plan('food', [{}, {}, {}]))).toContain('적어 준 재료가 없다');
    expect(buildPhotoPrompt(plan('food', [{}, {}, {}]), { context: { place: '강릉' } })).not.toContain('적어 준 재료가 없다');
  });

  it('업체 글: 업체 정보와 작업 단계, 사진 속 글자를 넘기고, 자리는 쓰는 사람이 정하게 한다', () => {
    const text = buildPhotoPrompt(JOB, { businessInfo: SHOP });
    expect(text).toContain('한결타일');
    expect(text).toContain('010-1234-5678');
    expect(text).toContain('사진 1 (손대기 전, 욕실 바닥): 설명 1');
    expect(text).toContain('사진 3 (끝난 뒤, 욕실 바닥)');
    expect(text).toContain('어디에 놓을지는 네가 정한다');
    expect(buildPhotoPrompt(plan('promo', [{ visible_text: '연말 행사 / 20% 할인' }, {}, {}]))).toContain('[글자] 연말 행사 / 20% 할인');
  });

  it('업체 정보는 적힌 사실만 넘긴다: 키워드 글의 지시(문의 시 확인, 업체명 제목 1회)는 따라오지 않는다', () => {
    const text = buildPhotoPrompt(JOB, { businessInfo: { ...SHOP, serviceArea: 'nationwide', blogOwner: 'agency', promoAngle: '빠른 마감' }, context: { customerSaid: '물 샌다고 또 올라왔어요', customerAfter: '볼 낯이 생겼다' } });
    expect(text).not.toMatch(/문의 시 확인|제목 1회|골고루 분산|입력 안 됨/u);
    expect(text).toContain('글 시점: 대행 블로그');
    expect(text).toContain('제목과 해시태그에 지역 이름을 넣지 않는다');
    expect(text).toContain('이번 글에서 힘줄 것: 빠른 마감');
    expect(text).toMatch(/\[빠지면 안 되는 손님의 말\]\n- 도입 첫 줄에 따옴표로: 물 샌다고 또 올라왔어요\n- .*볼 낯이 생겼다/u);
    expect(buildPhotoPrompt(JOB, { businessInfo: { name: '바른치과', industry: '치과', phone: '02-123-4567' } })).toContain('체험담은 쓰지 않는다');
  });

  it('업체 정보가 비었으면 지어내지 말라고 하고, 개인 글에는 업체 정보를 넘기지 않는다', () => {
    expect(buildPhotoPrompt(JOB)).toContain('적어 준 것이 없다');
    expect(buildPhotoPrompt(plan('daily', [{}, {}, {}]), { businessInfo: SHOP })).not.toContain('한결타일');
  });

  it('고른 말끝이 마지막 조건으로 들어간다', () => {
    expect(buildPhotoPrompt(JOB, { sentenceEnding: 'da' })).toMatch(/다체|~다/u);
  });

  it('모든 종류에 지시문이 있고, 업체 글은 업체 규칙을 쓴다', async () => {
    for (const mode of ['travel', 'food', 'cafe', 'lodging', 'daily', 'review', 'auto'] as const) expect(await loadPhotoRules(mode), mode).toContain('[사진을 말로 옮기지 않는다]');
    const shop = await loadPhotoRules('work');
    expect(shop).not.toContain('[사진을 말로 옮기지 않는다]');
    expect(await loadPhotoRules('promo')).toBe(shop);
  });
});

describe('사진 글 한 편이 만들어지는 길', () => {
  const answers: string[] = [];
  const asked: string[] = [];
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv('GEMINI_API_KEY', 'test-key');
    answers.length = 0;
    asked.length = 0;
    vi.doMock('../gemini', () => ({
      getGeminiModel: () => ({
        modelName: 'gemini-test',
        model: { generateContent: async (request: { contents: Array<{ parts: Array<{ text: string }> }> }) => {
          asked.push(request.contents[0]?.parts[0]?.text ?? '');
          const next = answers.shift();
          if (next === undefined) throw new Error('no answer');
          return { response: { text: () => next } };
        } },
      }),
    }));
  });
  afterEach(() => { vi.doUnmock('../gemini'); vi.unstubAllEnvs(); });
  const draft = JSON.stringify({
    titleReason: '이유', title: '부산 욕실 타일, 물 새던 바닥을 걷어낸 날', introduction: '바닥에서 물이 샌다는 연락이었습니다.',
    sections: [
      { heading: '걷어내고 보니', paragraphs: [{ imageRef: '사진 1', text: '줄눈이 다 벌어져 있었습니다.' }, { imageRef: '사진 3', text: '꼼꼼하게 마감했습니다.' }] },
    ],
    conclusion: '이틀 말리고 끝냈습니다.', tags: ['부산타일'], seoKeyword: '부산 욕실 타일',
  });

  it('빠뜨린 사진을 제자리에 넣고, 홍보 문구와 함께 그 줄만 다시 쓰게 한다', async () => {
    answers.push(draft, JSON.stringify({ lines: [{ id: '1-2', text: '바닥을 걷어내고 말리던 중입니다.' }, { id: '1-3', text: '모서리까지 줄눈을 새로 넣었습니다.' }, { id: '1-1', text: '건드리면 안 되는 줄' }, { id: 'end', text: '바닥을 밟을 때 덜컥거리면 언제부터 그랬는지 전화로 말해 주세요.\n욕실 바닥 때문에 막막하시면 저희가 부산 어디든 달려갑니다. 아래로 편하게 문의 주세요.' }] }));
    answers.push(JSON.stringify({ add: [{ n: 1, text: '견적은 어디까지 뜯는 값인지 먼저 물어보세요.' }] }));
    const { buildPlacedNarrative } = await import('../imageNarrative/narrativeBuilder/builder');
    const { content, sections } = await buildPlacedNarrative(JOB, { businessInfo: SHOP, provider: 'gemini' });
    expect(asked).toHaveLength(3);
    expect(asked[2]).toContain('견적을 받을 때 어느 업체에나 물어볼 것');
    expect(asked[1]).toContain('★고칠 줄');
    // The repair goes out as it is, without the drafting loop around it.
    expect(asked[1]?.startsWith('아래는 사진과 함께 올라갈')).toBe(true);
    expect(sections[0]?.imageRefs).toEqual(['p1', 'p2', 'p3']);
    expect(content.headings[0]?.summary).toBe('줄눈이 다 벌어져 있었습니다.\n\n바닥을 걷어내고 말리던 중입니다.\n\n모서리까지 줄눈을 새로 넣었습니다. 견적은 어디까지 뜯는 값인지 먼저 물어보세요.');
    expect(content.headings[0]?.title).toBe(sections[0]?.heading);
    expect(content.bodyPlain).toContain('모서리까지 줄눈을 새로 넣었습니다.');
    expect(content.bodyPlain).not.toContain('꼼꼼하게');
    // The phone number is put back whatever the engine wrote.
    expect(content.conclusion).toMatch(/언제부터 그랬는지 전화로 말해 주세요\.\n.*부산 어디든 달려갑니다\. 아래로 편하게 문의 주세요\.\n.*010-1234-5678$/u);
  });

  it('다시 쓰기가 실패해도 이미 쓴 글은 그대로 나온다', async () => {
    answers.push(draft);
    const { buildPlacedNarrative } = await import('../imageNarrative/narrativeBuilder/builder');
    const { content } = await buildPlacedNarrative(JOB, { provider: 'gemini' });
    expect(content.headings[0]?.summary).toContain('꼼꼼하게 마감했습니다.');
    expect(content.headings[0]?.summary).toContain('설명 2');
  });
});
