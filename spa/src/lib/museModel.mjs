/** Public card data only. Account identity and authorization remain server-owned. */
export const MUSE_JOIN_URL = 'https://muse.ai/join';
export const MUSE_PAGE_PATH = '/muse-tokens';
export const normalizeMuseCode = value => typeof value === 'string' ? value.trim().toUpperCase() : '';
export const validateMuseCode = value => /^[A-Z0-9]{6}$/.test(normalizeMuseCode(value)) ? '' : '뮤즈 초대코드 6자리(영문·숫자)를 입력해 주세요.';
const plain = value => typeof value === 'string' ? value : '';
const date = value => typeof value === 'string' && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : '';

function normalizeItem(value) {
  if (!value || typeof value !== 'object') return null;
  const id = plain(value.id);
  const code = normalizeMuseCode(value.code);
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(id) || validateMuseCode(code)) return null;
  if (!['active', 'paused', 'deleted'].includes(value.status)) return null;
  return {
    id, code, nickname: plain(value.nickname).trim().slice(0, 40) || '회원', status: value.status,
    createdAt: date(value.createdAt), updatedAt: date(value.updatedAt), isMine: value.isMine === true,
    usedAt: date(value.usedAt),
  };
}

function uniqueItems(value) {
  const items = Array.isArray(value) ? value.map(normalizeItem).filter(Boolean) : [];
  return items.filter((item, index) => items.findIndex(other => other.id === item.id) === index);
}

export function normalizeMuseBoard(value) {
  const source = value && typeof value === 'object' ? value : {};
  const candidate = normalizeItem(source.ownCode);
  const ownCode = candidate?.isMine && candidate.status !== 'deleted' ? candidate : null;
  const usedCodes = uniqueItems(source.usedCodes).filter(item => item.usedAt && !item.isMine);
  const usedIds = new Set(usedCodes.map(item => item.id));
  const usedCodesSet = new Set(usedCodes.map(item => item.code));
  const items = uniqueItems(source.items).filter(item => item.status === 'active' && !item.isMine && !item.usedAt && item.id !== ownCode?.id && !usedIds.has(item.id) && !usedCodesSet.has(item.code));
  return { items, ownCode, usedCodes };
}

/** Shuffle only new entries; refreshed cards retain their position while the person is acting. */
export function orderMuseCodes(items, previousOrder = [], random = Math.random) {
  const retained = [...new Set(previousOrder)].flatMap(id => {
    const found = items.find(item => item.id === id);
    return found ? [found] : [];
  });
  const known = new Set(retained.map(item => item.id));
  const fresh = items.filter(item => !known.has(item.id));
  const shuffled = fresh.reduce((result, item) => {
    const at = Math.floor(random() * (result.length + 1));
    return [...result.slice(0, at), item, ...result.slice(at)];
  }, []);
  return [...retained, ...shuffled];
}

/** A requested reshuffle visibly changes two or more cards, preserving each card object. */
export function reshuffleMuseCodes(items, random = Math.random) {
  if (items.length < 2) return [...items];
  const shuffled = orderMuseCodes(items, [], random);
  return shuffled.every((item, index) => item.id === items[index].id)
    ? [...shuffled.slice(1), shuffled[0]] : shuffled;
}
