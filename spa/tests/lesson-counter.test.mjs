import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createLessonCounter} from '../src/lib/lessonCounter.mjs';

test('재생 신호가 오기 전에는 위치만 기록하고 위치는 영상 길이 안에서 내림한다', () => {
  const counter = createLessonCounter(60);
  assert.deepEqual(counter.snapshot(), {position: 0, watched: 0, played: false});
  counter.sample(-1, false, 0);
  assert.equal(counter.snapshot().position, 0);
  counter.sample(70, false, 500);
  assert.deepEqual(counter.snapshot(), {position: 60, watched: 0, played: false});
  counter.sample(10.95, true, 1000);
  assert.deepEqual(counter.snapshot(), {position: 10, watched: 0, played: true});
});

test('일시정지와 종료 직전 구간을 포함하고 멈춘 시간은 제외한다', () => {
  const counter = createLessonCounter(10);
  counter.sample(0, true, 0);
  counter.sample(0.55, true, 500);
  counter.sample(1.25, false, 1200);
  assert.equal(counter.snapshot().watched, 1);
  counter.sample(2, false, 2000);
  counter.sample(3, true, 3000);
  counter.sample(3.5, false, 3500);
  assert.equal(counter.snapshot().watched, 1);
  counter.sample(9.5, true, 5000);
  counter.sample(10.1, false, 5500);
  assert.deepEqual(counter.snapshot(), {position: 10, watched: 2, played: true});
});

test('앞으로 건너뛰거나 바로 끝으로 가도 이동 거리는 시청 시간에 더하지 않는다', () => {
  const counter = createLessonCounter(60);
  counter.sample(0, true, 0);
  counter.sample(60, false, 500);
  assert.deepEqual(counter.snapshot(), {position: 0, watched: 0, played: true});
  counter.sample(0, true, 1000);
  counter.sample(4, true, 1500);
  counter.sample(5, true, 2500);
  counter.sample(5, true, 3000);
  counter.sample(30, true, 28000);
  counter.sample(31, true, 29000);
  assert.equal(counter.snapshot().watched, 2);
});

test('되감기와 부분 반복은 중복을 제거하고 두 구간 사이를 재생하면 합친다', () => {
  const counter = createLessonCounter(20);
  const positions = [2, 3, 4, 8, 9, 10, 2, 3, 4, 5, 6, 7, 8, 9];
  positions.forEach((position, i) => counter.sample(position, true, i * 1000));
  assert.deepEqual(counter.snapshot(), {position: 9, watched: 8, played: true});
});

test('0.25배에서 2배까지 속도가 달라지고 플레이어 시간에 오차가 있어도 영상 기준으로 센다', () => {
  const counter = createLessonCounter(10);
  counter.sample(0, true, 0, 0.25);
  for (let i = 1; i <= 8; i++) counter.sample(i / 8, true, 500 * i, 0.25);
  assert.equal(counter.snapshot().watched, 1);
  counter.sample(2.3, true, 4500, 2);
  counter.sample(3, true, 5000, 2);
  counter.sample(4, false, 5500);
  assert.equal(counter.snapshot().watched, 4);
});

test('화면을 벗어날 때 기록은 유지하고 복귀 전후를 하나의 재생 구간으로 잇지 않는다', () => {
  const counter = createLessonCounter(5);
  counter.sample(0, true, 0);
  counter.sample(1, true, 1000);
  counter.suspend();
  assert.deepEqual(counter.snapshot(), {position: 1, watched: 1, played: true});
  counter.sample(2, true, 2000);
  counter.sample(3, true, 3000);
  assert.equal(counter.snapshot().watched, 2);
  assert.deepEqual(createLessonCounter(5).snapshot(), {position: 0, watched: 0, played: false});
});

test('잘못된 위치나 시각, 비정상 배속은 시청 시간을 부풀리지 않는다', () => {
  const counter = createLessonCounter(15);
  counter.sample(1, true, 0);
  counter.sample(NaN, true, 500);
  counter.sample(3, true, Infinity);
  assert.deepEqual(counter.snapshot(), {position: 1, watched: 0, played: true});
  counter.sample(4, true, 1000, 100);
  counter.sample(12, true, 1500, 100);
  counter.sample(13, true, 1500);
  counter.sample(14, true, 1400);
  assert.equal(counter.snapshot().watched, 0);
});

test('같은 위치가 한 번 더 보고된 뒤 재생 시각이 따라잡아도 구간을 유지한다', () => {
  const counter = createLessonCounter(4);
  counter.sample(0, true, 0);
  counter.sample(0, true, 500);
  counter.sample(1, true, 1000);
  counter.sample(1, true, 1500);
  counter.sample(2, false, 2000);
  assert.deepEqual(counter.snapshot(), {position: 2, watched: 2, played: true});
});

test('길이와 재생 속도가 유효하지 않아도 유한한 값을 반환한다', () => {
  const counter = createLessonCounter(NaN);
  counter.sample(100, false, 10, NaN);
  assert.deepEqual(counter.snapshot(), {position: 0, watched: 0, played: false});
});
