// Web admin 회원 screen (admin/members.js, 2026-12-23): what a row shows, and that a member's own text is only text.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const members = createRequire(import.meta.url)('../../admin/members.js');
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const base = { userId: 'forgot01', kind: 'member', nickname: '깜빡이', phone: '010-3000-0001', phoneMasked: '', email: 'me@example.com', createdAt: '2026-12-20T01:00:00.000Z', lastLoginAt: '', licenses: [] };

test('a row shows id, kind, nickname, whole phone number, e-mail and the two buttons', () => {
    const html = members.listHtml([base], '');
    for (const part of ['forgot01', '코드 없는 회원', '깜빡이', '010-3000-0001', 'me@example.com', '가입 2026.12.20', '아이디 복사', '임시 비밀번호']) assert.ok(text(html).includes(part), part);
});

test('an account from before the numbers were kept shows the masked number and says why', () => {
    const html = text(members.listHtml([{ ...base, phone: '', phoneMasked: '010-****-0001', email: '' }], ''));
    assert.match(html, /010-\*\*\*\*-0001 .*가운데는 저장돼 있지 않아요/);
    assert.match(html, /이메일 없음/);
});

test('a buyer shows the licences and is warned that the program password changes too; the owner has no reset button', () => {
    const buyer = { ...base, userId: 'buyer01', kind: 'license', licenses: [{ platform: 'ALL', expiresAt: '2027-01-01T00:00:00.000Z' }, { platform: 'LEWORD', expiresAt: '' }] };
    assert.match(text(members.listHtml([buyer], '')), /구매자 .*올인원 ~2027\.01\.01 · LEWORD 영구/);
    assert.match(text(members.confirmHtml('license')), /전화번호가 맞는 분인지 먼저 확인.*프로그램 로그인 비밀번호도 같이/);
    assert.doesNotMatch(members.confirmHtml('member'), /프로그램/);
    assert.doesNotMatch(members.listHtml([{ ...base, kind: 'owner' }], ''), /ask-reset/);
});

test('member text is drawn as text, never as markup', () => {
    const evil = '"><img src=x onerror=alert(1)>';
    const html = members.listHtml([{ ...base, userId: evil, nickname: evil, email: evil, phone: evil }], '');
    assert.doesNotMatch(html, /<img/);
    assert.doesNotMatch(members.resultHtml('<b>x'), /<b>x/);
});

test('nobody found, and the message to send to the member', () => {
    assert.match(members.listHtml([], '0101'), /끝 네 자리로도/);
    assert.equal(members.guideText('forgot01', 'abcd2345').split('\n').slice(0, 2).join('|'), '아이디: forgot01|임시 비밀번호: abcd2345');
});
