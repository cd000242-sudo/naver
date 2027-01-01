const formatter = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', month: 'long', day: 'numeric',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export function snapshotLabel(iso) {
  const time = Date.parse(iso || '');
  return Number.isFinite(time) ? formatter.format(time) : '시각 미확인';
}

export function publicationStamp({ builtAt, latest }) {
  const published = latest?.publishTime;
  return Date.parse(published) <= Date.parse(builtAt) ? published : builtAt;
}

export function displayOpen(stale, liveOpen, archiveOpen) {
  return stale ? archiveOpen : liveOpen;
}

function minuteTimer(callback) {
  const timer = setInterval(callback, 60000);
  return () => clearInterval(timer);
}

// 최신판을 못 받아도 기존 결과의 시계는 계속 움직여야 한다.
export function watchShortents({ load, receive, clock, doc = document, now = Date.now, every = minuteTimer }) {
  let active = true;
  let busy = false;
  let nextCheck = 0;
  let latest = -Infinity;
  let controller;
  const tick = async () => {
    if (!active || doc.hidden) return;
    const time = now();
    clock?.(time);
    if (busy || time < nextCheck) return;
    busy = true;
    nextCheck = time + 5 * 60000;
    controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    try {
      // 두 로더는 HTTP·네트워크 오류 시 builtAt이 없는 빈 결과를 준다.
      const item = await load((url, init) => fetch(url, { ...init, signal: controller.signal }));
      const stamp = Date.parse(item?.builtAt || '');
      if (active && Number.isFinite(stamp) && stamp >= latest && stamp <= now() + 5 * 60000) {
        latest = stamp;
        receive(item);
      }
    } finally {
      clearTimeout(timeout);
      busy = false;
    }
  };
  const cancel = every(tick);
  doc.addEventListener('visibilitychange', tick);
  void tick();
  return () => {
    active = false;
    controller?.abort();
    cancel();
    doc.removeEventListener('visibilitychange', tick);
  };
}
