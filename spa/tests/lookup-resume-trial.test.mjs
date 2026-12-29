import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import React from 'react';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const token = 'verified-token';
const intent = 'dc'.repeat(32);
const mail = 'member@example.test';
const expired = { productId: 'store:all-monthly@ALL', productName: '올인원', amount: 55000, licenseCode: 'OLD-TRIAL',
    nextPaymentDate: '2026-12-13T06:00:00Z', status: 'expired', resumeEligible: true, lastPaymentAt: '', cancelledAt: '' };

function checkout(row, registration = { ok: true, intent }, lookupToken = token) {
    const slots = [], requests = [], intents = [];
    let index;
    const hooks = { useEffect() {}, useRef(value) { return slots[index++] ??= { current: value }; }, useState(initial) {
        const i = index++;
        if (!(i in slots)) slots[i] = initial;
        return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }];
    }};
    const window = { setTimeout, clearTimeout, location: { origin: 'https://example.test' },
        TossPayments: () => ({ payment: ({ customerKey }) => ({ requestBillingAuth: args => requests.push({customerKey, ...args}) }) }) };
    const document = { createElement: () => ({remove(){}}), head: { appendChild(script) {
        const params = new URL(script.src).searchParams;
        const action = params.get('action');
        if (action === 'billing-intent') intents.push(params);
        const result = { 'lookup-email-request-code': {ok:true}, 'lookup-email-verify': {ok:true, lookupToken},
            'lookup-subscriptions-by-email': {ok:true, subscriptions:[row]}, 'lookup-by-email': {ok:true, orders:[]}, 'billing-intent': registration }[action];
        assert.ok(result, action);
        window[params.get('callback')](result);
    }}};
    function load(file) {
        const source = readFileSync(new URL('../src/'+file, import.meta.url), 'utf8');
        const code = ts.transpileModule(source, {compilerOptions:{ target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS }}).outputText;
        const exports = {};
        new Function('exports','require','window','document',code)(exports, name => {
            if (name === 'react') return hooks;
            if (name === 'react/jsx-runtime') return require(name);
            if (name.endsWith('/billingAuth')) return load('lib/billingAuth.ts');
            if (name.endsWith('/siteOps')) return { GAS_URL:'https://example.test/exec' };
            if (name.endsWith('/founderOffer')) return load('lib/founderOffer.ts');
            if (name.endsWith('/tokens')) return { light:{}, lightRadius:{}, motion:{}, type:{} };
            if (name.includes('/components/')) return { default: () => null };
            throw new Error('Unexpected dependency: ' + name);
        },window,document);
        return exports;
    }
    const Lookup = load('pages/LookupPage.tsx').default;
    function draw() {
        index = 0;
        const controls = {};
        function visit(element) {
            if (typeof element === 'number' || typeof element === 'string') return String(element);
            if (!element?.props) return '';
            const props = element.props;
            const text = React.Children.toArray(props.children).map(visit).join('');
            if (props.id) controls[props.id] = props;
            if (element.type === 'button') controls[text.includes('즉시') ? 'pay' : text] = props;
            if (props.type === 'checkbox') controls.checkbox = props;
            return text;
        }
        controls.text = visit(Lookup());
        return controls;
    }
    async function verify() {
        draw()['lookup-email'].onChange({target:{value:mail}});
        await draw()['인증번호 받기'].onClick();
        draw()['lookup-auth-code'].onChange({target:{value:'123456'}});
        await draw()['확인하고 조회'].onClick();
        return draw();
    }
    return { draw, verify, requests, intents };
}

test('only a verified, server-approved expired unpaid store trial may resume', async () => {
    for (const patch of [{status:'active'}, {status:'cancelled'}, {resumeEligible:false}, {resumeEligible:undefined},
        {lastPaymentAt:'2026-12-13'}, {cancelledAt:'2026-12-13'}, {licenseCode:''}, {amount:0},
        {productId:'store:all-monthly@NAVER'}, {productId:'store:leword-monthly@LEWORD'}, {productId:'store:all-yearly@ALL'}]) {
        const page = checkout({...expired,...patch});
        assert.equal((await page.verify()).checkbox, undefined, JSON.stringify(patch));
    }
    const unauthenticated = checkout(expired, undefined, '');
    assert.equal((await unauthenticated.verify()).pay, undefined);
});

