import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const source = path => fs.readFileSync(new URL('../src/' + path, import.meta.url), 'utf8');
test('요금 옆 정보는 회원이 직접 확인 가능한 후기와 정책으로 연결한다', () => {
    const page = source('pages/PricingPage.tsx');
    assert.doesNotMatch(page, /2,847명|4\.9 \/ 5|현재 활성 사용자/);
    const info = page.slice(page.indexOf('className="st-trust"'), page.indexOf('lead={<FounderOffer'));
    for (const path of ['/reviews','/refund','/products']) assert.ok(info.includes('to="' + path + '"'));
});
test('LEWORD 상세 이용권 안내에서 이체와 카드 갱신을 구분한다', () => {
    const detail = source('pages/LewordDetailPage.tsx');
    assert.match(detail, /카드는 30일마다 자동결제/);
    assert.match(detail, /계좌이체는 수동 갱신/);
});

test('조회량 안내는 개인 제공처와 공용 한도를 구분한다', () => {
    const usage = source('components/leword/LewordShared.tsx');
    assert.match(usage, /내 API 키로 조회 · 제공처 한도 적용/);
    assert.doesNotMatch(usage, /횟수 제한 없음|라이선스 확인됨 · 무제한/);
});
