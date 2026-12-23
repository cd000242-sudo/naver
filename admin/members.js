(function attachAdminMembers(root, factory) {
    const api = factory(root.AdminShellTools || (typeof require === 'function' ? require('./shell-tools.js') : null),
        root.AdminListViews || (typeof require === 'function' ? require('./list-views.js') : null));
    if (typeof module === 'object' && module.exports) module.exports = api;
    root.AdminMembers = api;
    if (typeof document !== 'undefined') api.mount(document);
})(typeof globalThis !== 'undefined' ? globalThis : window, function createAdminMembers(shellTools, views) {
    'use strict';
    // 회원 screen (2026-12-23): find a site account by phone, id, nickname or e-mail and give it a temporary password.
    // The page-level fetch wrapper in index.html adds the admin session token, so nothing here touches a credential of
    // the operator. A temporary password lives in one row of this page only: it is never stored or logged.

    const esc = shellTools.escapeHtml;
    const KIND = Object.freeze({ member: '코드 없는 회원', license: '구매자', owner: '운영자' });
    const FILTERS = Object.freeze([['', '전체', 'all'], ['member', '코드 없는 회원', 'member'], ['license', '구매자', 'license']]);
    const SOCIAL = Object.freeze({ kakao: '카카오', naver: '네이버', google: '구글' });
    const PAGE_SIZE = 20;

    // ----- pure markup -----
    const when = (value) => views.kst(value, false);
    const licenseText = (l) => views.platformLabel(l.platform) + (l.blocked ? ' (차단)' : l.expiresAt ? ' ~' + when(l.expiresAt) : ' 영구');

    function contactLine(m) {
        const phone = m.phone
            ? `<b class="num">${esc(m.phone)}</b>`
            : m.phoneMasked ? `<b class="num">${esc(m.phoneMasked)}</b> (예전 가입이라 가운데는 저장돼 있지 않아요)` : '없음';
        return `<span class="lv-id">전화 ${phone}</span><span class="lv-id">이메일 ${m.email ? `<b>${esc(m.email)}</b>` : '없음'}</span>`;
    }

    function rowHtml(m) {
        const facts = [m.createdAt ? '가입 ' + when(m.createdAt) : '', m.lastLoginAt ? '최근 로그인 ' + when(m.lastLoginAt) : '', ...(m.licenses || []).map(licenseText)];
        const reset = m.kind === 'owner' ? '' : '<button type="button" class="btn btn-gold" data-act="ask-reset">임시 비밀번호</button>';
        return `<li class="q-row lv-row mb-row" data-user="${esc(m.userId)}" data-kind="${esc(m.kind)}"><div class="q-main">`
            + `<div class="q-top"><span class="q-title lv-code">${esc(m.userId)}</span><span class="q-kind">${esc(KIND[m.kind] || '')}</span>`
            + `${m.nickname ? `<span class="q-kind">${esc(m.nickname)}</span>` : ''}`
            + `${(m.social || []).filter((id) => SOCIAL[id]).map((id) => `<span class="q-kind">${SOCIAL[id]} 로그인</span>`).join('')}</div>`
            + contactLine(m)
            + `<span class="q-meta">${facts.filter(Boolean).map(esc).join(' · ')}</span></div>`
            + `<div class="q-acts"><button type="button" class="btn" data-act="copy-id">아이디 복사</button>${reset}</div>`
            + '<div class="mb-desk" hidden></div></li>';
    }

    function listHtml(members, query) {
        if (!members.length) return `<p class="q-empty">${query ? '찾는 회원이 없습니다. 번호 전체나 끝 네 자리로도 찾아보세요' : '회원이 없습니다'}</p>`;
        return `<ul class="q-list lv-list" aria-label="회원">${members.map(rowHtml).join('')}</ul>`;
    }

    function confirmHtml(kind) {
        return '<p><strong>전화번호가 맞는 분인지 먼저 확인해 주세요.</strong> 지금 비밀번호는 바로 못 쓰게 됩니다.'
            + (kind === 'license' ? '<br>구매자라서 프로그램 로그인 비밀번호도 같이 바뀝니다.' : '') + '</p>'
            + '<div class="mb-acts"><button type="button" class="btn btn-gold" data-act="do-reset">새로 만들기</button><button type="button" class="btn" data-act="close">취소</button></div>';
    }

    function resultHtml(password) {
        return `<p>임시 비밀번호 <b class="mb-pass lv-code">${esc(password)}</b></p><p class="q-meta">지금 이 화면에서만 보입니다.</p>`
            + '<div class="mb-acts"><button type="button" class="btn btn-gold" data-act="copy-guide">안내 문구 복사</button><button type="button" class="btn" data-act="copy-pass">비밀번호만 복사</button><button type="button" class="btn" data-act="close">닫기</button></div>';
    }

    function guideText(userId, password) {
        return `아이디: ${userId}\n임시 비밀번호: ${password}\n로그인: https://leaderspro.kr/login\n로그인한 뒤 비밀번호를 꼭 바꿔 주세요.`;
    }

    // ----- page glue -----
    let doc = null;
    let view = { q: '', kind: '', page: 1 };
    let turn = 0;
    const passwords = new Map(); // userId -> temporary password shown right now
    const byId = (id) => doc.getElementById(id);

    async function ask(action, payload) {
        const res = await fetch(GAS_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action, ...payload }) });
        const json = await res.json();
        if (json && json.ok) return json;
        const reason = String((json && (json.message || json.error)) || '');
        throw new Error(reason === 'Unauthorized' ? '관리자 로그인이 풀렸습니다. 다시 로그인해 주세요.' : reason || '서버가 답하지 않았습니다. 다시 눌러 주세요.');
    }

    function drawFilters(counts) {
        byId('members-filter').innerHTML = FILTERS.map(([kind, label, key]) => `<button type="button" data-kind="${kind}" aria-pressed="${view.kind === kind}">${label}${counts ? `<b>${Number(counts[key]) || 0}</b>` : ''}</button>`).join('');
    }

    function drawPager(answer) {
        const pages = Number(answer.totalPages) || 0;
        byId('members-pager').innerHTML = pages > 1
            ? `<button type="button" class="btn" data-page="${view.page - 1}"${view.page <= 1 ? ' disabled' : ''}>이전</button><span class="num">${view.page} / ${pages}</span><button type="button" class="btn" data-page="${view.page + 1}"${view.page >= pages ? ' disabled' : ''}>다음</button>`
            : '';
    }

    async function load(patch) {
        view = { ...view, ...(patch || {}) };
        const mine = turn += 1;
        const box = byId('members-list');
        box.innerHTML = '<div class="loading-spinner"><div class="spinner-ring"></div> 회원을 찾는 중...</div>';
        passwords.clear();
        try {
            const answer = await ask('community-admin-members', { ...view, pageSize: PAGE_SIZE });
            if (mine !== turn) return; // a later search is on its way
            drawFilters(answer.counts);
            box.innerHTML = listHtml(answer.members || [], view.q);
            drawPager(answer);
        } catch (error) {
            if (mine !== turn) return;
            box.innerHTML = `<p class="q-empty">${esc(error.message)}</p>`;
            byId('members-pager').innerHTML = '';
        }
    }

    async function copy(text, done) {
        try {
            await navigator.clipboard.writeText(text);
            showToast(done);
        } catch (error) {
            showToast('복사하지 못했습니다. 직접 선택해서 복사해 주세요');
        }
    }

    async function reset(row) {
        const userId = row.dataset.user;
        const desk = row.querySelector('.mb-desk');
        row.classList.add('is-busy');
        try {
            const answer = await ask('community-admin-member-reset', { userId });
            passwords.set(userId, answer.tempPassword);
            desk.innerHTML = resultHtml(answer.tempPassword);
        } catch (error) {
            desk.innerHTML = `<p>${esc(error.message)}</p><div class="mb-acts"><button type="button" class="btn" data-act="close">닫기</button></div>`;
        } finally {
            row.classList.remove('is-busy');
        }
    }

    function onAct(button) {
        const row = button.closest('.mb-row');
        const desk = row.querySelector('.mb-desk');
        const userId = row.dataset.user;
        const act = button.dataset.act;
        if (act === 'copy-id') copy(userId, '아이디를 복사했습니다');
        else if (act === 'ask-reset') { desk.innerHTML = confirmHtml(row.dataset.kind); desk.hidden = false; }
        else if (act === 'do-reset') reset(row);
        else if (act === 'copy-pass') copy(passwords.get(userId) || '', '임시 비밀번호를 복사했습니다');
        else if (act === 'copy-guide') copy(guideText(userId, passwords.get(userId) || ''), '안내 문구를 복사했습니다');
        else if (act === 'close') { desk.hidden = true; desk.innerHTML = ''; passwords.delete(userId); }
    }

    function mount(target) {
        const form = target.getElementById('members-search-form');
        if (!form) return;
        doc = target;
        drawFilters(null);
        form.addEventListener('submit', (event) => { event.preventDefault(); load({ q: byId('members-search').value.trim(), page: 1 }); });
        byId('members-filter').addEventListener('click', (event) => { const b = event.target.closest('button'); if (b) load({ kind: b.dataset.kind, page: 1 }); });
        byId('members-pager').addEventListener('click', (event) => { const b = event.target.closest('button[data-page]'); if (b) load({ page: Number(b.dataset.page) }); });
        byId('members-list').addEventListener('click', (event) => { const b = event.target.closest('button[data-act]'); if (b) onAct(b); });
    }

    return Object.freeze({ load, mount, listHtml, confirmHtml, resultHtml, guideText });
});
