import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { clipboardIssuedLink, issuedLink, officialIssueUrl, publicProductUrl, shareContent, shareStorageKey, spaceIdFrom } from '../src/lib/affiliateMemberShare.mjs';
import { withoutGoods } from '../scripts/strip-affiliate-goods.mjs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('토스와 브랜드커넥트의 상품은 사이트에 싣지 않는다 — 누가 다시 올려도 빌드가 걷어 낸다', () => {
  const { sites } = JSON.parse(read('../public/data/affiliate-campaigns.json'));
  assert.deepEqual([sites.toss.items, sites.brandconnect.items], [[], []]);
  const built = withoutGoods({ collectedAt: 'x', sites: { toss: { label: '토스', items: [{ name: '상품' }], status: 'ready' }, kinds: { items: [{ needKeyword: '냄비' }] } } });
  assert.deepEqual(built, { collectedAt: 'x', sites: { toss: { label: '토스', items: [], collectedAt: null, status: 'stopped' }, kinds: { items: [{ needKeyword: '냄비' }] } } });
  assert.deepEqual(withoutGoods(null).sites, {});
  assert.match(read('../package.json'), /vite build && node scripts\/strip-affiliate-goods\.mjs dist\/data\/affiliate-campaigns\.json/);
  for (const screen of ['AffiliateTab', 'LaneWords', 'PostPlanTab', 'AnalyzeTab']) assert.doesNotMatch(read(`../src/components/leword/${screen}.tsx`), /affiliate-campaigns/);
});

test('only canonical product pages can be opened from snapshots or signed', () => {
  assert.equal(publicProductUrl('coupang', 'https://m.coupang.com/vm/products/12?reference=operator&itemId=34&vendorItemId=56'), 'https://www.coupang.com/vp/products/12?itemId=34&vendorItemId=56');
  assert.equal(publicProductUrl('brandconnect', 'https://smartstore.naver.com/store/products/123?tracking=operator'), 'https://smartstore.naver.com/store/products/123');
  for (const [lane, url] of [
    ['brandconnect', 'https://naver.me/owner'], ['toss', 'https://toss.im/_m/owner'],
    ['coupang', 'https://link.coupang.com/a/owner'], ['coupang', 'https://evil.coupang.com/vp/products/12'],
    ['coupang', 'https://www.coupang.com@not-the-shop.test/vp/products/12'],
  ]) assert.equal(publicProductUrl(lane, url), '');
});

test('link drafts accept only the selected platform’s issued URL shapes', () => {
  for (const [lane, url] of [['brandconnect', 'https://naver.me/abc'], ['brandconnect', 'https://brandconnect.naver.com/affiliates/abc?channelProductNo=7'], ['toss', 'https://toss.im/_m/xyz'], ['coupang', 'https://link.coupang.com/a/abc']]) {
    assert.equal(issuedLink(lane, url), url);
  }
  for (const url of ['https://toss.im/', 'https://toss.im.example/_m/abc', 'https://someone@toss.im/_m/abc', 'https://naver.me/test', 'http://toss.im/_m/x']) assert.equal(issuedLink('toss', url), '');
  assert.equal(officialIssueUrl('brandconnect', '../another'), 'https://brandconnect.naver.com/');
  assert.equal(issuedLink('toss', 'https://toss.im/_m/owner/?x=tracking'), issuedLink('toss', 'https://toss.im/_m/owner'));
});

test('stored referral is specific to member, platform and product even with duplicate titles', () => {
  const key = shareStorageKey('A', 'toss', { productId: '123', name: 'mask' });
  assert.notEqual(key, shareStorageKey('B', 'toss', { productId: '123' }));
  assert.notEqual(key, shareStorageKey('A', 'toss', { productId: '124', name: 'mask' }));
  assert.notEqual(key, shareStorageKey('A', 'brandconnect', { productId: '123' }));
  assert.notEqual(shareStorageKey('A', 'toss', { name: '마스크', brand: 'X' }), shareStorageKey('A', 'toss', { name: '마스크', brand: 'Y' }));
  assert.equal(shareStorageKey('', 'toss', { productId: '1' }), '');
  assert.equal(shareStorageKey('A', 'toss', {}), '');
});

test('all three official consoles work without API keys or a Naver space ID', () => {
  assert.equal(officialIssueUrl('coupang'), 'https://partners.coupang.com/');
  assert.equal(officialIssueUrl('toss'), 'https://sharelink.toss.im/links/best-ranking');
  assert.equal(officialIssueUrl('brandconnect'), 'https://brandconnect.naver.com/');
  assert.equal(officialIssueUrl('brandconnect', 'my-space'), 'https://brandconnect.naver.com/my-space/affiliate/products');
});

