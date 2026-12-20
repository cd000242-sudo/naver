import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom/server.js';
import { createLoader, fakeBrowser, restoreBrowser, FAKE_GAS_URL } from './helpers/load-ts.mjs';

const bytes = Buffer.from('%PDF-1.7\nexample\n%%EOF');
const file = { id: 'nf_' + 'ab'.repeat(16), name: '홈판 무료 입문편.PDF', size: bytes.length };
const unsafe = { ...file, url: 'https://bad.invalid/x', data: 'not for the feed' };
const raw = { id: 'nt_2', title: '교육 자료', board: 'news', body: '공지 본문', attachments: [unsafe] };
const model = () => createLoader()('../../src/lib/noticeFiles.mjs');

test('공개 메타데이터에는 다운로드 주소나 바이트를 남기지 않고 허용한 이름과 용량만 쓴다', () => {
    const { normalizeNoticeFiles: normalize } = model();
    assert.deepEqual(normalize([unsafe, file]), [file]);
    for (const name of ['../x.pdf', 'C:\\x.pdf', '.hidden.pdf', 'a\u202eexe.pdf', 'a\u0000b.txt', 'http://x/y.txt',
        'a.pdf.exe', 'a.svg', 'a*.<p>df', 'a'.repeat(117) + '.pdf']) {
        assert.deepEqual(normalize([{ ...file, name }]), [], name);
    }
    for (const input of [undefined, {}, 'abc', [null], [{ ...file, id: 'nf_bad' }], [{ ...file, size: -1 }],
        [{ ...file, size: 1.4 }], [{ ...file, size: 10485761 }]]) assert.deepEqual(normalize(input), []);
    const batch = Array.from({ length: 5 }, (_, i) => ({ ...file, id: 'nf_' + String(i).repeat(32) }));
    assert.deepEqual(normalize(batch), batch);
    assert.equal(normalize([...batch, file]).length, 0);
    assert.equal(normalize([...batch.slice(0, 1), { ...file, size: 10485760 }]).length, 0);
});

test('직접 GAS에 고정된 ID만 보내고 검증 후 원본 바이트로 Blob을 만든다', async t => {
    const { fetchNoticeFile } = createLoader()('../../src/lib/noticeDownload.ts');
    const calls = [];
    let reply = { ...file, data: bytes.toString('base64') };
    t.mock.method(globalThis, 'fetch', async (url, init) => {
        calls.push([String(url), init]);
        return Response.json(reply ? { success: true, file: reply } : { success: false, message: 'internal' });
    });
    const blob = await fetchNoticeFile(unsafe);
    assert.equal(blob.type, 'application/octet-stream');
    assert.deepEqual(Buffer.from(await blob.arrayBuffer()), bytes);
    assert.equal(calls[0][0], FAKE_GAS_URL + '?action=notice-file&id=' + file.id);
    assert.equal(calls[0][1].credentials, 'omit');
    await assert.rejects(fetchNoticeFile({ ...file, id: '../x' }));
    assert.equal(calls.length, 1);
    for (const invalid of [{ ...reply, id: 'nf_' + 'c'.repeat(32) }, { ...reply, name: 'x.pdf' }, { ...reply, size: 1 },
        { ...reply, data: 'bad-data' }, { ...reply, data: Buffer.alloc(file.size).toString('base64') }, null]) {
        reply = invalid;
        await assert.rejects(fetchNoticeFile(file), error => !error.message.includes('internal'));
    }
});

test('확장자와 시작 바이트를 대조하고 텍스트로 위장한 실행 파일을 거른다', () => {
    const { matchesNoticeFile } = model();
    for (const [ext, hex] of Object.entries({ pdf: '255044462d', jpg: 'ffd8ff', jpeg: 'ffd8ff', png: '89504e470d0a1a0a',
        webp: '524946460000000057454250', zip: '504b0506', hwpx: '504b0304', docx: '504b0304', xlsx: '504b0304',
        pptx: '504b0304', hwp: 'd0cf11e0a1b11ae1', txt: '616263', csv: 'fffe3100' })) {
        assert.ok(matchesNoticeFile('f.' + ext, Buffer.from(hex, 'hex')), ext);
        assert.equal(matchesNoticeFile('f.' + ext, Buffer.alloc(32)), false);
    }
    assert.equal(matchesNoticeFile('f.txt', Buffer.from('MZ\u0000file')), false);
    assert.equal(matchesNoticeFile('f.txt', Buffer.from('MZ binary')), false);
    assert.equal(matchesNoticeFile('f.txt', Buffer.from('<svg onload="x">')), false);
});

