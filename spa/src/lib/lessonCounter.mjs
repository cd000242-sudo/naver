// Keep disjoint ranges at full precision so fractional seconds survive pauses and replays.
function includeRange(ranges, start, end) {
  const first = ranges.findIndex(range => range.end >= start);
  if (first < 0) return [...ranges, {start, end}];

  let next = first;
  while (next < ranges.length && ranges[next].start <= end) {
    start = Math.min(start, ranges[next].start);
    end = Math.max(end, ranges[next].end);
    next++;
  }
  return [...ranges.slice(0, first), {start, end}, ...ranges.slice(next)];
}

// A throttled tab cannot establish coverage across long gaps between 500 ms polls.
const MAX_GAP_MS = 2500;
const IFRAME_JITTER_SECONDS = 0.3;

function isContinuous(previous, position, now, rate) {
  const elapsed = now - previous.time;
  if (elapsed <= 0 || elapsed > MAX_GAP_MS || position <= previous.position) return false;
  // A speed change may occur anywhere between the two samples.
  const fastest = Math.max(previous.rate, rate);
  return position - previous.position <= (elapsed / 1000 + IFRAME_JITTER_SECONDS) * fastest;
}

export function createLessonCounter(duration) {
  const length = Number.isFinite(duration) ? Math.max(0, duration) : 0;
  let ranges = [];
  let position = 0;
  let played = false;
  let previous = null;

  function suspend() {
    previous = null;
  }

  function sample(positionSeconds, playing, nowMilliseconds, playbackRate = 1) {
    if (!Number.isFinite(positionSeconds) || !Number.isFinite(nowMilliseconds)) {
      suspend();
      return;
    }
    const next = Math.min(length, Math.max(0, positionSeconds));
    const rate = Number.isFinite(playbackRate) ? Math.min(2, Math.max(0.25, playbackRate)) : 1;
    // A pause or end signal can still close the last playing interval.
    const continuous = previous && isContinuous(previous, next, nowMilliseconds, rate);
    // Some players send the pause event and the last fraction of a second in the same tick.
    if (playing === true || !played || continuous || (previous && next >= position && next - position <= IFRAME_JITTER_SECONDS)) {
      position = next;
    }
    if (continuous) {
      ranges = includeRange(ranges, previous.position, position);
    }
    if (playing !== true) {
      suspend();
      return;
    }
    // An iframe can return the same cached position on consecutive polls.
    if (previous?.position === position && previous.rate === rate) return;
    played = true;
    previous = {position, time: nowMilliseconds, rate};
  }

  function snapshot() {
    const watched = ranges.reduce((total, range) => total + (range.end - range.start), 0);
    return {position: Math.floor(position), watched: Math.floor(watched), played};
  }

  return {sample, snapshot, suspend};
}
