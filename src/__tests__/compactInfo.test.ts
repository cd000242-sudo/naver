import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { takeAngleNotes } from '../content/compactPrompt/compactAngleRules.js';
import { buildCompactPrompt } from '../content/compactPrompt/buildCompactPrompt.js';
import { buildCompactPromptFromSource, deskContextFromSource } from '../content/compactPrompt/compactSelect.js';
import { createGuardContext, rejectReason } from '../content/deskEdit/deskPatch.js';
import { buildDeskPrompt } from '../content/deskEdit/deskPrompt.js';
import type { SearchStudy } from '../content/searchStudy/studyTypes.js';

const now = new Date(2026, 11, 27);
const rawText = '김치냉장고 성에는 두께가 1cm 이상이면 전원을 끄고 녹입니다. 칸별 전원 끄기 기능이 있으면 그 칸만 끕니다.';
const study: SearchStudy = {
  screen: { keyword: '김치냉장고 성에', briefing: ['전원을 끄고 자연 해동합니다.'], posts: [{ place: 'blog', title: '김치냉장고 성에 제거 5단계 방법', snippet: '', url: 'https://blog.naver.com/a/1' }], related: ['김치냉장고 성에 원인'] },
  reader: '김장 김치를 넣어야 하는 사람', told: ['전원을 끄고 녹인다'],
  gaps: [{ question: '한 칸만 끌 수 있나', why: '다른 칸을 안 비워도 된다', answer: 'material' }, { question: '요금은 얼마나 느나', why: '', answer: 'open' }], conflict: '',
};
const write = (mode: 'seo' | 'mate' | 'business' | 'custom' | 'homefeed', extra = {}) => buildCompactPrompt({ mode, rawText, keyword: '김치냉장고 성에', now, ...extra });

describe('posts people search for', () => {
  it('get the info rules, one person and one order of sections, and none of the homefeed ones', () => {
    for (const mode of ['seo', 'mate'] as const) {
      const prompt = write(mode, { study });
      expect(prompt).toContain('누가 이 말을 검색해서 네 글을 열었다');
      expect(prompt).toContain('[이번 글의 짜임');
      expect(prompt).toContain('제목 후보 셋(하나에 하나씩)');
      expect(prompt).not.toContain('[각도 찾기');
      expect(prompt).not.toContain('[이번 글의 제목 꼴');
      expect(prompt).not.toContain('값을 말하는 결');
      expect(prompt.split('[원본 텍스트]')).toHaveLength(2);
    }
  });

  it('are told what the result page already says and which gap they have to fill', () => {
    const prompt = write('seo', { study });
    expect(prompt).toContain('맨 위 AI 브리핑이 하는 답:\n- 전원을 끄고 자연 해동합니다.');
    expect(prompt).toContain('- 김치냉장고 성에 제거 5단계 방법');
    expect(prompt).toContain('1. 한 칸만 끌 수 있나 — 다른 칸을 안 비워도 된다');
    expect(prompt).not.toContain('요금은 얼마나 느나');
    expect(write('seo')).not.toContain('[빈자리 — ');
  });

  it('ask for a table only while the checkbox is on', () => {
    expect(write('seo')).toContain('"summaryTable"');
    expect(write('seo', { summaryTable: false })).not.toContain('"summaryTable"');
    expect(write('homefeed')).not.toContain('"summaryTable"');
  });

  it('log the gaps the writer planned and keep them out of the article', () => {
    const { article, notes } = takeAngleNotes({ selectedTitle: '제목', gaps: [{ question: '한 칸만 끌 수 있나', answer: '칸별 전원 기능', where: '둘째' }, { question: '', answer: 'x' }] });
    expect(article).toEqual({ selectedTitle: '제목' });
    expect(notes).toEqual(['한 칸만 끌 수 있나 → 칸별 전원 기능']);
  });
});

describe('business posts', () => {
  const info = { name: '맑은물배관', phone: '032-123-4567', region: '부천', industry: '보일러 배관 청소', faq: '방 하나만 차가워요', blogOwner: 'owner' };
  const prompt = buildCompactPromptFromSource({ rawText, businessInfo: info }, 'business', { keyword: '부천 보일러 배관 청소' });

  it('carry the filled-in form as it is', () => {
    expect(prompt).toContain('032-123-4567');
    expect(prompt).toContain('방 하나만 차가워요');
    expect(prompt).toContain('운영자 시점');
  });

  // What prompts/business/base.prompt forbids for legal reasons has to survive the move.
  it.each(['최고', '1위', '최저가', '100%', '승소율', '환자 후기', '전후 비교', '시술비', '의료광고법', '다른 업체의 이름'])('keep the rule about %s', (word) => {
    expect(prompt).toContain(word);
  });
});

