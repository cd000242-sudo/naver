import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../../payment-page/success.html', import.meta.url), 'utf8');
const source = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const token = 'ab'.repeat(32);
function page({ productId = 'leword-monthly', consent = 'paid-30d-v1', intent = token, result = { ok: true, code: 'TEST-ONLY', amount: 19900, product: 'LEWORD 월 구독', nextPaymentDate: '2026-11-02' }, cache = new Map(), networkError = false } = {}) {
  const nodes = new Map();
  function node(id) {
    if (!nodes.has(id)) {
      const classes = new Set(['hidden']);
      nodes.set(id, { id, textContent: '', style: {}, classList: { add: name => classes.add(name), remove: name => classes.delete(name), contains: name => classes.has(name) }, remove() {} });
    }
    return nodes.get(id);
  }
  const calls = [];
  let emailCalls = 0;
  const context = vm.createContext({
    URLSearchParams, encodeURIComponent, console, setTimeout, clearTimeout,
    window: { location: { search: '?' + new URLSearchParams({ customerKey: 'test-customer', authKey: 'test-auth', productId, ...(consent === null ? {} : { consent }), ...(intent === null ? {} : { intent }), amount: '19900', email: 'mock@example.test' }) } },
    sessionStorage: { getItem: key => cache.get(key), setItem: (key, value) => cache.set(key, value) },
    document: { title: '', getElementById: node, querySelector: node, createElement: () => ({ remove() {} }), addEventListener() {}, head: { appendChild(script) {
      calls.push(new URL(script.src));
      queueMicrotask(() => networkError ? script.onerror() : context.window[new URL(script.src).searchParams.get('callback')](result));
    } } },
  });
  vm.runInContext(source, context);
  context.autoSendEmail = () => { emailCalls++; };
  return { run: () => context.main(), calls, node, cache, emailCalls: () => emailCalls };
}

test('LEWORD monthly callback charges immediately via register-billing with canonical product', async () => {
  const p = page();
  await p.run();
  assert.equal(p.calls.length, 1);
  assert.equal(p.calls[0].searchParams.get('action'), 'register-billing');
  assert.equal(p.calls[0].searchParams.get('consent'), 'paid-30d-v1');
  assert.equal(p.calls[0].searchParams.get('intent'), token);
  assert.equal(p.calls[0].searchParams.get('amount'), '19900');
  assert.equal(p.calls[0].searchParams.get('product'), 'leword-monthly');
  assert.equal(p.node('code-section').classList.contains('hidden'), false);
  assert.match(p.node('success-headline').textContent, /LEWORD/);
  assert.match(p.node('subscription-notice').textContent, /19,900/);
  assert.match(p.node('subscription-notice').textContent, /30일/);
  assert.match(p.node('subscription-notice').textContent, /2026-11-02/);
  assert.doesNotMatch(p.node('success-subtitle').textContent + p.node('license-usage').textContent + p.node('license-code-label').textContent, /올인원|Better Life|Orbit/);
  assert.equal(p.node('trial-notice').classList.contains('hidden'), true);
  assert.equal(p.emailCalls(), 0, 'server handles receipt; browser does not automatically resend');
});

test('successful reload uses distinct subscription cache without extra payment or email calls', async () => {
  const cache = new Map([['lp_trial_' + token, JSON.stringify({ ok: true, code: 'OLD-TRIAL' })]]);
  const first = page({ cache });
  await first.run();
  assert.equal(first.calls.length, 1, 'trial cache must not bypass subscription charge');
  assert.ok(cache.has('lp_subscription_' + token));
  assert.doesNotMatch(JSON.stringify([...cache]), /test-auth/);
  const second = page({ cache });
  await second.run();
  assert.equal(second.calls.length, 0);
  assert.equal(second.node('license-code').textContent, 'TEST-ONLY');
  assert.match(second.node('subscription-notice').textContent, /2026-11-02/);
  assert.equal(second.emailCalls(), 0);
});

test('other products preserve trial flow and trial cache', async () => {
  const p = page({ productId: 'all-monthly', consent: 'trial-7d-30d-v1', result: { ok: true, code: 'TRIAL-ONLY', product: '올인원', trialEndDate: '2026-10-10' } });
  await p.run();
  assert.equal(p.calls[0].searchParams.get('action'), 'start-trial');
  assert.equal(p.calls[0].searchParams.get('consent'), 'trial-7d-30d-v1');
  assert.equal(p.calls[0].searchParams.get('intent'), token);
  assert.doesNotMatch(html, /새 올인원 라이선스 코드/);
  assert.match(html, /기존 코드.{0,30}30일 연장/);
  assert.equal(p.node('trial-notice').classList.contains('hidden'), false);
  assert.equal(p.node('trial-charge-date').textContent, '2026-10-10');
  assert.ok(p.cache.has('lp_trial_' + token));
});

test('only a server-issued intent in the expected format reaches registration', async () => {
  for (const intent of [null, '', token.slice(1), token.toUpperCase(), 'z'.repeat(64)]) {
    const p = page({ intent });
    await p.run();
    assert.equal(p.calls.length, 0);
    assert.equal(p.node('error-section').classList.contains('hidden'), false);
  }
});

