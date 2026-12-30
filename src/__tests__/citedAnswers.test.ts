import { describe, expect, it, vi } from 'vitest';
import { buildDuel, duelNotes, readDuel } from '../content/citedAnswers/citedDuel';
import { needsMaterial, needsWithSource } from '../content/citedAnswers/citedNeeds';
import { buildCitedBlock, buildCitedPrompt, parseCitedPlan, readCitedPosts } from '../content/citedAnswers/citedStudy';
import { buildStudyBlock } from '../content/searchStudy/studyBlock';
import { studyBeforeWriting } from '../content/searchStudy/searchStudy';
import { parseSearchScreen } from '../crawler/searchScreen/parseSearchScreen';

const BEST = '월세 세액공제는 총급여 8천만 원 이하 무주택 세대주가 받을 수 있습니다.';
const BODY = `${BEST} 계약서와 이체 내역을 챙기면 됩니다. `.repeat(8);
const SCREEN = { keyword: '월세 세액공제 조건', briefing: ['총급여 8천만 원 이하면 받는다'], cited: [{ title: '월세 공제 정리', url: 'https://blog.naver.com/a/1' }, { title: '열리지 않는 글', url: 'https://blog.naver.com/b/2' }], posts: [], related: [] };
const CITED = JSON.stringify({ answers: [
  { question: '월세 세액공제는 누가 받나요?', best: BEST, missing: '전입신고 조건이 없다', found: '', full: false, search: '월세 세액공제 전입신고' },
  { question: '얼마나 돌려받나요?', best: '연 1천만 원까지 돌려준다는 없는 문장', missing: '셈한 보기가 없다', found: '공제율은 17%다', full: true, search: '' },
  { question: '부모님 집도 되나요?', best: '', missing: '답이 없다', found: '', full: false, search: '부모님 집 월세 공제' },
] });
const PLAN = JSON.stringify({ reader: '연말정산을 앞둔 사람', told: [], gaps: [], conflict: '' });
const DOC = { title: '전입신고', body: '전입신고를 한 주소와 계약서 주소가 같아야 월세 세액공제를 받을 수 있다. '.repeat(6) };
const study = (mode: string, readBody = vi.fn(async (url: string) => { if (url.includes('/b/')) throw new Error('막힘'); return BODY; })) => ({
  readBody,
  run: studyBeforeWriting({ keyword: '월세 세액공제 조건', mode, material: '공제율은 17%다', today: '2026년 12월 30일' }, {
    readScreen: async () => SCREEN, readBody, log: () => undefined,
    ask: async (prompt) => (prompt.includes('[뽑힌 글 1]') ? CITED : PLAN),
    search: async (query) => (query === '월세 세액공제 전입신고' ? [DOC] : []),
  }),
});