test('verified trial restart charges the agreed price immediately with a fresh card and private intent', async () => {
    for (const [sku,platform,amount] of [['all','ALL',55000],['naver','NAVER',31900],['orbit','LEADERNAM',42900]]) {
        const page = checkout({...expired, productId:'store:'+sku+'-monthly@'+platform, amount});
        const first = await page.verify();
        assert.match(first.text, /무료 체험 없이/);
        assert.match(first.text, /30일마다.*자동결제/);
        assert.ok(first.text.includes(amount.toLocaleString('ko-KR')+'원'));
        assert.equal(first.checkbox.checked, false);
        assert.equal(first.pay.disabled, true);
        await first.pay.onClick();
        assert.equal(page.intents.length, 0);
        first.checkbox.onChange({target:{checked:true}});
        const selected = page.draw();
        assert.equal(selected.pay.disabled, false);
        await Promise.all([selected.pay.onClick(), selected.pay.onClick()]);
        assert.equal(page.intents.length, 1);
        assert.equal(page.requests.length, 1);
        const params = page.intents[0];
        const auth = page.requests[0];
        assert.match(auth.customerKey, /^LP[A-Za-z0-9_-]{8,38}$/);
        for (const [key, value] of Object.entries({consent:'resume-30d-v1', product:sku+'-monthly', email:mail, amount:String(amount),
                customerKey:auth.customerKey, lookupToken:token, licenseCode:expired.licenseCode})) assert.equal(params.get(key),value,key);
        const url = new URL(auth.successUrl);
        assert.equal(url.searchParams.get('intent'), intent);
        assert.equal(url.searchParams.get('productId'), sku+'-monthly');
        assert.equal(url.searchParams.get('consent'), 'resume-30d-v1');
        assert.doesNotMatch(auth.successUrl, /lookupToken|licenseCode|verified-token|OLD-TRIAL/);
    }
});

test('editing the verified email invalidates the offer and a rejected intent never opens a card window', async () => {
    const page = checkout(expired, {ok:false});
    const first = await page.verify();
    first.checkbox.onChange({target:{checked:true}});
    await page.draw().pay.onClick();
    assert.equal(page.requests.length, 0);
    page.draw()['lookup-email'].onChange({target:{value:'another@example.test'}});
    assert.equal(page.draw().checkbox, undefined);
});

test('100명 한정: a member who already paid the first payment comes back for the monthly price only', async () => {
    const row = {...expired, productId: 'store:all100-monthly@ALL', productName: '올인원 100명 한정 정기구독', amount: 20000, resumeEligible: false, founderBack: true, lastPaymentAt: '2026-12-29', cancelledAt: '2027-01-02'};
    for (const patch of [{founderBack: false}, {founderBack: undefined}, {amount: 250000}, {licenseCode: ''}, {productId: 'store:all-monthly@ALL'}]) {
        const refused = checkout({...row, ...patch});
        assert.equal((await refused.verify()).checkbox, undefined, JSON.stringify(patch));
    }
    const page = checkout(row);
    const first = await page.verify();
    assert.match(first.text, /월 구독료만 내고 이어서/);
    assert.match(first.text, /20,000원/);
    assert.doesNotMatch(first.text, /250,000|무료 체험/);
    first.checkbox.onChange({target: {checked: true}});
    await page.draw().pay.onClick();
    assert.equal(page.requests.length, 1);
    for (const [key, value] of Object.entries({consent: 'founder-back-20000-v1', product: 'all100-monthly', amount: '20000', lookupToken: token, licenseCode: row.licenseCode})) assert.equal(page.intents[0].get(key), value, key);
});