test('resuming an expired unpaid trial registers a new paid code immediately, never another trial', async () => {
  for (const [id, name, amount] of [['all', '올인원', 55000], ['naver', 'Better Life Naver', 31900], ['orbit', 'Leadernam Orbit', 42900]]) {
    const input = {productId: id + '-monthly', consent: 'resume-30d-v1', cache: new Map(), result: {
      ok: true, code: 'NEW-PAID', product: name + ' 1개월 정기구독', amount, nextPaymentDate: '2027-01-20T01:14:00Z', emailSent: true,
    }};
    for (const run of [0, 1]) {
      const p = page(input);
      await p.run();
      assert.equal(p.calls.length, run ? 0 : 1);
      if (!run) {
        const params = p.calls[0].searchParams;
        assert.equal(params.get('action'), 'register-billing');
        assert.equal(params.get('consent'), 'resume-30d-v1');
        assert.equal(params.get('intent'), token);
        assert.equal(params.has('lookupToken') || params.has('licenseCode'), false);
      }
      assert.equal(p.node('license-code').textContent, 'NEW-PAID');
      assert.equal(p.node('trial-notice').classList.contains('hidden'), true);
      assert.ok(p.node('success-headline').textContent.includes(input.result.product));
      assert.match(p.node('success-subtitle').textContent, /즉시|지금부터/);
      assert.match(p.node('license-usage').textContent, /새 코드.*등록/);
      assert.ok(p.node('subscription-notice').textContent.includes(amount.toLocaleString('ko-KR')+'원'));
      assert.match(p.node('subscription-notice').textContent, /2027-01-20 10:14/);
      for (const key of ['success-subtitle','license-code-label','license-usage','subscription-notice']) {
        assert.doesNotMatch(p.node(key).textContent, /LEWORD|무료 체험 시작/);
      }
      assert.equal(p.emailCalls(), 0);
    }
  }
});

test('trial dates already in KST stay unchanged and the server receipt is never duplicated on refresh', async () => {
  for (const id of ['naver', 'orbit']) {
    const input = { productId: id + '-monthly', consent: 'trial-7d-30d-v1', cache: new Map(),
      result: { ok: true, code: 'TRIAL', product: id, amount: 31900, trialEndDate: '2026-11-02 00:17', emailSent: true } };
    for (let run = 0; run < 2; run++) {
      const p = page(input);
      await p.run();
      assert.equal(p.calls.length, run ? 0 : 1);
      assert.equal(p.emailCalls(), 0);
      assert.match(p.node('trial-charge-date').textContent, /2026-11-02 00:17.*한국 시간/);
      assert.equal(p.node('email-sent-notice').classList.contains('hidden'), false);
      for (const key of ['success-headline','success-subtitle','license-code-label','license-usage','email-sent-address']) {
        assert.doesNotMatch(p.node(key).textContent, /올인원|제품군/);
      }
    }
  }
});

test('a callback cannot invent consent or reuse consent for a different checkout mode', async () => {
  for (const [productId, consent] of [
    ['naver-monthly', null], ['leword-monthly', null],
    ['orbit-monthly', 'paid-30d-v1'], ['leword-monthly', 'trial-7d-30d-v1'],
    ['naver-yearly', 'trial-7d-30d-v1'], ['naver+orbit-monthly', 'trial-7d-30d-v1'],
    ['allinone-monthly', 'trial-7d-30d-v1'],
    ['leword-monthly', 'resume-30d-v1'], ['all-yearly', 'resume-30d-v1'],
  ]) {
    const p = page({ productId, consent });
    await p.run();
    assert.equal(p.calls.length, 0, productId);
    assert.equal(p.node('error-section').classList.contains('hidden'), false);
    assert.equal(p.cache.size, 0);
  }
});

for (const failure of [{ result: { ok: false, error: '결제 거절' } }, { networkError: true }, { result: { ok: true } }]) {
  test(`failed subscription never renders or caches success: ${JSON.stringify(failure)}`, async () => {
    const p = page(failure);
    await p.run();
    assert.equal(p.node('code-section').classList.contains('hidden'), true);
    assert.equal(p.node('error-section').classList.contains('hidden'), false);
    assert.equal(p.cache.has('lp_subscription_' + token), false);
    assert.equal(p.emailCalls(), 0);
  });
}

test('failed cached response cannot be reused as subscription success', async () => {
  const cache = new Map([['lp_subscription_' + token, JSON.stringify({ ok: false, code: 'NOT-SUCCESS' })]]);
  const p = page({ cache });
  await p.run();
  assert.equal(p.calls.length, 1);
  assert.equal(p.node('license-code').textContent, 'TEST-ONLY');
});

test('monthly notice does not invent a next charge date when server date is missing', async () => {
  const p = page({ result: { ok: true, code: 'TEST-ONLY', product: 'LEWORD 월 구독', nextPaymentDate: 'invalid' } });
  await p.run();
  assert.match(p.node('subscription-notice').textContent, /주문 조회에서 확인/);
  assert.doesNotMatch(p.node('subscription-notice').textContent, /Invalid Date/);
  assert.equal(p.node('email-sent-notice').classList.contains('hidden'), true);
});

test('server-confirmed receipt is displayed without requesting an extra email', async () => {
  const p = page({ result: { ok: true, code: 'TEST-ONLY', product: 'LEWORD 월 구독', amount: 24000, nextPaymentDate: '2026-11-01T16:04:00Z', emailSent: true } });
  await p.run();
  assert.match(p.node('subscription-notice').textContent, /2026-11-02 01:04.*한국 시간/);
  assert.match(p.node('subscription-notice').textContent, /24,000원/);
  assert.doesNotMatch(p.node('subscription-notice').textContent, /19,900/);
  assert.equal(p.node('email-sent-notice').classList.contains('hidden'), false);
  assert.equal(p.node('email-backup-section').classList.contains('hidden'), true);
  assert.match(p.node('email-sent-address').textContent, /LEWORD/);
  assert.equal(p.calls.length, 1);
  assert.equal(p.emailCalls(), 0);
});
