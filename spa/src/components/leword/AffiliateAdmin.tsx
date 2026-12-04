import { isListedOperator } from '../../lib/affiliateOperator';
import { useLewordSession } from '../../lib/useLewordSession';
import AffiliateCollectionAccounts from './AffiliateCollectionAccounts';

export default function AffiliateAdmin() {
    const session = useLewordSession();
    if (!session || !isListedOperator(session.userId)) return null;
    return <section className="lw-note" aria-label="운영자 상품 수집">
        <h2>운영자 상품 수집</h2>
        <AffiliateCollectionAccounts key={session.userId} user={session.userId} />
    </section>;
}
