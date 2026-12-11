import { useCallback, useEffect, useRef, useState } from 'react';
import { loadCommunitySession } from './communitySession';
import type { ApiResult } from './communityApi';
import { museApi } from './museApi';
import { normalizeMuseBoard, orderMuseCodes, reshuffleMuseCodes, type MuseBoard, type MuseCode } from './museModel.mjs';

const emptyBoard = (): MuseBoard => ({ items: [], ownCode: null, usedCodes: [] });

/** One instance belongs to exactly one login; the page remounts it on login/account changes. */
export function useMuseBoard(token: string) {
  const [board, setBoard] = useState<MuseBoard>(emptyBoard);
  const [loading, setLoading] = useState(true);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');
  const alive = useRef(true);
  const requestNumber = useRef(0);
  const order = useRef<string[]>([]);
  const operation = useRef(false);
  const loadingRequest = useRef(true);
  const current = useCallback(() => alive.current && (loadCommunitySession()?.communityToken || '') === token, [token]);

  const reload = useCallback(async (): Promise<boolean> => {
    if (!current()) return false;
    const request = ++requestNumber.current;
    loadingRequest.current = true;
    setLoading(true); setError('');
    const result = await museApi.list();
    if (!current() || request !== requestNumber.current) return false;
    loadingRequest.current = false;
    setLoading(false);
    if (!result.ok) { setError(result.message); return false; }
    const next = normalizeMuseBoard(result);
    const items = orderMuseCodes(next.items, order.current);
    order.current = [...new Set([...order.current, ...items.map(item => item.id)])];
    setBoard({ ...next, items }); setReady(true);
    return true;
  }, [current]);

  useEffect(() => {
    alive.current = true;
    void reload();
    return () => { alive.current = false; requestNumber.current += 1; };
  }, [reload]);

  const mutate = async (key: string, send: () => Promise<ApiResult>, success: string): Promise<boolean> => {
    if (operation.current || !current()) return false;
    operation.current = true;
    requestNumber.current += 1;
    setBusy(key); setError(''); setNotice('');
    try {
      const result = await send();
      if (!current()) return false;
      if (!result.ok) { setError(result.message); return false; }
      const refreshed = await reload();
      if (current()) setNotice(refreshed ? success : '저장은 완료됐어요. 목록을 다시 불러와 확인해 주세요.');
      return current();
    } finally {
      operation.current = false;
      if (current()) { loadingRequest.current = false; setBusy(''); setLoading(false); }
    }
  };

  const save = (code: string, status: 'active' | 'paused') => mutate('save', () => museApi.save(code, status), status === 'paused' ? '코드 공유를 멈췄어요.' : '내 추천코드를 공유하고 있어요.');
  const remove = () => {
    if (!board.ownCode || operation.current || !current()) return;
    if (!window.confirm('내 추천코드를 삭제할까요? 다른 회원이 남긴 사용 기록은 유지됩니다.')) return;
    void mutate('delete', () => museApi.remove(board.ownCode!.id), '내 추천코드를 삭제했어요.');
  };
  const markUsed = (item: MuseCode, used: boolean) => mutate(item.id, () => museApi.markUsed(item.id, used), used ? '내 사용 기록에 저장했어요. 다른 회원의 목록에는 계속 보입니다.' : '사용 완료 표시를 취소했어요.');
  const rotate = useCallback((announce: boolean) => {
    if (operation.current || loadingRequest.current || !current()) return;
    setBoard(previous => {
      if (previous.items.length < 2) return previous;
      const items = reshuffleMuseCodes(previous.items);
      order.current = items.map(item => item.id);
      return { ...previous, items };
    });
    if (announce) setNotice('추천코드 순서를 바꿨어요.');
  }, [current]);
  const shuffle = () => rotate(true);
  useEffect(() => {
    const timer = window.setInterval(() => rotate(false), 60000);
    return () => window.clearInterval(timer);
  }, [rotate]);
  const copy = async (code: string) => {
    if (!current()) return;
    if (board.ownCode?.code === code) { setError('내 추천코드는 복사할 수 없어요. 다른 회원의 코드를 이용해 주세요.'); return; }
    try {
      await navigator.clipboard.writeText(code);
      if (current()) setNotice('코드를 복사했어요. Muse에서 입력한 뒤 사용 완료를 표시해 주세요.');
    } catch {
      if (current()) setError('코드 복사가 차단되었어요. 브라우저의 클립보드 권한을 확인한 뒤 다시 시도해 주세요.');
    }
  };
  return { board, loading, ready, error, notice, busy, reload, save, remove, markUsed, shuffle, copy };
}
