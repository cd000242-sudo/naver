// 2026-10-20 보안 점검 — 이메일만 넣으면 남의 주문 · 라이선스 코드가 보이고, 그 코드로 구독 해지까지 됐다.
// 주문조회는 그 메일함으로 간 인증번호를 거쳐야 하고, 코드 메일은 주문번호(또는 코드+주문 이메일)로만 보낸다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('구독 조회와 해지 확인창은 한국 시간으로 같은 결제 시각을 표시한다', () => {
  const page = read('../src/pages/LookupPage.tsx');
  const block = page.slice(page.indexOf('function subscriptionTime('), page.indexOf('function callGAS('));
  const js = ts.transpileModule(block, { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText;
  const format = new Function(js + '\nreturn subscriptionTime;')();
  for (const input of ['2026-11-01T15:07:00.000Z', '2026-11-02T00:07:00+09:00', '2026-11-02 00:07']) {
    assert.equal(format(input), '2026-11-02 00:07 (한국 시간)');
  }
  assert.equal(format('2026-11-02'), '2026-11-02');
  assert.equal(format('bad'), '');
  assert.equal(format(''), '');
  assert.equal((page.match(/subscriptionTime\(sub.nextPaymentDate\)/g) || []).length, 2);
  assert.doesNotMatch(page, /해지됨 \(\$\{nextDate\}까지 사용 가능\)/);
});

test('주문조회 이메일 탭은 인증번호를 받고 확인한 뒤 조회 토큰으로만 조회한다', () => {
  const page = read('../src/pages/LookupPage.tsx');
  assert.match(page, /callGAS\('lookup-email-request-code'/);
  assert.match(page, /callGAS\('lookup-email-verify'/);
  assert.match(page, /callGAS\('lookup-by-email', \{ email: e, lookupToken: verified\.lookupToken \}\)/);
  assert.match(page, /callGAS\('lookup-subscriptions-by-email', \{ email: e, lookupToken: verified\.lookupToken \}\)/);
  assert.doesNotMatch(page, /callGAS\('lookup-by-email', \{ email: e \}\)/);
});

test('결제 완료 화면의 코드 메일 요청은 주문번호를 함께 보낸다', () => {
  const success = read('../../payment-page/success.html');
  const calls = success.match(/action=send-code-email` \+\s*`&orderId=/g) || [];
  assert.equal(calls.length, 2);
});

test('옛 주문조회 페이지는 인증 단계를 아는 새 화면으로 넘긴다', () => {
  assert.match(read('../../payment-page/lookup.html'), /location\.replace\('\/lookup\/'/);
});

test('공개 관리자 화면에 관리자 아이디 · 비밀번호 해시를 두지 않는다', () => {
  assert.doesNotMatch(read('../../admin/index.html'), /ADMIN_(ID|PW)_HASH/);
});
