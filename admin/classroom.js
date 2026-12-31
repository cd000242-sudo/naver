(function adminClassroom() {
    'use strict';

    const { escapeHtml, renderKpis } = window.AdminShellTools;
    const byId = id => document.getElementById(id);
    const periods = document.querySelectorAll('[data-classroom-days]');
    const refresh = byId('classroom-refresh');
    const results = byId('classroom-results');
    const status = byId('classroom-status');
    const fields = ['impressions', 'plays', 'completed', 'active', 'dropouts'];
    const count = n => n.toLocaleString('ko-KR') + '건';
    const pad = n => String(n).padStart(2, '0');
    const clock = seconds => pad(Math.floor(seconds / 60)) + ':' + pad(seconds % 60);
    const date = /^\d{4}-\d{2}-\d{2}$/;
    const kst = new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    });
    let days = 7;
    let generation = 0;
    let currentLessons = [];

    function validLesson(row) {
        const integer = value => Number.isSafeInteger(value) && value >= 0;
        if (!row || ![row.id, row.title, row.course].every(v => typeof v === 'string' && v.trim())
            || !integer(row.number) || !row.number || !integer(row.seconds) || !row.seconds
            || !fields.every(field => integer(row[field])) || row.plays > row.impressions
            || row.completed + row.active + row.dropouts !== row.plays || !Array.isArray(row.exits)) return false;
        const valid = row.exits.every(e => e && integer(e.second) && e.second <= row.seconds
            && integer(e.count) && e.count > 0);
        return valid && new Set(row.exits.map(e => e.second)).size === row.exits.length
            && row.exits.reduce((sum, e) => sum + e.count, 0) === row.dropouts;
    }

    function validReport(data) {
        return data?.success === true && data.ok === true && data.days === days
            && date.test(data.from) && date.test(data.to)
            && Number.isFinite(Date.parse(data.generatedAt))
            && (data.startedAt === null || Number.isFinite(Date.parse(data.startedAt)))
            && Array.isArray(data.lessons) && data.lessons.length > 0 && data.lessons.every(validLesson);
    }

    function rate(n, total) {
        return total ? (100 * n / total).toLocaleString('ko-KR', { maximumFractionDigits: 1 }) + '%' : '—';
    }

    function overview(lessons) {
        const sum = key => lessons.reduce((n, row) => n + row[key], 0);
        const [seen, plays, completed, active, dropouts] = fields.map(sum);
        const cards = [
            ['실제 재생', count(plays), '노출 ' + count(seen)],
            ['재생률', rate(plays, seen), '실제 재생 ÷ 노출'],
            ['완강률', rate(completed, plays), '완강 ' + count(completed) + ' ÷ 재생 ' + count(plays)],
            ['이탈', count(dropouts), '진행 중 ' + count(active) + ' 제외'],
        ];
        const kpis = renderKpis(cards.map(([label, value, sub]) => ({ label, value, sub, ok: true })));
        const note = seen ? '' : '<p class="cr-empty">아직 선택한 기간에 강의 노출 기록이 없습니다.</p>';
        return note + `<div class="kpis">${kpis}</div>`;
    }

    function ratioCell(label, n, total, style) {
        const bar = total ? `<i aria-hidden="true"><i style="width:${100 * n / total}%"></i></i>` : '';
        return `<td class="cr-rate ${style}" data-label="${label}"><strong>${rate(n, total)}</strong>`
            + `${bar}<small>${count(n)}</small></td>`;
    }

    function peak(exits) {
        if (!exits.length) return '—';
        const max = exits.reduce((n, e) => Math.max(n, e.count), 0);
        const times = exits.filter(e => e.count === max);
        const tied = times.length > 1 ? ` 외 ${times.length - 1}곳` : '';
        const hits = (tied ? '각 ' : '') + count(max);
        return `<strong>${clock(times[0].second)}</strong>${tied}<small>${hits}</small>`;
    }

    function lessonRow(row, index) {
        const id = 'classroom-detail-' + index;
        const meta = `${escapeHtml(row.course)} · ${row.number}화 · ${clock(row.seconds)}`;
        return `<tr class="cr-lesson">
            <th scope="row"><button type="button" data-classroom-lesson="${index}" aria-expanded="false" aria-controls="${id}">
                <svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>
                <span><small>${meta}</small>${escapeHtml(row.title)}<span class="sr"> 이탈 상세</span></span>
            </button></th>
            <td data-label="노출">${count(row.impressions)}</td>
            ${ratioCell('재생률', row.plays, row.impressions, 'cr-play')}
            ${ratioCell('완강률', row.completed, row.plays, 'cr-finish')}
            <td data-label="진행 중">${count(row.active)}</td>
            <td data-label="이탈">${count(row.dropouts)}</td>
            <td class="cr-peak" data-label="최다 이탈">${peak(row.exits)}</td>
        </tr><tr id="${id}" class="cr-detail" hidden></tr>`;
    }

    function table(lessons) {
        return `<section class="panel">
            <div class="panel-head"><h2>강의별 비교 <small>${lessons.length}개</small></h2>
                <small>강의 제목을 누르면 이탈 시각을 볼 수 있습니다.</small>
            </div>
            <table class="cr-table" aria-label="강의별 재생, 완강 및 이탈">
                <thead><tr><th scope="col">강의</th><th scope="col">노출</th><th scope="col">재생률</th>
                    <th scope="col">완강률</th><th scope="col">진행 중</th><th scope="col">이탈</th>
                    <th scope="col">최다 이탈</th></tr></thead>
                <tbody>${lessons.map(lessonRow).join('')}</tbody>
            </table>
        </section>`;
    }

    // Boundaries are [start, start + 60). An exit at exactly the end still belongs to the last minute.
    function groupByMinute({ seconds, exits }) {
        const groups = new Map();
        for (const exit of exits) {
            const start = 60 * Math.floor(Math.min(exit.second, seconds - 1) / 60);
            const old = groups.get(start) || { total: 0, points: [] };
            groups.set(start, { start, total: old.total + exit.count, points: [...old.points, exit] });
        }
        return [...groups.values()];
    }

    function breakdown(row) {
        if (!row.exits.length) return '<p>이 강의에서 집계된 이탈이 없습니다.</p>';
        const groups = groupByMinute(row);
        const max = groups.reduce((n, g) => Math.max(n, g.total), 0);
        const items = groups.map(({ start, total, points }) => {
            const end = start + 60 >= row.seconds ? row.seconds : start + 59;
            const exact = points.map(p => `<span>${clock(p.second)} <b>${count(p.count)}</b></span>`).join('');
            return `<li>
                <span class="cr-range">${clock(start)}–${clock(end)}</span>
                <strong>${count(total)}</strong>
                <i aria-hidden="true"><i style="width:${100 * total / max}%"></i></i>
                <div class="cr-points">${exact}</div>
            </li>`;
        }).join('');
        return `<h3>이탈 시각 <small>총 ${count(row.dropouts)}</small></h3>
            <p>이탈이 발생한 1분 구간과 마지막 재생 위치를 분:초로 표시합니다.</p>
            <ul>${items}</ul>`;
    }

    function toggleLesson(event) {
        const button = event.target.closest('[data-classroom-lesson]');
        if (!button) return;
        const index = Number(button.dataset.classroomLesson);
        const detail = byId('classroom-detail-' + index);
        if (!detail || !currentLessons[index]) return;
        const show = detail.hidden;
        if (show) detail.innerHTML = `<td colspan="7">${breakdown(currentLessons[index])}</td>`;
        detail.hidden = !show;
        button.setAttribute('aria-expanded', String(show));
    }

    async function load() {
        const request = ++generation;
        currentLessons = [];
        results.innerHTML = '';
        results.setAttribute('aria-busy', 'true');
        refresh.disabled = true;
        status.textContent = '강의 기록을 불러오는 중입니다.';
        periods.forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.classroomDays) === days)));
        try {
            // index.html's secureLegacyPanelFetch supplies the current admin session in the POST body.
            const login = '관리자 인증이 필요합니다. 다시 로그인해 주세요.';
            if (!readAdminSession()) { status.textContent = login; return; }
            const response = await fetch(GAS_URL, {
                method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                body: JSON.stringify({ action: 'classroom-dashboard', days }),
            });
            const data = await response.json();
            if (request !== generation) return;
            if (['Unauthorized', '관리자 인증이 필요합니다.'].includes(data?.error) || !readAdminSession()) {
                status.textContent = login;
                return;
            }
            if (!response.ok || !validReport(data)) throw new Error('Invalid classroom report');
            currentLessons = data.lessons.map(row => ({ ...row, exits: [...row.exits].sort((a, b) => a.second - b.second) }));
            const since = data.startedAt ? ' · 보관 중인 첫 기록 ' + kst.format(new Date(data.startedAt)) : '';
            status.textContent = `${data.from} ~ ${data.to} · ${kst.format(new Date(data.generatedAt))} 갱신${since}`;
            results.innerHTML = overview(currentLessons) + table(currentLessons);
        } catch {
            if (request === generation) status.textContent = '강의 기록을 불러오지 못했습니다. 새로고침으로 다시 시도해 주세요.';
        } finally {
            if (request === generation) {
                results.setAttribute('aria-busy', 'false');
                refresh.disabled = false;
            }
        }
    }

    periods.forEach(button => button.addEventListener('click', () => {
        const next = Number(button.dataset.classroomDays);
        if (![1, 7, 30].includes(next) || days === next) return;
        days = next;
        return load();
    }));
    refresh.addEventListener('click', load);
    results.addEventListener('click', toggleLesson);
    window.AdminClassroom = Object.freeze({ load });
})();