test('brand connect opens on the search word only inside the member’s own space', () => {
  assert.equal(officialIssueUrl('brandconnect', '12345678', ' 풍년 압력밥솥&x=1 '),
    'https://brandconnect.naver.com/12345678/affiliate/products/search?query=' + encodeURIComponent('풍년 압력밥솥&x=1') + '&tab=product');
  assert.equal(officialIssueUrl('brandconnect', '', '풍년압력밥솥'), 'https://brandconnect.naver.com/');
  assert.equal(officialIssueUrl('toss', '12345678', '풍년압력밥솥'), 'https://sharelink.toss.im/links/best-ranking', 'the place that issues links, not the shop itself');
});

test('coupang opens on the search word, with characters that would break the path taken out', () => {
  assert.equal(officialIssueUrl('coupang', '', ' 풍년압력밥솥 '), 'https://partners.coupang.com/#affiliate/ws/link/0/' + encodeURIComponent('풍년압력밥솥'));
  assert.equal(officialIssueUrl('coupang', '', '물티슈 1/2 100%'), 'https://partners.coupang.com/#affiliate/ws/link/0/' + encodeURIComponent('물티슈 1 2 100'));
});

test('the space number is read from the number itself or any address after login', () => {
  assert.equal(spaceIdFrom(' 123456789012345 '), '123456789012345');
  assert.equal(spaceIdFrom('https://brandconnect.naver.com/123456789012345/affiliate/products?x=1'), '123456789012345');
  assert.equal(spaceIdFrom('brandconnect.naver.com/123456789012345'), '123456789012345');
  for (const text of ['', '123', 'https://brandconnect.naver.com/', 'https://brandconnect.naver.com/affiliate/products', 'https://evil.test/brandconnect.naver.com/123456789012345', 'https://brandconnect.naver.com.evil.test/123456789012345']) assert.equal(spaceIdFrom(text), '');
});

test('every platform opens on the first press; the card copies the product name but searches the short word', () => {
  const links = read('../src/components/leword/now/IssueLinks.tsx');
  assert.match(links, /copy\(name\)/);
  assert.match(links, />제품명 복사</);
  assert.equal((links.match(/<a href=\{officialIssueUrl\('(?:coupang|brandconnect|toss)', [^)]*, keyword\)\} target="_blank"/g) || []).length, 3);
  assert.match(links, />토스 링크 발급 ↗</);
  for (const file of ['now/IssueLinks', 'LaneWords', 'MemberAffiliateShare']) {
    const text = read(`../src/components/leword/${file}.tsx`);
    assert.match(text, /「링크 발급」/, file);
    assert.doesNotMatch(text, /QR코드|toss\.shopping/, `${file}: Toss links are issued on a computer too`);
  }
  assert.match(read('../src/components/leword/now/NowCard.tsx'), /<IssueLinks key=\{row\.keyword\} name=\{product\?\.name \|\| row\.keyword\} keyword=\{row\.keyword\}/);
  assert.match(read('../src/components/leword/PostPlanTab.tsx'), /<IssueLinks /);
});

test('쿠팡과 토스의 상품명이 들어 있는 복사 문구에서 플랫폼별 링크 하나만 가져온다', () => {
  assert.equal(clipboardIssuedLink('coupang', '제품명\nhttps://link.coupang.com/a/abc'), 'https://link.coupang.com/a/abc');
  assert.equal(clipboardIssuedLink('toss', '토스쇼핑에서 확인해 보세요!\nhttps://toss.im/_m/abc'), 'https://toss.im/_m/abc');
  assert.equal(clipboardIssuedLink('toss', 'https://toss.im/_m/abc https://toss.im/_m/def'), '');
  assert.equal(clipboardIssuedLink('brandconnect', 'https://link.coupang.com/a/abc'), '');
});

test('copy combines current personal link and image, escapes markup, works without image', () => {
  const link = 'https://toss.im/_m/xyz', image = 'https://images.example/product.jpg';
  const packet = shareContent('제품 <X>', link, image);
  assert.deepEqual(packet.plain.split('\n'), ['제품 <X>', link, image]);
  assert.ok(packet.html.includes('<img') && !packet.html.includes('<X>'));
  assert.equal(shareContent('제품', link, 'javascript:alert(1)').plain, '제품\n' + link);
  assert.equal(shareContent('제품', '', image), null);
});
