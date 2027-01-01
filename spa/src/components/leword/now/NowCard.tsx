import { boughtText, perSale, priceText, proofLine, ratioText, reasonTags, type NowRow } from '../../../lib/affiliateNow.mjs';
import IssueLinks from './IssueLinks';
import SeatPhone from './SeatPhone';

/** One search opened: why today, what it sells for, and the first page it was read from. */
export default function NowCard({ row, onPlan, onAnalyze }: { row: NowRow; onPlan: (keyword: string) => void; onAnalyze: (keyword: string) => void }) {
    const { product } = row;
    return (
        <div className="nw-card">
            <div className="nw-card-copy">
                <h2>{row.keyword}</h2>
                <p className="nw-proof">{proofLine(row)}</p>
                <p className="nw-tags"><span>검색량 ÷ 문서 수 {ratioText(row)}</span>{reasonTags(row).map((tag) => <span key={tag}>{tag}</span>)}</p>
                <dl className="nw-facts">
                    <div><dt>한 달 검색</dt><dd>{row.volume.toLocaleString('ko-KR')}번</dd></div>
                    <div><dt>쌓인 블로그 글</dt><dd>{row.docs.toLocaleString('ko-KR')}개</dd></div>
                    <div><dt>1건 팔리면</dt><dd>약 {perSale(row.price)}<small>보통 가격 {priceText(row.price)}의 3%(쿠팡 기준)로 계산</small></dd></div>
                </dl>
                {product && (
                    <p className="nw-product">
                        {product.image && <img src={product.image} alt="" width="56" height="56" loading="lazy" referrerPolicy="no-referrer" />}
                        <span>
                            {product.url ? <a href={product.url} target="_blank" rel="noreferrer">{product.name}</a> : product.name}
                            <small>{priceText(product.price)}{boughtText(product)}</small>
                        </span>
                    </p>
                )}
                <IssueLinks key={row.keyword} name={product?.name || row.keyword} keyword={row.keyword} />
                <div className="nw-actions">
                    <button type="button" className="is-main" onClick={() => onPlan(row.keyword)}>제목부터 글 설계하기</button>
                    <a href={`https://m.search.naver.com/search.naver?query=${encodeURIComponent(row.keyword)}`} target="_blank" rel="noreferrer">첫 화면 직접 보기 ↗</a>
                    <button type="button" onClick={() => onAnalyze(row.keyword)}>키워드 분석</button>
                </div>
            </div>
            <SeatPhone key={row.keyword} row={row} />
        </div>
    );
}
