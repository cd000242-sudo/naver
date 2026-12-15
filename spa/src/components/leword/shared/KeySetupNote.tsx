/**
 * "Register your Naver API key" note (owner 2026-12-15: a lookup without keys must not say "service is being prepared").
 * The server answers `needs-setup` when the request carries no usable key: keyword analysis needs the Search Ad key
 * (search volume) and the API HUB key (document count); the trend graph needs the API HUB key only
 * (checked against the live server on 2026-12-15). Which key is absent is read from this browser's saved keys.
 * When the saved keys look complete the note says so and does not guess why the server refused.
 */
import { LEWORD_GUIDE_URL } from '../../../lib/purchaseGuide.mjs';
import { KEY_GROUPS, isGroupReady, loadUserKeys, type KeyGroup, type UserKeys } from '../../../lib/userKeys';

export const KEYS_TAB_URL = '/leword?tab=keys';

const groupOf = (id: KeyGroup['id']) => KEY_GROUPS.find((group) => group.id === id)!;

const COPY = {
    analyze: {
        title: '네이버 API 키를 등록해야 키워드 분석이 나옵니다',
        desc: '검색량은 네이버 검색광고 API, 문서수는 네이버 API HUB 키로 잽니다. 「내 API 키」에 넣으면 바로 조회됩니다.',
    },
    graph: {
        title: '네이버 API HUB 키를 등록해야 그래프가 나옵니다',
        desc: '검색 추이 그래프는 네이버 API HUB 키로 조회합니다. 「내 API 키」에 넣으면 바로 나옵니다.',
    },
} as const;

export type KeySetupPurpose = keyof typeof COPY;

/** Names of the keys this purpose needs that are not saved in this browser. */
export function missingKeyLabels(purpose: KeySetupPurpose, keys: UserKeys): string[] {
    const missing: string[] = [];
    if (purpose === 'analyze' && !isGroupReady(groupOf('searchad'), keys)) missing.push('검색광고 키 없음');
    // The old Open API key (issued before 2026-07) serves the same lookups as the API HUB key.
    if (!isGroupReady(groupOf('apihub'), keys) && !isGroupReady(groupOf('openapi'), keys)) missing.push('API HUB 키 없음');
    return missing;
}

export default function KeySetupNote({ purpose = 'analyze', keys }: { purpose?: KeySetupPurpose; keys?: UserKeys }) {
    const missing = missingKeyLabels(purpose, keys ?? loadUserKeys());
    const copy = COPY[purpose];
    return (
        <div className="lw-note lw-note-setup lw-keynote">
            <strong>{missing.length > 0 ? copy.title : '네이버 API 키를 확인해 주세요'}</strong>
            {missing.length > 0 ? (
                <>
                    <p>{copy.desc}</p>
                    <p className="lw-keynote-miss">{missing.join(' · ')}</p>
                </>
            ) : (
                <p>키는 들어 있는데 조회가 안 됩니다. 「내 API 키」에서 값이 맞는지 확인해 주세요.</p>
            )}
            <div className="lw-keynote-actions">
                <a className="primary" href={KEYS_TAB_URL}>내 API 키로 가기</a>
                <a href={LEWORD_GUIDE_URL} target="_blank" rel="noreferrer">등록법 보기</a>
                {purpose === 'analyze' && <a href={groupOf('searchad').issueUrl} target="_blank" rel="noreferrer">검색광고 키 발급</a>}
                <a href={groupOf('apihub').issueUrl} target="_blank" rel="noreferrer">API HUB 키 발급</a>
            </div>
        </div>
    );
}