describe('메이트: AI 브리핑에 뽑힌 글을 읽고 더 낫게 답한다', () => {
  it('검색 화면에서 뽑힌 글의 제목과 주소를 읽고, 답 상자 속 광고는 답으로 치지 않는다', () => {
    const screen = parseSearchScreen('월세', [{
      text: 'AI 브리핑\n총급여 8천만 원 이하면 받을 수 있습니다.\n월세 환급 찾고 계신가요?\n세금 환급은 여기서',
      links: [
        ['https://blog.naver.com/abc/223', '세무 노트\n1.2만 인용\n네이버 블로그\n월세 공제 정리\n새 창 열림'],
        ['https://blog.naver.com/abc/223', '세무 노트\n월세 공제 정리\n새 창 열림'],
        ['https://ader.naver.com/v1/x', '세금 환급은 여기서'],
        ['https://search.naver.com/search.naver?query=a', ''],
      ],
    }]);
    expect(screen.cited).toEqual([{ title: '월세 공제 정리', url: 'https://blog.naver.com/abc/223' }]);
    expect(screen.briefing).toEqual(['총급여 8천만 원 이하면 받을 수 있습니다.']);
  });

  it('메이트일 때만 뽑힌 글을 읽고, 열리지 않는 글은 다시 묻지 않고 지나간다', async () => {
    const mate = study('mate');
    const { study: found, extraMaterial } = await mate.run;
    expect(mate.readBody).toHaveBeenCalledTimes(2);
    expect(found?.cited?.posts).toHaveLength(1);
    expect(found?.cited?.answers.map(({ answer }) => answer)).toEqual(['searched', 'material', 'open']);
    expect(extraMaterial).toContain('전입신고를 한 주소');
    expect(extraMaterial).not.toContain(BEST);
    const block = buildStudyBlock(found!, 'mate');
    expect(block).toContain(`지금 뽑힌 문장: "${BEST}"`);
    expect(block).toContain('전입신고 조건이 없다');
    expect(block).not.toContain('부모님 집도 되나요?');
    const seo = study('seo');
    expect((await seo.run).study?.cited).toBeUndefined();
    expect(seo.readBody).not.toHaveBeenCalled();
  });

  it('뽑힌 글에 없는 문장은 뽑힌 문장으로 치지 않는다', async () => {
    const posts = await readCitedPosts(SCREEN.cited.slice(0, 1), async () => BODY);
    expect(parseCitedPlan(CITED, posts).map(({ best }) => best)).toEqual([BEST, '', '']);
    expect(parseCitedPlan('모르겠다', posts)).toEqual([]);
    expect(buildCitedBlock(null)).toBe('');
    expect(buildCitedBlock({ posts, answers: [{ question: '가', best: '', missing: '', answer: 'open' }] })).toBe('');
  });

  it('이어서 치는 말을 물음의 첫 재료로 넘긴다', () => {
    const prompt = buildCitedPrompt({ keyword: '전기장판 전기요금', briefing: ['100W는 24kWh'], posts: [], material: '', today: '2026년 12월 30일', related: ['2인용 전기장판 전기요금', '150w 전기장판'] });
    expect(prompt).toContain('[이어서 치는 말]\n2인용 전기장판 전기요금, 150w 전기장판');
  });

  it('꼭 들어갈 것은 브리핑이나 자료, 아니면 뽑힌 글 둘 이상에 있는 것만 남긴다', () => {
    const post = (body: string) => ({ title: '글', body });
    const posts = [post('전기장판 싱글(1인용)은 80~130W, 더블은 150~250W입니다.'), post('200W 장판을 하루 8시간 켜면 한 달 48kWh를 씁니다.'), post('하루 8시간이면 200W는 48kWh예요.')];
    const others = { briefing: ['100W 제품을 하루 8시간, 30일 사용 시 24kWh'], material: '요금은 9,270원이 더해진다. 150W 제품을 30일 쓴 값이다. 임대차계약서 사본과 주민등록등본을 낸다.' };
    expect(needsWithSource(['100W는 하루 8시간 24kWh', '150W는 9270원', '200W는 48kWh', '1인용은 80~130W', '300W는 72kWh', '임대차계약서 사본', '고시원 확인서 원본', 7], posts, others))
      .toEqual(['100W는 하루 8시간 24kWh', '150W는 9270원', '200W는 48kWh', '임대차계약서 사본']);
    expect(needsWithSource('없음', posts, others)).toEqual([]);
    const added = needsMaterial([{ question: '얼마나 쓰나?', needs: ['150W는 9270원', '200W는 48kWh'] }], others.material);
    expect(added).toContain('"얼마나 쓰나?" — 200W는 48kWh');
    expect(added).not.toContain('9270원');
    expect(needsMaterial([{ question: '가', needs: [] }], '')).toBe('');
  });

  it('물음마다 꼭 들어갈 것을 적어 주고, 빈자리는 그 물음들 다음으로 미룬다', () => {
    const answers = [{ question: '얼마나 쓰나?', best: BEST, missing: '', answer: 'material' as const, needs: ['100W는 24kWh', '200W는 48kWh'], table: true }];
    const gaps = [{ question: '380kWh 쓰는 집은?', why: '', answer: 'material' as const }];
    const block = buildStudyBlock({ screen: null, reader: '', told: [], gaps, conflict: '', cited: { posts: [], answers } }, 'mate');
    expect(block).toContain('꼭 들어갈 것(나란히 놓고 볼 값): 100W는 24kWh / 200W는 48kWh');
    expect(block).toContain('모두 답한 다음에 들어가는');
    expect(buildStudyBlock({ screen: null, reader: '', told: [], gaps, conflict: '' }, 'seo')).toContain('제일 정성 들여 길게 쓰는 대목이 여기다');
  });

  it('이름을 가리고 섞어 놓고, 진 물음만 고칠 거리로 넘긴다', () => {
    const mine = '전입신고를 한 주소와 계약서 주소가 같고 총급여가 8천만 원 이하인 무주택 세대주라면 월세 세액공제를 받습니다.';
    const duel = buildDuel({ keyword: '월세 세액공제 조건', questions: ['누가 받나요?', '얼마나 받나요?', '언제 신청하나요?'], title: '우리 글', body: `## 누가 받나\n${mine}`, posts: [{ title: '뽑힌 글', body: BODY }] });
    expect(duel.prompt).not.toMatch(/우리 글이|점수|확률|순위/u);
    expect(duel.prompt).toContain('[글 2]');
    const other = duel.ours === 1 ? 2 : 1;
    const rounds = readDuel(`물음 1 | 글 ${duel.ours} | ${mine} | 조건이 다 보인다\n물음 2 | ${other} | "${BEST}" | 대상이 보인다\n물음 3 | 없음`, duel, mine);
    expect(rounds).toEqual([{ question: '누가 받나요?', won: true, sentence: mine, why: '조건이 다 보인다' }, { question: '얼마나 받나요?', won: false, sentence: BEST, why: '대상이 보인다' }]);
    expect(duelNotes(rounds)[0]).toMatch(/^붙듦: /u);
    expect(duelNotes(rounds)[1]).toMatch(/^진 물음: 얼마나 받나요\? \| .*대상이 보인다$/u);
  });
});