test('다운로드는 원래 이름으로 실행하고 임시 객체 URL을 해제한다', t => {
    const { saveNoticeFile } = createLoader()('../../src/lib/noticeDownload.ts');
    const source = new Blob([bytes]);
    const events = [];
    const link = { click() { events.push(['download', this.href, this.download]); }, remove() { events.push('remove'); } };
    const old = { document: globalThis.document, window: globalThis.window };
    let cleanup;
    t.mock.method(URL, 'createObjectURL', blob => { assert.equal(blob, source); return 'blob:local'; });
    t.mock.method(URL, 'revokeObjectURL', url => events.push(['revoke', url]));
    globalThis.document = { createElement: tag => { assert.equal(tag, 'a'); return link; }, body: { append: node => assert.equal(node, link) } };
    globalThis.window = { setTimeout: cb => { cleanup = cb; } };
    try {
        saveNoticeFile(file, source);
        assert.deepEqual(events, [['download', 'blob:local', file.name], 'remove']);
        cleanup();
        assert.deepEqual(events.at(-1), ['revoke', 'blob:local']);
    } finally {
        if (old.document) globalThis.document = old.document; else delete globalThis.document;
        if (old.window) globalThis.window = old.window; else delete globalThis.window;
    }
});

test('홈 공지 및 캐시에 검증된 메타데이터만 남고 예전 공지도 열린다', async () => {
    const old = globalThis.fetch;
    fakeBrowser();
    try {
        globalThis.fetch = async () => Response.json({ success: true, notices: [raw, { id: 'old', title: '이전 공지', body: '텍스트' }] });
        const { fetchHomeNotices } = createLoader()('../../src/lib/siteOps.ts');
        const items = await fetchHomeNotices();
        assert.deepEqual(items[0].attachments, [file]);
        assert.equal(items[1].body, '텍스트');
        assert.doesNotMatch(localStorage.getItem('leaderspro.homeNotices.cache.v2'), /not for the feed|bad\.invalid/);
    } finally { restoreBrowser(); globalThis.fetch = old; }
});

test('회원·비회원 공지 상세와 펼친 카드에서만 내려받고 일반 글은 표시하지 않는다', () => {
    const load = createLoader();
    const { normalizePost } = load('../../src/lib/communityData.ts');
    const { bodyFromReply } = load('../../src/lib/communityNoticeLead.mjs');
    const post = normalizePost(raw);
    const detail = bodyFromReply({ ok: true, post: raw });
    assert.deepEqual(post.attachments, [file]);
    assert.deepEqual(detail.attachments, [file]);
    const { NoticeLeadView } = load('../../src/components/community/NoticeLeadCard.tsx');
    const View = load('../../src/components/community/PostView.tsx').default;
    const props = { post, boards: load('../../src/lib/communityModel.mjs').boardList(null), boardId: 'notice', sort: 'latest', avatars: {} };
    const render = (component, overrides) => renderToStaticMarkup(createElement(StaticRouter, { location: '/community' },
        createElement(component, { ...props, ...overrides })));
    for (const html of [render(View), render(NoticeLeadView, { detail: null }), render(NoticeLeadView, { detail, post: normalizePost({ ...raw, attachments: undefined }) })]) {
        assert.ok(html.includes(file.name));
        assert.match(html, /다운로드/);
        assert.doesNotMatch(html, /bad\.invalid|not for the feed/);
    }
    const ordinary = normalizePost({ ...raw, id: 'news1' });
    assert.equal(ordinary.attachments, undefined);
    assert.doesNotMatch(render(View, { post: ordinary }), /다운로드/);
});
