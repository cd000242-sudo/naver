import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { industries } from '../lib/needs-seeds.mjs';

const compact = s => s.replace(/\s+/g, '');
const accepts = ({ match, exclude }, title) => match.test(compact(title)) && !exclude.test(compact(title));

test('industry sources cover the shop directory exactly once', () => {
  const directory = readFileSync(new URL('../../spa/src/lib/needsDirectory.ts', import.meta.url), 'utf8');
  const expected = [...directory.matchAll(/^\s+(\w+): info\('/gm)].map(m => m[1]);
  assert.ok(expected.length >= 32);
  assert.deepEqual(industries.map(i => i.id).sort(), expected.sort());
});

test('each rotating query is short, distinct and accepted by its own stateless filter', () => {
  const seeds = industries.flatMap(({ seeds }) => seeds.map(compact));
  assert.equal(new Set(seeds).size, seeds.length);
  for (const entry of industries) {
    assert.ok(entry.seeds.length >= 6 && entry.seeds.length <= 9);
    assert.equal(entry.match.flags, 'i');
    assert.equal(entry.exclude.flags, 'i');
    for (const seed of entry.seeds) {
      assert.match(seed, /^[가-힣A-Za-z0-9]+(?: [가-힣A-Za-z0-9]+)*$/);
      assert.ok(seed.length <= 22 && accepts(entry, seed), entry.id + ' / ' + seed);
    }
    for (const question of [entry.context, entry.ask]) assert.match(question, /^.{12,}\?$/);
    assert.ok(entry.proof.length > 10);
  }
  for (const key of ['context', 'ask', 'proof']) assert.equal(new Set(industries.map(i => i[key])).size, industries.length);
});

test('IT buying decisions stay separate and common ambiguous titles are rejected', () => {
  const cases = {
    software: '프로그램 라이선스 PC를 교체해도 되나요',
    development: '쇼핑몰 홈페이지 제작 견적이 궁금합니다',
    blogtool: '블로그 키워드 분석 프로그램 추천해주세요',
    automation: '엑셀 자동화 작업 외주 얼마일까요',
  };
  for (const [id, title] of Object.entries(cases)) {
    assert.deepEqual(industries.filter(i => Object.hasOwn(cases, i.id) && accepts(i, title)).map(i => i.id), [id]);
  }
  const bad = { cafe: '네이버 카페 회원 탈퇴', hair: '강아지 미용실 예약', photo: '증명사진 찍는 앱 추천', moving: '이사 선임 절차', dental: '치과위생사 취업', academy: '학원 강사 채용', car: '자동차 보험 가입' };
  for (const [id, title] of Object.entries(bad)) assert.equal(accepts(industries.find(i => i.id === id), title), false, id);
});
