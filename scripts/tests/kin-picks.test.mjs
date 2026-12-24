// 지식인 황금질문 선별(2026-12-24 사장님 "지식인 황금질문도 수정개선해줘"). 제목은 그 주에 실제로 모인 것이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cleanKinTitle, isWorthAnswering, kinGroup, pickKinQuestions, viewsPerDay } from '../../spa/src/lib/kinPicks.mjs';
import { readOwnWords } from '../kin-golden.mjs';

const NOW = Date.parse('2026-12-24T21:00:00+09:00');
const link = (id, board = 40309) => `https://kin.naver.com/qna/detail.naver?dirId=${board}&docId=${id}`;

test('사실로 답할 수 있는 질문은 남긴다', () => {
  for (const title of ['연말정산 환급액 미리보기, 놓쳤다면 어떻게 해야 하나요?', '임금체불 질문', '아이폰 카톡알림이 안떠요', '한도제한 푸는법',
    '4인가구 주거급여 신청', '컴활 환불 언제 될까요?', '위탁수하물 액체', '대성 쎌틱 DSR-225B 보일러 예약']) assert.equal(isWorthAnswering(title), true, title);
});

test('꿈 · 연애 · 중고 거래 · 배송 · 진학 · 위험한 물음은 뺀다', () => {
  for (const title of ['이빨 빠지는 꿈 해몽', '결혼사주봐주세요', '2027년에 해당하는 띠는 뭐예요?', '썸타는 사람이 있는데', '당근 편의점택배', '언제 배송 오나요?ㅠㅠ 내일은 받아야하는데',
    '컴퓨터 본체 모니터 판매하려합니다 시세좀 ....', '예원예대vs원광대vs백석예대 미대 어디가 낫....', '고체연료 먹어도돼나요?', '사후피임약 비급여 실손보험', '학폭기록있는데 대학왜붙죠?', '제발 도와주세요', '이거 사기인가요?',
    '바퀴벌레가 된 친구를 죽이면 살인죄']) assert.equal(isWorthAnswering(title), false, title);
});

test('낱말 속에 든 다른 낱말에 속지 않는다', () => {
  assert.equal(kinGroup('다음 고소득국가 1순위는 베트남 맞을까요?'), '');
  assert.equal(kinGroup('제3국에서 한국사람과 북한사람의 결혼'), '');
  assert.equal(kinGroup('뚜레쥬르 케이크 할인, 네이버페이로 정말 반....'), '살림 · 음식');
  assert.equal(kinGroup('컴활 환불 언제 될까요?'), '공부 · 자격');
});

test('제목은 울음과 인사말을 걷고, 잘린 제목은 잘렸다고 남긴다', () => {
  assert.equal(cleanKinTitle('아이폰 캘린더 구글계정 연동하는 법ㅠㅠ?'), '아이폰 캘린더 구글계정 연동하는 법?');
  assert.equal(cleanKinTitle('안녕하세요 구글페이먼트코리에 매달 14900원....'), '구글페이먼트코리에 매달 14900원…');
  assert.equal(cleanKinTitle('BMW 520d RPM 불안정..'), 'BMW 520d RPM 불안정');
});

test('하루 평균 조회는 올라온 날부터 센다', () => {
  assert.equal(viewsPerDay({ views: 200, askedAt: '2026.12.24' }, NOW), 200);
  assert.equal(viewsPerDay({ views: 387, askedAt: '2026.12.22' }, NOW), 135);
  assert.equal(viewsPerDay({ views: 300 }, NOW), 100);
});

test('세 갈래에 겹친 질문은 하나로 합치고 증가 속도를 살린다', () => {
  const row = { title: '연말정산 부양가족 자료제공 동의', link: link(1), views: 400, answers: 2, askedAt: '2026.12.24' };
  const rows = pickKinQuestions({ realtime: [row], hidden: [], rising: [{ ...row, askedAt: undefined, perHour: 40 }] }, NOW);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].askedAt, '2026.12.24');
  assert.equal(rows[0].perHour, 40);
});

test('같은 조회라면 답변이 적은 질문이 앞이고, 같은 게시판이 줄줄이 서지 않는다', () => {
  const q = (id, title, answers, board) => ({ title, link: link(id, board), views: 300, answers, askedAt: '2026.12.24' });
  const rows = pickKinQuestions({ realtime: [q(1, '개인회생 채권추심은 어떻게 되나요?', 9, 40106), q(2, '실업급여 구직활동 인정되나요?', 1, 60804)] }, NOW);
  assert.deepEqual(rows.map((row) => row.link), [link(2, 60804), link(1, 40106)]);
  const crowd = pickKinQuestions({ realtime: [1, 2, 3, 4].map((id) => q(id, `개인회생 채권추심 ${id}번째 질문이 있는데요?`, 3, 40106)).concat(q(9, '보일러 난방이 안 되는데 왜 그럴까요?', 6, 50104)) }, NOW);
  assert.equal(crowd.findIndex((row) => row.link === link(9, 50104)) < 3, true);
});

test('자료가 없거나 깨져도 빈 목록이다', () => {
  assert.deepEqual(pickKinQuestions(null, NOW), []);
  assert.deepEqual(pickKinQuestions({ realtime: [null, { title: '연말정산' }] }, NOW), []);
});

test('질문 페이지에서 온전한 제목과 질문 본문을 읽는다', () => {
  const html = '<meta property="og:title" content="한화저축은행 대출론 &quot;선납&quot;되나요?"/><meta property="og:description" content="원금 &amp; 이자를\n미리 내면"/>';
  assert.deepEqual(readOwnWords(html), { title: '한화저축은행 대출론 "선납"되나요?', body: '원금 & 이자를 미리 내면' });
  assert.deepEqual(readOwnWords('<html></html>'), { title: '', body: '' });
});

test('시드는 회차마다 한 묶음씩 옮겨 하루 안에 사전을 다 훑는다', () => {
  const source = readFileSync(new URL('../kin-golden.mjs', import.meta.url), 'utf8');
  assert.match(source, /Math\.floor\(Date\.now\(\) \/ 3_600_000\) \* SEEDS_PER_RUN\) % HIDDEN_SEEDS\.length/);
  const seeds = source.slice(source.indexOf('const HIDDEN_SEEDS'), source.indexOf('];', source.indexOf('const HIDDEN_SEEDS'))).match(/'[^']+'/g).length;
  const seen = new Set();
  for (let hour = 0; hour < 24; hour += 1) for (let i = 0; i < 36; i += 1) seen.add((hour * 36 + i) % seeds);
  assert.equal(seen.size, seeds);
});
