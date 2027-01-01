const TEN_MINUTES = 600000;
function minuteTimer(fn) {
    const handle = setInterval(fn, 60000);
    return () => clearInterval(handle);
}

// A full edition exceeds 4 MB. Revalidate the current file conditionally, never poll archives.
export function watchPickEdition({
    day, receive, fail, clock, doc = document, now = Date.now, every = minuteTimer, request = fetch,
}) {
    const url = day ? `/data/today-picks-archive/${day}.json` : '/data/today-picks.json';
    let active = true;
    let busy = false;
    let next = 0;
    let last = -Infinity;
    let etag = '';
    let controller;
    const check = async () => {
        if (!active || (doc.hidden && next > 0)) return;
        const time = now();
        clock?.(time);
        if (busy || time < next) return;
        next = time + TEN_MINUTES;
        busy = true;
        controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 30000);
        try {
            const response = await request(url, {
                cache: 'no-cache', signal: controller.signal,
                headers: etag ? { 'If-None-Match': etag } : {},
            });
            if (!active || response.status === 304) return;
            if (!response.ok) throw new Error('HTTP ' + response.status);
            const tag = response.headers?.get('etag') || '';
            if (tag && tag === etag) return;
            const data = await response.json();
            if (!active) return;
            const built = Date.parse(data?.builtAt || '');
            if (!Number.isFinite(built) || !Array.isArray(data.topics)
                || !data.topics.some(item => Array.isArray(item?.rows) && item.rows.some(row => row?.keyword))) {
                throw new Error('empty edition');
            }
            if (built < last) return;
            etag = tag;
            if (built === last) return;
            last = built;
            receive(data);
        } catch {
            if (active && last === -Infinity) fail(day ? '선택한 날짜의 자료를 확인해 주세요.' : '잠시 후 다시 확인합니다.');
        } finally {
            clearTimeout(timeout);
            busy = false;
        }
    };
    const cancel = day ? null : every(check);
    if (!day) doc.addEventListener('visibilitychange', check);
    void check();
    return () => {
        active = false;
        controller?.abort();
        cancel?.();
        doc.removeEventListener('visibilitychange', check);
    };
}
