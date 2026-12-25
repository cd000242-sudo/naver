import type { RadarResult } from '../../../lib/radarRun';
import { DeepBoard } from '../now/PickBoard';

const GATE = { delayed: '조건을 채우면 열림', closed: '가입 막힘', banned: '링크 금지' } as const;

/** Places outside Naver: how to have them searched, and which ones cannot take an answer now. */
export default function GatedPlaces({ result: { gated, communityOff } }: { result: RadarResult }) {
    if (!gated.length && !communityOff) return null;
    return (
        <DeepBoard label="네이버 밖 커뮤니티에서도 찾기">
            {communityOff && <p className="rd-gate">아하 · 아카라이브 같은 곳까지 찾으려면 <a href="/leword?tab=keys">내 API 키</a> 탭에 Bright Data 키를 넣어 주세요. 넣은 뒤 다시 찾으면 함께 나옵니다.</p>}
            {gated.length > 0 && (
                <div className="lw-table-scroll">
                    <table className="lw-table">
                        <thead><tr><th scope="col">지금은 답을 못 다는 곳</th><th scope="col">까닭</th><th scope="col">자세히</th></tr></thead>
                        <tbody>{gated.map((site) => <tr key={site.domain}><td><a href={`https://${site.domain}`} target="_blank" rel="noreferrer noopener">{site.name}</a></td><td>{GATE[site.gate]}</td><td>{site.why || '확인된 근거 없음'}</td></tr>)}</tbody>
                    </table>
                </div>
            )}
        </DeepBoard>
    );
}