describe('business posts at the desk', () => {
  const info = { name: '맑은물배관', phone: '032-123-4567', hours: '평일 09:00~18:00', extra: '기사 2명이 같이 방문. 32평 기준 평균 2시간.' };
  const { material } = deskContextFromSource({ rawText, businessInfo: info }, 'business');
  const article = '전화: 032-123-4567\n영업시간: 평일 09:00~18:00\n기사 2명이 함께 갑니다.';

  it('are checked against the form the owner filled in, not only against what was collected', () => {
    expect(material).toContain('특징과 경력: 기사 2명이 같이 방문. 32평 기준 평균 2시간.');
    expect(material).toContain('김치냉장고 성에');
    expect(deskContextFromSource({ rawText, businessInfo: info }, 'seo').material).not.toContain('맑은물배관');
  });

  it('keep the place and the job in front when the desk rewrites the title', () => {
    const ctx = createGuardContext('business', material, article);
    const edit = { why: '제목' as const, find: '대구 수성구 범어동 필라테스, 허리가 아프면 1대1부터 하는 이유', proof: '' };
    expect(rejectReason({ ...edit, replace: '앉았다 일어설 때 아픈 허리, 대구 수성구 범어동 필라테스' }, ctx)).toMatch(/곳과 하는 일/);
    expect(rejectReason({ ...edit, replace: '대구 수성구 범어동 필라테스, 앉았다 일어설 때 허리가 아프면' }, ctx)).toBe('');
  });

  it('never lose the phone number', () => {
    const ctx = createGuardContext('business', material, article);
    const edit = { why: '사실' as const, find: article.split('\n').slice(0, 2).join('\n'), proof: '' };
    expect(rejectReason({ ...edit, replace: '' }, ctx)).toBe('연락처 줄을 뺌');
    expect(rejectReason({ ...edit, find: '기사 2명이 함께 갑니다.', replace: '' }, ctx)).toBe('');
  });
});

describe('business posts, how they end', () => {
  it('close on the contact lines, without laughs, a dealt ending or half-speech', () => {
    for (const keyword of ['부천 보일러 배관 청소', '인천 누수 탐지', '수원 입주 청소', '대전 간판 제작']) {
      const prompt = buildCompactPromptFromSource({ rawText, businessInfo: { name: '맑은물배관' } }, 'business', { keyword });
      const shape = prompt.slice(prompt.indexOf('[이번 글의 짜임 —'));
      expect(shape).not.toMatch(/\n맺는 법:|\n웃는 법:|말끝: .*반말/u);
      expect(prompt).toContain('이 줄들이 글의 맨 끝이다');
    }
    expect(write('seo')).toMatch(/\n맺는 법:/u);
  });
});

describe('the headings a person would write', () => {
  it('are not sent to the noun-phrase repair of the long instruction', () => {
    const generator = readFileSync(join(__dirname, '../contentGenerator.ts'), 'utf-8');
    const calls = generator.match(/await repairHeadingsBeforeFinalize\([^)]*\)/gu) ?? [];
    expect(calls).toHaveLength(4);
    expect(calls.every((call) => call.endsWith(', source, compactMode)'))).toBe(true);
    // Shopping headings are mended unless the person gave their own instruction (owner, 2027-01-02).
    expect(generator).toMatch(/if \(writtenByHand && \(source\.contentMode !== 'affiliate' \|\| String\(source\.customPrompt \|\| ''\)\.trim\(\)\)\) return;/u);
  });
});

describe('the custom mode', () => {
  it('puts the person\'s own instruction first and deals no cards against it', () => {
    const prompt = write('custom', { customPrompt: '소제목은 네 개. 60대 부모님이 읽으십니다.' });
    expect(prompt).toContain('사용자가 직접 쓴 지침이 이 글의 주인이다');
    expect(prompt.match(/60대 부모님이 읽으십니다/gu)?.length).toBeGreaterThanOrEqual(2);
    expect(prompt).not.toContain('[이번 글의 짜임 —');
    expect(write('custom')).toContain('[이번 글의 짜임 —');
  });
});

describe('homefeed posts', () => {
  it('see the titles that stand on the result page now, and get the open questions for the body only', () => {
    const prompt = write('homefeed', { study });
    expect(prompt).toContain('[남들이 이미 쓴 제목');
    expect(prompt).toContain('[보다가 궁금해질 것 — 글 안에서 풀어 준다]');
    expect(prompt).toContain('이 물음을 제목이나 소제목으로 옮기지 않는다');
    expect(prompt).not.toContain('아무도 제목으로 안 꺼낸');
    expect(write('homefeed', { study: { ...study, screen: { ...study.screen!, posts: [...study.screen!.posts, { ...study.screen!.posts[0], title: '백지영 올해 행사만 60개 뛰었다' }] } } })).toContain('- 백지영 올해 행사만 60개 뛰었다');
  });
});

describe('the desk for posts people search for', () => {
  it('looks for a missing exception and a wrong sum, keeps the full stops and does not rename the post', () => {
    const prompt = buildDeskPrompt({ mode: 'seo', article: '# 제목\n글', material: rawText, today: '2026년 12월 27일' });
    expect(prompt).toContain('안 되는 경우:');
    expect(prompt).toContain('셈: ');
    expect(prompt).not.toContain('줄 끝 마침표는 찍지 않는다');
    expect(prompt).not.toContain('[새 제목]');
    expect(buildDeskPrompt({ mode: 'business', article: '글', material: rawText, today: 'x' })).toContain('지어낸 약속:');
  });
});
