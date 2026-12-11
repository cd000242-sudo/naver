import { useEffect } from 'react';
import MuseBoardView from '../components/muse/MuseBoardView';
import type { CommunitySession } from '../lib/communitySession';
import { useMuseBoard } from '../lib/museBoard';
import { useSiteSession } from '../lib/useSiteSession';
import { MUSE_PAGE_PATH } from '../lib/museModel.mjs';

function MuseWorkspace({ session }: { session: CommunitySession | null }) {
  const state = useMuseBoard(session?.communityToken || '');
  return <MuseBoardView member={Boolean(session)} nickname={session?.nickname || ''}
    board={state.board} loading={state.loading} ready={state.ready} error={state.error} notice={state.notice} busy={state.busy}
    onReload={() => { void state.reload(); }} onShuffle={state.shuffle}
    onSave={(code, status) => { void state.save(code, status); }} onDelete={state.remove}
    onUse={(item, used) => { void state.markUsed(item, used); }} onCopy={(code) => { void state.copy(code); }} />;
}

export default function MuseTokensPage() {
  const { community } = useSiteSession(MUSE_PAGE_PATH);
  useEffect(() => {
    const previous = document.title;
    document.title = '뮤즈AI 토큰 · 추천코드 나눔 | Leaders Pro';
    return () => { document.title = previous; };
  }, []);
  return <MuseWorkspace key={community?.communityToken || 'guest'} session={community} />;
}
