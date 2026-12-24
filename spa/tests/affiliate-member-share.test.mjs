import test from 'node:test';
import assert from 'node:assert/strict';
import { clipboardIssuedLink, issuedLink, officialIssueUrl, publicProductUrl, shareContent, shareStorageKey } from '../src/lib/affiliateMemberShare.mjs';
import { affiliateCandidates } from '../src/lib/postPlanSiteModel.mjs';

test('글 설계실의 제휴 후보도 수집 계정 링크를 회원에게 넘기지 않는다', () => {
  const row = { name: '방한 마스크', url: 'https://toss.im/_m/collector' };
  assert.equal(affiliateCandidates('마스크', { sites: { toss: { items: [row] } } }, 1)[0].link, '');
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
  assert.equal(officialIssueUrl('toss', '12345678', '풍년압력밥솥'), 'https://sharelink.toss.im/links/best-ranking');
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
